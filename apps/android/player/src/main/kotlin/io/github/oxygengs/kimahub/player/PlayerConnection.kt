package io.github.oxygengs.kimahub.player

import android.content.ComponentName
import android.content.Context
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.util.Util
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class Repeat { Off, All, One }

/** What the app's screens ask of the playback service beyond what every player understands. */
object PlayerCommands {
    val PLAY_NEXT_IN_ORDER = SessionCommand("io.github.oxygengs.kimahub.PLAY_NEXT_IN_ORDER", Bundle.EMPTY)
    const val ARG_START = "start"
    const val ARG_COUNT = "count"
}

/** What the screens show of the player. */
data class PlayerState(
    val connected: Boolean = false,
    val queue: List<QueueTrack> = emptyList(),
    val index: Int = -1,
    val isPlaying: Boolean = false,
    /** Play was pressed and sound is on its way. */
    val isLoading: Boolean = false,
    val durationMillis: Long = 0,
    val shuffle: Boolean = false,
    val repeat: Repeat = Repeat.Off,
    val hasPrevious: Boolean = false,
    val hasNext: Boolean = false,
    /** The current track could not be played. Cleared when playback moves on. */
    val failed: Boolean = false,
) {
    val current: QueueTrack? get() = queue.getOrNull(index)
}

/**
 * The screens' handle on the playback service. Connected while the app is on screen; playback itself
 * lives in the service and goes on without it.
 */
class PlayerConnection(private val context: Context, private val log: PlaybackLog = PlaybackLog()) {
    private val mutableState = MutableStateFlow(PlayerState())
    val state: StateFlow<PlayerState> = mutableState.asStateFlow()

    private var pending: ListenableFuture<MediaController>? = null
    private var controller: MediaController? = null

    /** A request to play that came before the service was reached. Only the last one counts. */
    private var whenConnected: ((Player) -> Unit)? = null

