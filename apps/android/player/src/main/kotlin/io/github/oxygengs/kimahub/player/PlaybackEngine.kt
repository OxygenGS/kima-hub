package io.github.oxygengs.kimahub.player

import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlaybackException
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ShuffleOrder
import io.github.oxygengs.kimahub.core.contract.PlayRequest
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlin.random.Random

/**
 * Everything the player does besides playing: remember the queue, level the volume, warm up the next
 * track on the server, tell the server what was listened to, and step over a track that cannot be played.
 * It only listens to the player; the service owns the player and the media session.
 *
 * [scope] runs on the player's thread and ends with the service. [reports] outlives it, so the last
 * listen is still told after the service is gone.
 */
class PlaybackEngine(
    private val player: Player,
    private val store: QueueStore,
    private val preferences: StateFlow<PlaybackPreferences>,
    private val quality: () -> Quality,
    private val api: () -> KimaApi?,
    private val stopRequests: SharedFlow<Unit>,
    private val scope: CoroutineScope,
    private val reports: CoroutineScope,
    private val io: CoroutineDispatcher = Dispatchers.IO.limitedParallelism(1),
    private val elapsedMillis: () -> Long = SystemClock::elapsedRealtime,
    private val retryDelaysMillis: List<Long> = listOf(2_000, 15_000, 60_000),
    private val random: Random = Random.Default,
) : Player.Listener {
    private val clock = ListenClock()
    private var failuresInARow = 0
    private var warmed: String? = null
    private var jobs: List<Job> = emptyList()

    fun attach() {
        restore()
        player.addListener(this)
        applyLevelling()
        jobs = listOf(
            scope.launch { preferences.collect { applyLevelling() } },
            scope.launch { stopRequests.collect { forget() } },
            scope.launch {
                while (isActive) {
                    delay(SAVE_EVERY_MILLIS)
                    if (player.isPlaying) savePlace()
                }
            },
        )
    }

    fun detach() {
        jobs.forEach { it.cancel() }
        player.removeListener(this)
        report(clock.onStopped(elapsedMillis()))
        savePlace()
    }

    /** Puts the last queue back, paused where it was. Nothing is loaded until someone presses play. */
    private fun restore() {
        if (player.mediaItemCount > 0) return
        val saved = store.read()
        if (saved.isEmpty) return
        player.setMediaItems(saved.tracks.map { it.toMediaItem() }, saved.index, saved.positionMillis)
        player.shuffleModeEnabled = saved.shuffle
        player.repeatMode = saved.repeat
    }

    /** The device was unlinked: stop, and keep nothing. */
    private fun forget() {
        clock.onStopped(elapsedMillis())
        player.stop()
        player.clearMediaItems()
        store.clear()
    }

    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        report(clock.onTrackChanged(mediaItem?.mediaId, player.isPlaying, elapsedMillis()))
        applyLevelling()
        warmNext()
        savePlace()
    }

    override fun onIsPlayingChanged(isPlaying: Boolean) {
        clock.onPlayingChanged(isPlaying, player.currentMediaItem?.mediaId, elapsedMillis())
        if (isPlaying) {
            failuresInARow = 0
            warmNext()
        } else {
            savePlace()
        }
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_ENDED) {
            report(clock.onStopped(elapsedMillis()))
            savePlace()
        }
    }

    override fun onTimelineChanged(timeline: Timeline, reason: Int) {
        if (reason != Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) return
        val tracks = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).toQueueTrack() }
        scope.launch(io) { store.writeTracks(tracks) }
        shuffleFromHere()
        savePlace()
    }

    /**
     * With shuffle on, every track of the queue plays once: the one that is playing comes first and the
     * others follow in a random order. Left to itself the player would put the playing track somewhere
     * in the middle of that order, and stop without having played what came before it.
     */
    @androidx.annotation.OptIn(UnstableApi::class)
    private fun shuffleFromHere() {
        val exoPlayer = player as? ExoPlayer ?: return
        val count = player.mediaItemCount
        val current = player.currentMediaItemIndex
        if (!player.shuffleModeEnabled || count < 2 || current !in 0 until count) return
        if (player.currentTimeline.getFirstWindowIndex(true) == current) return
        val others = (0 until count).filter { it != current }.shuffled(random)
        exoPlayer.setShuffleOrder(ShuffleOrder.DefaultShuffleOrder(intArrayOf(current) + others, random.nextLong()))
    }

    override fun onShuffleModeEnabledChanged(shuffleModeEnabled: Boolean) {
        shuffleFromHere()
        warmed = null
        warmNext()
        savePlace()
    }

    override fun onRepeatModeChanged(repeatMode: Int) = savePlace()

    /**
     * A track the server cannot deliver (its file is gone or damaged) is stepped over, so one bad track
     * does not end an evening. After three in a row the player stops: then it is not the tracks.
     */
    override fun onPlayerError(error: PlaybackException) {
        if (!PatientLoadPolicy.isFinal(error) || isRefusedKey(error)) return
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) return
        val after = indexAfter(failedIndex(error))
        if (after == C.INDEX_UNSET) return
        failuresInARow++
        player.seekTo(after, 0)
        player.prepare()
        player.play()
    }

    /**
     * The queue entry that failed. The player loads the next track ahead of time, so the one that failed
     * is often not the one that is current.
     */
    @androidx.annotation.OptIn(UnstableApi::class)
    private fun failedIndex(error: PlaybackException): Int {
        val timeline = player.currentTimeline
        val period = (error as? ExoPlaybackException)?.mediaPeriodId?.periodUid?.let(timeline::getIndexOfPeriod) ?: C.INDEX_UNSET
        return if (period == C.INDEX_UNSET) player.currentMediaItemIndex else timeline.getPeriod(period, Timeline.Period()).windowIndex
    }

    /** What plays after [index], in the order the player is in (shuffle and repeat included). */
    private fun indexAfter(index: Int): Int {
        val timeline = player.currentTimeline
        if (index !in 0 until timeline.windowCount) return C.INDEX_UNSET
        val repeat = if (player.repeatMode == Player.REPEAT_MODE_ONE) Player.REPEAT_MODE_OFF else player.repeatMode
        return timeline.getNextWindowIndex(index, repeat, player.shuffleModeEnabled)
    }

    private fun isRefusedKey(error: Throwable): Boolean =
        generateSequence(error) { it.cause }.take(6).any { it is androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException && it.responseCode == 401 }

    private fun applyLevelling() {
        player.volume = if (preferences.value.levelling) Levelling.gain(player.currentMediaItem?.loudness) else 1f
    }

    /** With a transcode chosen, the server is asked to prepare the next track so the change is seamless. */
    private fun warmNext() {
        val chosen = quality()
        if (chosen == Quality.Original || !player.isPlaying) return
        val index = player.nextMediaItemIndex
        if (index == C.INDEX_UNSET) return
        val id = player.getMediaItemAt(index).mediaId
        val key = "$id/${chosen.wire}"
        if (key == warmed) return
        warmed = key
        val server = api() ?: return
        reports.launch { attempt { server.prewarm(id, chosen.wire) } }
    }

    private fun savePlace() {
        if (player.mediaItemCount == 0) return
        val index = player.currentMediaItemIndex
        val position = player.currentPosition
        val shuffle = player.shuffleModeEnabled
        val repeat = player.repeatMode
        scope.launch(io) { store.writePlace(index, position, shuffle, repeat) }
    }

    private fun report(listened: Listened?) {
        listened ?: return
        val server = api() ?: return
        reports.launch {
            for (wait in listOf(0L) + retryDelaysMillis) {
                delay(wait)
                val answer = attempt { server.reportPlay(PlayRequest(listened.trackId, listened.seconds)) }
                // An answer, also a refusal, settles it. Only a server that could not be reached is tried again.
                if (answer is Outcome.Ok || (answer as Outcome.Failed).failure !is Failure.Unreachable) break
            }
        }
    }

    companion object {
        const val SAVE_EVERY_MILLIS = 10_000L
        const val MAX_FAILURES_IN_A_ROW = 3
    }
}
