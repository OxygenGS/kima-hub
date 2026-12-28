package io.github.oxygengs.kimahub.player

import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlaybackException
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.PlayerMessage
import androidx.media3.exoplayer.source.ShuffleOrder
import io.github.oxygengs.kimahub.core.contract.FlowRequest
import io.github.oxygengs.kimahub.core.contract.PlayRequest
import io.github.oxygengs.kimahub.core.contract.toFlowBatch
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.model.SpokenPlace
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.ServerEvent
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlin.random.Random

/**
 * Everything the player does besides playing: remember the queue, level the volume, warm up the next
 * track on the server, tell the server what was listened to, and step over a track that cannot be played.
 * It only listens to the player; the service owns the player and the media session.
 *
 * Without a connection it does two more things. A listen that cannot be reported is handed to
 * [playLater], with the moment it ended, to be told when the server is in reach again. And a track that
 * cannot be loaded is stepped over when a downloaded one comes later in the queue.
 *
 * A podcast episode or an audiobook in the queue is another kind of listening, and most of the above is
 * not for it: it is no play for the statistics, it is not levelled, the server prepares nothing for it,
 * Flow does not continue it, and it is no part of the queue the account's devices share. What it gets
 * instead is its place: where the person stopped is told to the server ([spoken]) at every pause and
 * seek, every [PLACE_EVERY_MILLIS] while it plays, when it is replaced, when the service goes, and at
 * its end, which is the only moment it counts as finished (as in the web app). It plays at the speed
 * chosen for its kind, and the sleep timer can wait for the end of a chapter.
 *
 * The music queue that was there before a book or an episode is not kept: starting one replaces the
 * queue, as starting an album does, and music afterwards is chosen anew.
 *
 * [scope] runs on the player's thread and ends with the service. [reports] outlives it, so the last
 * listen is still told after the service is gone.
 */