    private val listener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) = publish(player, queueChanged = false)
        override fun onTimelineChanged(timeline: Timeline, reason: Int) {
            if (reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) controller?.let { publish(it, queueChanged = true) }
        }

        override fun onPlayerError(error: PlaybackException) {
            mutableState.value = mutableState.value.copy(failed = true)
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            mutableState.value = mutableState.value.copy(failed = false)
        }
    }

    /** Call when the app comes on screen. */
    fun connect() {
        if (pending != null) return
        log.note("screens: reaching for the player")
        val future = MediaController.Builder(context, SessionToken(context, ComponentName(context, PlaybackService::class.java))).buildAsync()
        pending = future
        future.addListener({
            if (pending !== future) return@addListener
            val connected = runCatching { future.get() }.getOrElse { failure ->
                // The service could not be reached. The way is cleared, so that the next time the app
                // comes on screen, or something is asked to play, it is tried again.
                log.note("screens: the player could NOT be reached: ${PlaybackLog.describe(failure)}")
                pending = null
                return@addListener
            }
            controller = connected
            connected.addListener(listener)
            log.note("screens: reached the player, ${connected.availableCommands.size()} commands, ${PlaybackLog.standing(connected)}")
            publish(connected, queueChanged = true)
            whenConnected?.let { it(connected) }
            whenConnected = null
        }, MoreExecutors.directExecutor())
    }

    /** Call when the app leaves the screen. Playback is not affected. */
    fun disconnect() {
        log.note("screens: letting go of the player")
        drop()
        whenConnected = null
        mutableState.value = mutableState.value.copy(connected = false)
    }

    private fun drop() {
        controller?.removeListener(listener)
        controller = null
        // Cleared first: letting go of a link that was still being made ends it, and that is not a failure.
        val making = pending
        pending = null
        making?.let { MediaController.releaseFuture(it) }
    }

    /**
     * The service, when it is reached. A link that was lost (the service was stopped under the app) is
     * made again, so that a press that found nobody is not the last word.
     */
    private fun reached(): MediaController? {
        val current = controller
        if (current != null && current.isConnected) return current
        if (current != null) {
            log.note("screens: the link to the player was lost")
            drop()
        }
        if (pending == null) connect()
        return null
    }

    /** Where the current track is, for the seek bar. Asked for while the bar is on screen. */
    fun positionMillis(): Long = controller?.currentPosition?.coerceAtLeast(0) ?: 0

    /**
     * Replaces the queue and starts at [startIndex]. [shuffle] switches shuffle on or off for this queue;
     * null leaves it as it is. Asked before the service has answered, it is done as soon as it does.
     */
    fun play(tracks: List<QueueTrack>, startIndex: Int = 0, shuffle: Boolean? = null) {
        val playable = tracks.take(MAX_QUEUE)
        if (playable.isEmpty()) return
        val start: (Player) -> Unit = { player ->
            log.note("screens: play ${playable.size} tracks from ${startIndex + 1}, shuffle $shuffle; before: ${PlaybackLog.standing(player)}")
            if (shuffle != null) player.shuffleModeEnabled = shuffle
            player.setMediaItems(playable.map { it.toMediaItem() }, startIndex.coerceIn(0, playable.lastIndex), 0)
            player.prepare()
            player.play()
        }
        val player = reached()
        if (player != null) {
            start(player)
        } else {
            // Carried out as soon as the service answers.
            log.note("screens: play asked before the player was reached; it waits for the player")
            whenConnected = start
        }
    }

    /**
     * Puts [tracks] right after the track that is playing, also in the order of shuffle. With nothing in
     * the queue they simply start playing.
     */
    fun playNext(tracks: List<QueueTrack>) {
        val player = reached() ?: return play(tracks)
        if (player.mediaItemCount == 0) return play(tracks)
        val room = (MAX_QUEUE - player.mediaItemCount).coerceAtLeast(0)
        val added = tracks.take(room)
        if (added.isEmpty()) return
        val at = (player.currentMediaItemIndex + 1).coerceIn(0, player.mediaItemCount)
        player.addMediaItems(at, added.map { it.toMediaItem() })
        if (player.shuffleModeEnabled) {
            player.sendCustomCommand(PlayerCommands.PLAY_NEXT_IN_ORDER, Bundle().apply {
                putInt(PlayerCommands.ARG_START, at)
                putInt(PlayerCommands.ARG_COUNT, added.size)
            })
        }
    }

    /** Puts [tracks] at the end of the queue. The answer is how many fitted. */
    fun addToQueue(tracks: List<QueueTrack>): Int {
        val player = reached()
        if (player == null || player.mediaItemCount == 0) {
            play(tracks)
            return tracks.size.coerceAtMost(MAX_QUEUE)
        }
        val added = tracks.take((MAX_QUEUE - player.mediaItemCount).coerceAtLeast(0))
        if (added.isNotEmpty()) player.addMediaItems(added.map { it.toMediaItem() })
        return added.size
    }

    fun removeAt(index: Int) {
        val player = reached() ?: return
        if (index in 0 until player.mediaItemCount) player.removeMediaItem(index)
    }

    fun move(from: Int, to: Int) {
        val player = reached() ?: return
        val last = player.mediaItemCount - 1
        if (from in 0..last && to in 0..last && from != to) player.moveMediaItem(from, to)
    }

    /** Takes away everything that comes after the track that is playing, in the order of the list. */
    fun clearUpcoming() {
        val player = reached() ?: return
        val from = player.currentMediaItemIndex + 1
        if (from in 1 until player.mediaItemCount) player.removeMediaItems(from, player.mediaItemCount)
    }

    fun togglePlay() {
        val press: (Player) -> Unit = { player ->
            log.note("screens: play/pause pressed; before: ${PlaybackLog.standing(player)}")
            Util.handlePlayPauseButtonAction(player)
        }
        val player = reached()
        if (player != null) {
            press(player)
        } else {
            // As with a request to play: carried out as soon as the service answers.
            log.note("screens: play/pause pressed before the player was reached; it waits for the player")
            whenConnected = press
        }
    }

    fun next() {
        reached()?.seekToNextMediaItem()
    }

    /** As on any player: back to the start of the track first, to the previous track when already there. */
    fun previous() {
        reached()?.seekToPrevious()
    }

    fun seekTo(positionMillis: Long) {
        reached()?.seekTo(positionMillis)
    }

    fun jumpTo(index: Int) {
        val player = reached() ?: return
        if (index !in 0 until player.mediaItemCount) return
        player.seekTo(index, 0)
        Util.handlePlayButtonAction(player)
    }

    fun toggleShuffle() {
        reached()?.let { it.shuffleModeEnabled = !it.shuffleModeEnabled }
    }

    fun cycleRepeat() {
        val player = reached() ?: return
        player.repeatMode = when (player.repeatMode) {
            Player.REPEAT_MODE_OFF -> Player.REPEAT_MODE_ALL
            Player.REPEAT_MODE_ALL -> Player.REPEAT_MODE_ONE
            else -> Player.REPEAT_MODE_OFF
        }
    }

    private fun publish(player: Player, queueChanged: Boolean) {
        val before = mutableState.value
        val queue = if (queueChanged || before.queue.size != player.mediaItemCount) {
            (0 until player.mediaItemCount).map { player.getMediaItemAt(it).toQueueTrack() }
        } else {
            before.queue
        }
        mutableState.value = before.copy(
            connected = true,
            queue = queue,
            index = if (queue.isEmpty()) -1 else player.currentMediaItemIndex,
            isPlaying = player.isPlaying,
            isLoading = player.playWhenReady && player.playbackState == Player.STATE_BUFFERING,
            durationMillis = player.duration.takeIf { it > 0 } ?: (queue.getOrNull(player.currentMediaItemIndex)?.durationSeconds ?: 0) * 1000L,
            shuffle = player.shuffleModeEnabled,
            repeat = when (player.repeatMode) {
                Player.REPEAT_MODE_ALL -> Repeat.All
                Player.REPEAT_MODE_ONE -> Repeat.One
                else -> Repeat.Off
            },
            hasPrevious = player.hasPreviousMediaItem() || player.currentPosition > 3_000,
            hasNext = player.hasNextMediaItem(),
            failed = before.failed && player.playbackState == Player.STATE_IDLE,
        )
    }

    companion object {
        /** More than anyone queues by hand, and small enough to hand to the service in one go. */
        const val MAX_QUEUE = 1_000
    }
}