@androidx.annotation.OptIn(UnstableApi::class)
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
    private val sleep: SleepTimer = SleepTimer(),
    /** The server's events for the linked account, or null while the device is not linked. */
    private val events: () -> Flow<ServerEvent>? = { null },
    /** Changes whenever the device is linked, unlinked or linked to another account: [events] is asked again. */
    private val linked: Flow<Any?> = flowOf(Unit),
    /** The name this device goes by on the server: other devices show who chose what plays. */
    private val deviceName: () -> String? = { null },
    private val flow: FlowMode = FlowMode(),
    /** A line for the playback diagnosis. */
    private val note: (String) -> Unit = {},
    /** Whether a track is downloaded. Asked on the player's thread, so it must not go and look on disk. */
    private val onDevice: (trackId: String) -> Boolean = { false },
    /** Whether the app takes itself to be without a connection. */
    private val offline: () -> Boolean = { false },
    /** Keeps a listen that could not be reported: the track, the seconds heard and when it ended. Null: it is dropped. */
    private val playLater: (suspend (trackId: String, seconds: Int, atMillis: Long) -> Unit)? = null,
    private val wallClockMillis: () -> Long = System::currentTimeMillis,
    /** Takes the places in episodes and books. Null: they are not saved. */
    private val spoken: SpokenProgress? = null,
) : Player.Listener, LocalQueue {
    private val clock = ListenClock()
    private var failuresInARow = 0

    /** A downloaded track comes later in the queue. Read by the thread that loads, see [shouldMoveOn]. */
    @Volatile
    private var deviceAhead = false
    private var warmed: String? = null
    private var jobs: List<Job> = emptyList()

    /** The entries of the queue as the player knows them, to tell a new queue from a changed one. */
    private var windows: Set<Any> = emptySet()

    /** Loudness the server was asked for, for tracks that came without it. A null is "asked, not measured". */
    private val measured = HashMap<String, Double?>()

    /** True while another device's queue is being put in place: that is not a change made here. */
    private var adopting = false
    private var ticks = 0

    /** The server is being asked for the next tracks of Flow. */
    private var flowJob: Job? = null

    /** True while Flow's own tracks are being added: that is not someone changing the queue. */
    private var extending = false

    /** The place in an episode or a book that was handed over last, so the same one is not handed over twice. */
    private var lastPlace: SpokenPlace? = null

    /** True while the queue is thrown away because the device was unlinked. */
    private var forgetting = false

    /** The stop the sleep timer has set inside the file that plays, for the end of a chapter. */
    private var chapterStop: PlayerMessage? = null

    private val sync = QueueSync(
        api = api,
        local = this,
        store = store,
        deviceName = deviceName,
        enabled = { preferences.value.followDevices },
        scope = scope,
        io = io,
        note = note,
    )

    fun attach() {
        restore()
        player.addListener(this)
        applyLevelling()
        applySpeed()
        windows = currentWindows()
        checkFlow()
        lookAhead()
        jobs = listOf(
            scope.launch {
                preferences.collect {
                    applyLevelling()
                    applySpeed()
                    measureAhead()
                }
            },
            scope.launch {
                while (isActive) {
                    delay(PLACE_EVERY_MILLIS)
                    if (player.isPlaying) notePlace()
                }
            },
            scope.launch { stopRequests.collect { forget() } },
            scope.launch {
                while (isActive) {
                    delay(SAVE_EVERY_MILLIS)
                    if (!player.isPlaying) continue
                    savePlace()
                    // Also here, so that a request the server could not answer is made again.
                    extendFlow()
                    // And a download that finished meanwhile is known about.
                    lookAhead()
                    if (++ticks % SHARE_EVERY_SAVES == 0 && !holdsSpoken()) sync.tick()
                }
            },
            scope.launch { sleep.state.collectLatest(::carryOut) },
            // Following the other devices: a look at the server now, and again whenever it says something changed.
            scope.launch {
                combine(preferences.map { it.followDevices }.distinctUntilChanged(), linked.distinctUntilChanged()) { follow, _ -> follow }.collectLatest { follow ->
                    if (!follow) return@collectLatest
                    sync.look()
                    events()?.collect { event ->
                        when (event.type) {
                            // Also after a reconnection: what happened in between was not announced.
                            ServerEvent.CONNECTED -> sync.look()
                            ServerEvent.PLAYBACK_STATE -> sync.remoteChanged(event.text("updatedAt"))
                        }
                    }
                }
            },
        )
    }

    @androidx.annotation.OptIn(UnstableApi::class)
    fun detach() {
        jobs.forEach { it.cancel() }
        player.removeListener(this)
        chapterStop?.cancel()
        report(clock.onStopped(elapsedMillis()))
        // A queue that was only put back and never played has nothing new to say about its place.
        if (player.playbackState != Player.STATE_IDLE) notePlace()
        savePlace()
        sync.close(after = reports)
    }

    /**
     * The tracks at [start] (there are [count]) were just added to play next. With shuffle on, the player
     * would put them anywhere in its order; this puts them right after the track that is playing.
     */
    @androidx.annotation.OptIn(UnstableApi::class)
    fun playNextInOrder(start: Int, count: Int) {
        val exoPlayer = player as? ExoPlayer ?: return
        val total = player.mediaItemCount
        val current = player.currentMediaItemIndex
        if (!player.shuffleModeEnabled || count <= 0 || start < 0 || start + count > total || current !in 0 until total) return
        val added = start until start + count
        val order = shuffleOrder().filterNot { it in added }.toMutableList()
        val after = order.indexOf(current)
        if (after < 0 || order.size + count != total) return
        order.addAll(after + 1, added.toList())
        exoPlayer.setShuffleOrder(ShuffleOrder.DefaultShuffleOrder(order.toIntArray(), random.nextLong()))
    }

    /** The order the player goes through the queue in with shuffle on. */
    private fun shuffleOrder(): List<Int> {
        val timeline = player.currentTimeline
        val order = ArrayList<Int>(timeline.windowCount)
        var index = timeline.getFirstWindowIndex(true)
        while (index != C.INDEX_UNSET && order.size < timeline.windowCount) {
            order += index
            index = timeline.getNextWindowIndex(index, Player.REPEAT_MODE_OFF, true)
        }
        return order
    }

    private fun currentWindows(): Set<Any> {
        val timeline = player.currentTimeline
        val window = Timeline.Window()
        return (0 until timeline.windowCount).mapTo(HashSet()) { timeline.getWindow(it, window).uid }
    }

    /**
     * With shuffle on, the player puts tracks that are added anywhere in its order: also among those
     * already heard, where they would never play. They go last, in the order they were added.
     */
    @androidx.annotation.OptIn(UnstableApi::class)
    private fun addedPlayLast(before: Set<Any>) {
        val exoPlayer = player as? ExoPlayer ?: return
        if (!player.shuffleModeEnabled) return
        val timeline = player.currentTimeline
        val window = Timeline.Window()
        val added = (0 until timeline.windowCount).filter { timeline.getWindow(it, window).uid !in before }
        if (added.isEmpty()) return
        val order = shuffleOrder()
        val wanted = order.filterNot { it in added } + added
        if (wanted.size != timeline.windowCount || wanted == order) return
        exoPlayer.setShuffleOrder(ShuffleOrder.DefaultShuffleOrder(wanted.toIntArray(), random.nextLong()))
    }

    @androidx.annotation.OptIn(UnstableApi::class)
    private suspend fun carryOut(chosen: Sleep?) {
        armSleep(chosen)
        if (chosen is Sleep.At) {
            delay((chosen.deadlineMillis - sleep.now()).coerceAtLeast(0))
            note("player: paused by the sleep timer")
            player.pause()
            sleep.cancel()
        }
    }

    /**
     * Sets the player up for the two timers that wait for an end. The end of a track is the player's own
     * business. The end of a chapter is the end of the file when the chapter ends there, and otherwise a
     * stop set at that second of the file that plays. A chapter that runs on into the next file sets
     * nothing yet: this is looked at again when that file starts, and after every seek.
     */
    @androidx.annotation.OptIn(UnstableApi::class)
    private fun armSleep(chosen: Sleep? = sleep.state.value) {
        val exoPlayer = player as? ExoPlayer ?: return
        chapterStop?.cancel()
        chapterStop = null
        if (chosen != Sleep.EndOfChapter) {
            exoPlayer.pauseAtEndOfMediaItems = chosen == Sleep.EndOfTrack
            return
        }
        val entry = player.currentMediaItem?.takeIf { it.kind == MediaKind.BookFile }?.toQueueTrack()
        val here = entry?.let { BookMath.wholeSeconds(it.startOffsetSeconds, player.currentPosition) } ?: 0.0
        val fileEnd = entry?.let(::fileEndSeconds)
        if (fileEnd != null && here >= fileEnd - CHAPTER_SLACK_SECONDS && followingFile() != null) {
            // Standing at the very end of a file: what sounds next is the next file's to say, when it starts.
            exoPlayer.pauseAtEndOfMediaItems = false
            return
        }
        val end = entry?.let { BookMath.chapterEnd(it.chapters, here) }
        if (entry == null || end == null) {
            // No chapter starts later in this file. Either the chapter that sounds ends with the file (or
            // there are no chapters, or the book ends), and then the end of the file is the stop; or it
            // runs on into the next file, which then names it among its own chapters.
            val sounding = entry?.let { BookMath.chapterAt(it.chapters, here) }
            exoPlayer.pauseAtEndOfMediaItems = sounding == null || followingFile()?.toQueueTrack()?.chapters?.none { it.index == sounding.index } != false
            return
        }
        when {
            fileEnd != null && end > fileEnd + CHAPTER_SLACK_SECONDS -> exoPlayer.pauseAtEndOfMediaItems = false
            fileEnd != null && end >= fileEnd - CHAPTER_SLACK_SECONDS -> exoPlayer.pauseAtEndOfMediaItems = true
            else -> {
                exoPlayer.pauseAtEndOfMediaItems = false
                chapterStop = exoPlayer.createMessage { _, _ ->
                    if (sleep.state.value != Sleep.EndOfChapter) return@createMessage
                    note("player: paused by the sleep timer at the end of the chapter")
                    player.pause()
                    sleep.cancel()
                }
                    .setLooper(player.applicationLooper)
                    .setPosition(player.currentMediaItemIndex, ((end - entry.startOffsetSeconds) * 1000).toLong())
                    .setDeleteAfterDelivery(true)
                    .send()
            }
        }
    }

    /** The entry after the current one, when it is the next file of the same book. */
    private fun followingFile(): MediaItem? {
        val next = player.currentMediaItemIndex + 1
        if (next >= player.mediaItemCount) return null
        return player.getMediaItemAt(next).takeIf { it.workKey != null && it.workKey == player.currentMediaItem?.workKey }
    }

    /** Where the file of [entry] ends in the whole book: where the next file starts, or else by its own length. Null when neither is known. */
    private fun fileEndSeconds(entry: QueueTrack): Double? {
        followingFile()?.startOffsetSeconds?.takeIf { it > entry.startOffsetSeconds }?.let { return it }
        val known = player.duration.takeIf { it != C.TIME_UNSET && it > 0 }?.let { it / 1000.0 } ?: entry.durationSeconds.takeIf { it > 0 }?.toDouble()
        return known?.let { entry.startOffsetSeconds + it }
    }

    override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
        // The track (or the chapter that ends with its file) the sleep timer waited for has ended.
        if (!playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM && sleep.state.value.waitsForAnEnd()) sleep.cancel()
    }

    private fun Sleep?.waitsForAnEnd() = this == Sleep.EndOfTrack || this == Sleep.EndOfChapter

    override fun snapshot(): LocalSnapshot {
        val tracks = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).toQueueTrack() }
        return LocalSnapshot(
            queue = SharedQueue(tracks, player.currentMediaItemIndex.coerceIn(0, (tracks.size - 1).coerceAtLeast(0)), player.shuffleModeEnabled),
            positionMillis = player.currentPosition.coerceAtLeast(0),
            playing = player.isPlaying,
            shareable = (0 until player.mediaItemCount).none { player.getMediaItemAt(it).isSpoken },
        )
    }

    override fun adopt(queue: SharedQueue, positionMillis: Long) {
        if (queue.tracks.isEmpty()) return
        note("devices: taking over the account's queue, ${queue.tracks.size} tracks, paused at item ${queue.index + 1}")
        flow.stop()
        adopting = true
        try {
            // Two devices of one account do not play against each other: the one that was chosen last plays.
            player.pause()
            player.shuffleModeEnabled = queue.shuffle
            player.setMediaItems(queue.tracks.map { it.toMediaItem() }, queue.index.coerceIn(0, queue.tracks.lastIndex), positionMillis.coerceAtLeast(0))
        } finally {
            adopting = false
        }
    }

    override fun seekTo(positionMillis: Long) {
        adopting = true
        try {
            player.seekTo(positionMillis.coerceAtLeast(0))
        } finally {
            adopting = false
        }
    }

    override fun setShuffle(on: Boolean) {
        adopting = true
        try {
            player.shuffleModeEnabled = on
        } finally {
            adopting = false
        }
    }

    private fun changedHere(soon: Boolean = false) {
        if (!adopting && !holdsSpoken()) sync.localChanged(soon)
    }

    /** The queue holds an episode or a book. Such a queue is made of nothing else. */
    private fun holdsSpoken(): Boolean = player.currentMediaItem?.isSpoken == true

    /** The id the listening clock counts under: an episode or a book is not counted, so it has none. */
    private fun countedId(item: MediaItem?): String? = item?.takeUnless { it.isSpoken }?.mediaId

    /** An episode or a book plays at the speed chosen for its kind, with the voice at its own pitch; music as it is. */
    private fun applySpeed() {
        val wanted = when (player.currentMediaItem?.kind) {
            MediaKind.Episode -> preferences.value.podcastSpeed
            MediaKind.BookFile -> preferences.value.bookSpeed
            else -> 1f
        }
        if (player.playbackParameters.speed != wanted || player.playbackParameters.pitch != 1f) player.playbackParameters = PlaybackParameters(wanted, 1f)
    }

    /**
     * Hands over where the episode or the book is. [finished] is only ever said at its end. A place at
     * the very start says nothing and is not handed over, as in the web app, so that opening something
     * does not wipe where the person was on another device.
     */
    private fun notePlace(item: MediaItem? = player.currentMediaItem, positionMillis: Long = player.currentPosition, finished: Boolean = atEndOfAll()) {
        val progress = spoken ?: return
        if (forgetting) return
        val entry = item?.takeIf { it.isSpoken }?.toQueueTrack() ?: return
        val id = (if (entry.kind == MediaKind.Episode) entry.episodeId else entry.bookId) ?: return
        val length = entry.wholeDurationSeconds.takeIf { it > 0 }
            ?: player.duration.takeIf { entry.kind == MediaKind.Episode && item === player.currentMediaItem && it != C.TIME_UNSET && it > 0 }?.let { it / 1000.0 }
            ?: 0.0
        val here = BookMath.wholeSeconds(entry.startOffsetSeconds, positionMillis)
        val seconds = if (finished && length > 0) length else here
        if (seconds <= 0 && !finished) return
        val place = SpokenPlace(
            kind = if (entry.kind == MediaKind.Episode) SpokenKind.Episode else SpokenKind.Book,
            id = id,
            podcastId = entry.podcastId,
            seconds = seconds,
            durationSeconds = length,
            finished = finished,
            atMillis = wallClockMillis(),
        )
        val last = lastPlace
        if (last != null && last.key == place.key) {
            if (last.finished == place.finished && kotlin.math.abs(last.seconds - place.seconds) < SAME_PLACE_SECONDS) return
            // Still standing at the end it was heard to: that stays finished.
            if (last.finished && !place.finished && place.seconds >= last.seconds - SAME_PLACE_SECONDS) return
        }
        lastPlace = place
        progress.note(place)
        reports.launch { progress.send() }
    }

    /** The player has played the last entry to its end. */
    private fun atEndOfAll(): Boolean = player.playbackState == Player.STATE_ENDED && !player.hasNextMediaItem()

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
        note("service: the device was unlinked, the queue is forgotten")
        clock.onStopped(elapsedMillis())
        // The place in an episode or a book is not told to anyone: the account it belonged to is gone.
        forgetting = true
        try {
            player.stop()
            player.clearMediaItems()
        } finally {
            forgetting = false
        }
        lastPlace = null
        store.forget()
        sync.reset()
        sleep.cancel()
        measured.clear()
        flow.stop()
    }

    private fun queueIds(): List<String> = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaId }

    private fun checkFlow() {
        if (!extending) flow.seen(queueIds(), player.shuffleModeEnabled)
    }

    /**
     * Flow goes on by itself: when few of its tracks are left to play, the server is asked for the ones
     * that follow the last of them. An empty answer ends the session; a server that could not be reached
     * is asked again a little later.
     */
    private fun extendFlow() {
        val session = flow.session.value ?: return
        if (!session.armed || flowJob?.isActive == true || !player.playWhenReady || holdsSpoken()) return
        val count = player.mediaItemCount
        if (count == 0 || count - player.currentMediaItemIndex - 1 > FLOW_REFILL_AT) return
        val server = api() ?: return
        val ids = session.trackIds
        val known = session.known()
        flowJob = scope.launch {
            val answer = attempt { server.flow(FlowRequest(seedTrackId = ids.last(), limit = FLOW_BATCH, excludeTrackIds = known.takeLast(FLOW_EXCLUDE_MAX))) }
            // Something else was chosen while the server was picking.
            if (flow.session.value?.trackIds != ids) return@launch
            when (answer) {
                is Outcome.Ok -> {
                    val left = known.toSet()
                    val added = answer.value.toFlowBatch().tracks.filter { it.playable && it.id !in left }.distinctBy { it.id }.map { it.toQueueTrack() }
                    if (added.isEmpty()) flow.stop() else append(added)
                }
                // The track Flow would continue from is gone from the library.
                is Outcome.Failed -> if ((answer.failure as? Failure.Http)?.status == 404) flow.stop()
            }
        }
    }

    /** Adds Flow's next tracks. A queue that would grow too long loses tracks that were played long ago. */
    private fun append(added: List<QueueTrack>) {
        val overflow = player.mediaItemCount + added.size - PlayerConnection.MAX_QUEUE
        val dropped = if (overflow > 0) minOf(overflow, (player.currentMediaItemIndex - FLOW_HISTORY).coerceAtLeast(0)) else 0
        val fits = added.take(PlayerConnection.MAX_QUEUE - (player.mediaItemCount - dropped))
        if (fits.isEmpty()) return
        extending = true
        try {
            flow.extended(fits.map { it.id }, dropped)
            if (dropped > 0) player.removeMediaItems(0, dropped)
            player.addMediaItems(fits.map { it.toMediaItem() })
        } finally {
            extending = false
        }
    }

    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        report(clock.onTrackChanged(countedId(mediaItem), player.isPlaying, elapsedMillis()))
        applyLevelling()
        applySpeed()
        if (sleep.state.value == Sleep.EndOfChapter) armSleep()
        measureAhead()
        warmNext()
        savePlace()
        changedHere()
        extendFlow()
        lookAhead()
    }

    override fun onIsPlayingChanged(isPlaying: Boolean) {
        clock.onPlayingChanged(isPlaying, countedId(player.currentMediaItem), elapsedMillis())
        if (isPlaying) {
            failuresInARow = 0
            lookAhead()
            warmNext()
            changedHere()
            extendFlow()
        } else {
            notePlace()
            savePlace()
            // A pause is when another device is most likely to take over: it gets the exact second at once.
            changedHere(soon = true)
        }
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_ENDED) {
            report(clock.onStopped(elapsedMillis()))
            notePlace()
            savePlace()
            if (sleep.state.value.waitsForAnEnd()) sleep.cancel()
        }
    }

    @androidx.annotation.OptIn(UnstableApi::class)
    override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
        if (reason == Player.DISCONTINUITY_REASON_SEEK && oldPosition.mediaItemIndex == newPosition.mediaItemIndex) changedHere()
        when (reason) {
            // A seek in an episode or a book, also into another file of the book: the new place is the one to keep.
            Player.DISCONTINUITY_REASON_SEEK, Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT -> {
                notePlace(finished = false)
                // Also while paused, when the ten-second save does not run: a place scrubbed to and then
                // left was lost when the system ended the idle app.
                savePlace()
                if (sleep.state.value == Sleep.EndOfChapter) armSleep()
            }
            // Something else was chosen while an episode or a book was there: where it was is kept.
            Player.DISCONTINUITY_REASON_REMOVE -> notePlace(oldPosition.mediaItem, oldPosition.positionMs, finished = false)
            else -> Unit
        }
    }

    override fun onTimelineChanged(timeline: Timeline, reason: Int) {
        if (reason != Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) return
        val tracks = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).toQueueTrack() }
        scope.launch(io) { store.writeTracks(tracks) }
        // A new queue is shuffled from the track it starts with. A queue that only gained, lost or moved
        // tracks keeps its order: what was heard is not played again.
        val before = windows
        windows = currentWindows()
        if (windows.none { it in before }) shuffleFromHere() else addedPlayLast(before)
        checkFlow()
        measureAhead()
        savePlace()
        changedHere()
        extendFlow()
        lookAhead()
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
        checkFlow()
        shuffleFromHere()
        warmed = null
        warmNext()
        savePlace()
        changedHere()
        lookAhead()
    }

    override fun onRepeatModeChanged(repeatMode: Int) {
        savePlace()
        lookAhead()
    }

    /**
     * A track the server cannot deliver (its file is gone or damaged) is stepped over, so one bad track
     * does not end an evening. After three in a row the player stops: then it is not the tracks.
     *
     * A track that could not be loaded for want of a connection is another matter: nothing is wrong
     * with it, and stepping through a queue of such tracks would only empty it. Playback goes on only
     * when a downloaded track comes later, and then with that one; otherwise it stops where it is, on
     * the track that will play again when there is a connection.
     */
    override fun onPlayerError(error: PlaybackException) {
        if (isRefusedKey(error)) return
        // An episode that cannot be played has nothing to step on to, and a book with a file missing is
        // not helped by going on with the next one.
        if (holdsSpoken()) return
        if (!PatientLoadPolicy.isFinal(error)) {
            if (isNoConnection(error)) goOnWithDownloaded(failedIndex(error))
            return
        }
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) return
        val after = indexAfter(failedIndex(error))
        if (after == C.INDEX_UNSET) return
        failuresInARow++
        note("player: stepping over a track that cannot be played, to item ${after + 1}")
        player.seekTo(after, 0)
        player.prepare()
        player.play()
    }

    private fun goOnWithDownloaded(failed: Int) {
        val next = nextOnDevice(failed)
        if (next == C.INDEX_UNSET) return
        note("player: no connection, going on with a downloaded track, item ${next + 1}")
        player.seekTo(next, 0)
        player.prepare()
        player.play()
    }

    /** The first downloaded track after [index] in the order the player is in, or none. Each entry is looked at once. */
    private fun nextOnDevice(index: Int): Int {
        var candidate = indexAfter(index)
        repeat(player.mediaItemCount) {
            if (candidate == C.INDEX_UNSET || candidate == index) return C.INDEX_UNSET
            if (onDevice(player.getMediaItemAt(candidate).mediaId)) return candidate
            candidate = indexAfter(candidate)
        }
        return C.INDEX_UNSET
    }

    private fun lookAhead() {
        deviceAhead = nextOnDevice(player.currentMediaItemIndex) != C.INDEX_UNSET
    }

    /**
     * True when loading a track should give up at once instead of waiting for the connection to come
     * back: there is none, and a downloaded track is waiting further on. May be asked from any thread.
     */
    fun shouldMoveOn(): Boolean = deviceAhead && offline()

    private fun isNoConnection(error: PlaybackException): Boolean =
        error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED || error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT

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
        val item = player.currentMediaItem
        player.volume = if (preferences.value.levelling && item?.isSpoken != true) Levelling.gain(item?.loudness ?: measured[item?.mediaId]) else 1f
    }

    /**
     * Tracks from a station, from Flow or from another device come without their loudness. With levelling
     * on, the server is asked for it: for the track that plays and the ones after it, once per track.
     */
    private fun measureAhead() {
        if (!preferences.value.levelling || holdsSpoken()) return
        val from = player.currentMediaItemIndex
        if (from !in 0 until player.mediaItemCount) return
        val ids = (from until minOf(player.mediaItemCount, from + MEASURE_AHEAD))
            .map { player.getMediaItemAt(it) }
            .filter { it.loudness == null && it.mediaId !in measured }
            .map { it.mediaId }
            .distinct()
        if (ids.isEmpty()) return
        val server = api() ?: return
        ids.forEach { measured[it] = null }
        scope.launch {
            when (val answer = attempt { server.loudness(ids.joinToString(",")) }) {
                is Outcome.Ok -> {
                    answer.value.tracks.forEach { measured[it.id] = it.loudness }
                    applyLevelling()
                }
                // Asked again the next time these tracks come up.
                is Outcome.Failed -> ids.forEach { measured.remove(it) }
            }
        }
    }

    /** With a transcode chosen, the server is asked to prepare the next track so the change is seamless. */
    private fun warmNext() {
        val chosen = quality()
        if (chosen == Quality.Original || !player.isPlaying || holdsSpoken()) return
        val index = player.nextMediaItemIndex
        if (index == C.INDEX_UNSET) return
        val id = player.getMediaItemAt(index).mediaId
        // Played from the device: the server has nothing to prepare.
        if (onDevice(id)) return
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

    /**
     * Tells the server what was heard. A server that could not be reached is tried a few more times; when
     * that does not help, or there is no connection to begin with, the listen is kept for later with the
     * moment it ended, which is what the server then records. An answer of any kind settles it, so a
     * listen the server knows is never kept as well.
     */
    private fun report(listened: Listened?) {
        listened ?: return
        val endedAt = wallClockMillis()
        reports.launch {
            // Unlinked: there is nobody to tell, now or later.
            if (api() == null) return@launch
            val waits = if (offline()) emptyList() else listOf(0L) + retryDelaysMillis
            for (wait in waits) {
                delay(wait)
                val server = api() ?: return@launch
                val answer = attempt { server.reportPlay(PlayRequest(listened.trackId, listened.seconds)) }
                // An answer, also a refusal, settles it. Only a server that could not be reached is tried again.
                if (answer is Outcome.Ok || (answer as Outcome.Failed).failure !is Failure.Unreachable) return@launch
            }
            playLater?.invoke(listened.trackId, listened.seconds, endedAt)
        }
    }

    companion object {
        const val SAVE_EVERY_MILLIS = 10_000L

        /** How often the place in an episode or a book is told while it plays: as often as the web app does. */
        const val PLACE_EVERY_MILLIS = 15_000L

        /** Two places of one thing closer together than this are told once. */
        const val SAME_PLACE_SECONDS = 1.0

        /** A chapter that ends this close to the end of its file ends with the file. */
        const val CHAPTER_SLACK_SECONDS = 0.5

        /** Every third save of the place also tells the server where playback is. */
        const val SHARE_EVERY_SAVES = 3

        /** The server gives the loudness of at most fifty tracks at once. */
        const val MEASURE_AHEAD = 50
        const val MAX_FAILURES_IN_A_ROW = 3

        /** Flow asks for more when this many tracks or fewer are left after the one that plays. */
        const val FLOW_REFILL_AT = 6
        const val FLOW_BATCH = 20

        /** The server takes at most 250 ids to leave out. */
        const val FLOW_EXCLUDE_MAX = 240

        /** Played tracks that stay in a long Flow queue, for "previous". */
        const val FLOW_HISTORY = 8
    }
}
