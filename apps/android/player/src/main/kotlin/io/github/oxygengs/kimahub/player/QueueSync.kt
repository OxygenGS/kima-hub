package io.github.oxygengs.kimahub.player

import io.github.oxygengs.kimahub.core.contract.ArtistRefWire
import io.github.oxygengs.kimahub.core.contract.FlatAlbumWire
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.contract.PlaybackStateWire
import io.github.oxygengs.kimahub.core.contract.QueueEntryWire
import io.github.oxygengs.kimahub.core.contract.SavePlaybackStateRequest
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import kotlin.math.abs
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonNull

/** The part of a queue that an account's devices agree on: the tracks, which one, and shuffle. */
data class SharedQueue(val tracks: List<QueueTrack>, val index: Int, val shuffle: Boolean)

/**
 * The player of this device at one moment. [shareable] is false while it holds a podcast episode or an
 * audiobook: those have their own saved places on the server and are no part of the account's queue.
 */
data class LocalSnapshot(val queue: SharedQueue, val positionMillis: Long, val playing: Boolean, val shareable: Boolean = true)

/** What [QueueSync] needs of the player. Everything is called on the player's thread. */
interface LocalQueue {
    fun snapshot(): LocalSnapshot

    /** Another device chose something else: this one stops and takes it over, paused at [positionMillis]. */
    fun adopt(queue: SharedQueue, positionMillis: Long)

    fun seekTo(positionMillis: Long)

    fun setShuffle(on: Boolean)
}

/**
 * What the server held when this device last agreed with it, in this device's terms. Kept across
 * restarts, so that a change made here while the server was out of reach is still known to be newer.
 */
@Serializable
data class SyncMark(
    /** The server's name for that version of the state; null when there is none this device knows. */
    val base: String? = null,
    /** The tracks, as [QueueSync.queueKey] names them. */
    val queue: String? = null,
    val index: Int = 0,
    val shuffle: Boolean = false,
    val positionMillis: Long = 0,
    /** This device holds a part of a longer queue: its first track is the server's entry number [offset]. */
    val offset: Int = 0,
    /** The server holds something this app does not play (a podcast, an audiobook). */
    val foreign: Boolean = false,
)

/**
 * Keeps this device's queue and the account's saved queue the same, as the web app does.
 *
 * - A change made here is saved a moment later, on top of the state this device last saw. A queue is sent
 *   only when its tracks changed; otherwise the save is a few numbers.
 * - A change made on another device is taken over here, unless this device has a change of its own the
 *   server does not have yet. Then both are merged: each part this device changed (what plays and its
 *   queue; shuffle) wins, the rest comes from the server.
 * - Where playback is inside the track travels along, so the other device continues at the same second.
 *
 * While this device holds a podcast episode or an audiobook, none of this happens: nothing is saved and
 * nothing is taken over, and what this device last agreed with the server is left as it was. Music that
 * is chosen here afterwards is then a change like any other, and wins over what the server holds.
 *
 * Everything runs one at a time, on the player's thread; only the requests themselves wait elsewhere.
 */
class QueueSync(
    private val api: () -> KimaApi?,
    private val local: LocalQueue,
    private val store: QueueStore,
    private val deviceName: () -> String?,
    private val enabled: () -> Boolean,
    private val scope: CoroutineScope,
    private val io: CoroutineDispatcher = Dispatchers.IO,
    private val settleMillis: Long = 1_000,
    private val maxQueue: Int = PlayerConnection.MAX_QUEUE,
    /** A line for the playback diagnosis. */
    private val note: (String) -> Unit = {},
) {
    private val gate = Mutex()
    private var mark = store.readMark()
    private var pendingSave: Job? = null

    /** Something was chosen on this device since the last agreement. Only matters while there is no [mark]. */
    private var touched = false

    /** The queue, the track or shuffle changed here. [soon]: without the usual moment of waiting (a pause). */
    fun localChanged(soon: Boolean = false) {
        touched = true
        pendingSave?.cancel()
        pendingSave = scope.launch {
            if (!soon) delay(settleMillis)
            save()
        }
    }

    /** Playback went on for a while: the position is worth saving. */
    fun tick() {
        if (pendingSave?.isActive == true) return
        pendingSave = scope.launch { save() }
    }

    /** The server said the saved state changed. [updatedAt] names the new version, null when it was cleared. */
    fun remoteChanged(updatedAt: String?): Job = scope.launch {
        gate.withLock {
            // This device's own save comes back as an event too.
            if (updatedAt != null && updatedAt == mark.base) return@withLock
            note("devices: the server says the account's queue changed")
            pull()
        }
    }

    /** The event stream is (again) connected: whatever happened in between is looked up once. */
    fun look(): Job = scope.launch { gate.withLock { pull() } }

    suspend fun save() = gate.withLock { write(local.snapshot(), mayMerge = true) }

    /**
     * The player is about to go away: what it holds now is saved by [after], which outlives it. Nothing
     * is taken over from the server any more.
     */
    fun close(after: CoroutineScope) {
        pendingSave?.cancel()
        val last = local.snapshot()
        after.launch { gate.withLock { write(last, mayMerge = false) } }
    }

    /** The device was unlinked: nothing of the old account is remembered. */
    fun reset() {
        pendingSave?.cancel()
        touched = false
        mark = SyncMark()
    }

    private suspend fun pull() {
        if (!enabled()) return
        // An episode or a book is not interrupted by what another device chose.
        if (!local.snapshot().shareable) return
        val server = api() ?: return
        val asked = attempt { server.playbackState(mark.base) }
        val element = asked.valueOrNull() ?: return note("devices: the account's queue could not be read: ${(asked as? Outcome.Failed)?.failure?.let(::kind)}")
        if (element is JsonNull) {
            // Nothing is saved, or it was cleared on another device. That is not undone from here, unless
            // this device has a change of its own to say.
            val snapshot = local.snapshot()
            val mine = snapshot.queue.tracks.isNotEmpty() && changedHere(snapshot)
            remember(SyncMark())
            if (mine) write(snapshot, mayMerge = false)
            return
        }
        val remote = runCatching { KimaJson.decodeFromJsonElement(PlaybackStateWire.serializer(), element) }.getOrNull() ?: return
        if (remote.unchanged) return
        take(remote, depth = 0)
    }

    private fun changedHere(snapshot: LocalSnapshot): Boolean {
        val known = mark
        return if (known.base != null && !known.foreign) mainOf(snapshot) != mainOf(known) else touched
    }

    /** Brings this device and the server's [remote] state together. */
    private suspend fun take(remote: PlaybackStateWire, depth: Int) {
        val snapshot = local.snapshot()
        // Chosen while the server was being asked.
        if (!snapshot.shareable) return
        val known = mark
        val hasTracks = snapshot.queue.tracks.isNotEmpty()
        val mainChangedHere = hasTracks && changedHere(snapshot)
        val shuffleChangedHere = hasTracks && known.base != null && !known.foreign && snapshot.queue.shuffle != known.shuffle
        val theirs = remote.shared()

        if (theirs == null) {
            // A podcast or an audiobook on another device. It is left alone, unless music was chosen here since.
            remember(SyncMark(base = remote.updatedAt, foreign = true))
            if (mainChangedHere) write(snapshot, mayMerge = depth < MAX_MERGES, depth = depth + 1)
            return
        }

        val (queue, offset) = theirs
        val theirMark = SyncMark(
            base = remote.updatedAt,
            queue = queueKey(queue.tracks),
            index = queue.index,
            shuffle = queue.shuffle,
            positionMillis = remote.position,
            offset = offset,
        )
        if (mainChangedHere) {
            // What plays here is newer than what the server has. Shuffle comes from whoever changed it.
            if (!shuffleChangedHere && snapshot.queue.shuffle != queue.shuffle) local.setShuffle(queue.shuffle)
            remember(theirMark)
            write(local.snapshot(), mayMerge = depth < MAX_MERGES, depth = depth + 1)
            return
        }

        val sameMain = mainOf(snapshot) == mainOf(theirMark)
        val shuffle = if (shuffleChangedHere) snapshot.queue.shuffle else queue.shuffle
        if (!sameMain) {
            local.adopt(queue.copy(shuffle = shuffle), remote.position)
        } else {
            // The same track in the same queue. A device that is silent moves to where the other one got to.
            if (!snapshot.playing && abs(remote.position - snapshot.positionMillis) > POSITION_SLACK_MILLIS) local.seekTo(remote.position)
            if (snapshot.queue.shuffle != shuffle) local.setShuffle(shuffle)
        }
        touched = false
        remember(theirMark)
        if (shuffleChangedHere) write(local.snapshot(), mayMerge = depth < MAX_MERGES, depth = depth + 1)
    }

    private suspend fun write(snapshot: LocalSnapshot, mayMerge: Boolean, depth: Int = 0) {
        if (!enabled() || !snapshot.shareable) return
        val server = api() ?: return
        val queue = snapshot.queue
        if (queue.tracks.isEmpty()) return
        val known = mark
        val agreed = known.base != null && !known.foreign
        val sameQueue = agreed && known.queue == queueKey(queue.tracks)
        val sameMain = sameQueue && known.index == queue.index
        val sameShuffle = agreed && known.shuffle == queue.shuffle
        val samePosition = abs(known.positionMillis - snapshot.positionMillis) < POSITION_SLACK_MILLIS
        if (sameMain && sameShuffle && samePosition) return

        val offset = if (sameQueue) known.offset else 0
        val body = SavePlaybackStateRequest(
            playbackType = "track",
            trackId = queue.tracks.getOrNull(queue.index)?.id,
            queue = if (sameQueue) null else queue.tracks.map { it.toEntry() },
            currentIndex = offset + queue.index,
            isShuffle = queue.shuffle,
            position = snapshot.positionMillis,
            changedBy = deviceName()?.takeIf { it.isNotBlank() },
            baseUpdatedAt = known.base,
        )
        when (val answer = attempt { server.savePlaybackState(body) }) {
            is Outcome.Ok -> {
                note("devices: saved this device's queue (${if (sameQueue) "place only" else "${queue.tracks.size} tracks"})")
                touched = false
                remember(
                    SyncMark(
                        base = answer.value.updatedAt,
                        queue = queueKey(queue.tracks),
                        index = queue.index,
                        shuffle = queue.shuffle,
                        positionMillis = snapshot.positionMillis,
                        offset = offset,
                    ),
                )
            }
            is Outcome.Failed -> {
                // Another device wrote in between. Its state is fetched and merged with this one.
                val conflict = (answer.failure as? Failure.Http)?.status == 409
                note("devices: saving was refused: ${if (conflict) "another device wrote first" else kind(answer.failure)}")
                if (conflict && mayMerge) merge(depth)
                // Anything else (no connection, a server error): the next change or tick tries again.
            }
        }
    }

    private suspend fun merge(depth: Int) {
        val server = api() ?: return
        val element = attempt { server.playbackState(null) }.valueOrNull() ?: return
        if (element is JsonNull) {
            // Cleared elsewhere in the meantime: this device's newer choice starts it again.
            remember(SyncMark())
            write(local.snapshot(), mayMerge = false)
            return
        }
        val remote = runCatching { KimaJson.decodeFromJsonElement(PlaybackStateWire.serializer(), element) }.getOrNull() ?: return
        take(remote, depth)
    }

    /** A failure by its kind, without its text: that can name the server. */
    private fun kind(failure: Failure): String = when (failure) {
        is Failure.Http -> "the server answered ${failure.status}"
        is Failure.Unreachable -> "the server was not reached (${failure.cause.javaClass.simpleName})"
        is Failure.Untrusted -> "the server's certificate was not trusted"
        is Failure.BadAnswer -> "the answer could not be read (${failure.cause.javaClass.simpleName})"
    }

    private suspend fun remember(next: SyncMark) {
        mark = next
        withContext(io) { store.writeMark(next) }
    }

    /**
     * The server's state as a queue for this device, and where that queue starts in the server's. Null
     * when it is not music, or names no tracks. Of a queue longer than this device holds, the part around
     * the playing track is taken.
     */
    private fun PlaybackStateWire.shared(): Pair<SharedQueue, Int>? {
        if (playbackType != "track") return null
        val entries = queue.orEmpty().filter { it.id.isNotEmpty() }
        if (entries.isEmpty()) return null
        // The index is trusted when it points at the track that is named; otherwise the track is looked for.
        val named = trackId?.let { id -> if (entries.getOrNull(currentIndex)?.id == id) currentIndex else entries.indexOfFirst { it.id == id } } ?: -1
        val index = (if (named >= 0) named else currentIndex).coerceIn(0, entries.lastIndex)
        val start = if (entries.size <= maxQueue) 0 else (index - maxQueue / 10).coerceIn(0, entries.size - maxQueue)
        val part = entries.subList(start, minOf(entries.size, start + maxQueue))
        return SharedQueue(part.map { it.toQueueTrack() }, index - start, isShuffle) to start
    }

    private fun mainOf(snapshot: LocalSnapshot) = "${snapshot.queue.index}@${queueKey(snapshot.queue.tracks)}"

    private fun mainOf(known: SyncMark) = "${known.index}@${known.queue}"

    companion object {
        /** Two positions closer together than this are the same place. */
        const val POSITION_SLACK_MILLIS = 2_000L

        /** A merge can meet yet another write; after this many it waits for the next change. */
        private const val MAX_MERGES = 2

        /** Names a list of tracks by its ids, in order: equal lists get equal names. */
        fun queueKey(tracks: List<QueueTrack>): String = "${tracks.size}:${tracks.fold(17) { hash, track -> 31 * hash + track.id.hashCode() }}"

        fun QueueTrack.toEntry() = QueueEntryWire(
            id = id,
            title = title,
            duration = durationSeconds,
            artist = ArtistRefWire(id = artistId.orEmpty(), name = artistName),
            album = FlatAlbumWire(id = albumId.orEmpty(), title = albumTitle, coverArt = coverArt),
        )

        fun QueueEntryWire.toQueueTrack() = QueueTrack(
            id = id,
            title = title,
            artistName = artist?.name.orEmpty(),
            albumTitle = album?.title.orEmpty(),
            albumId = album?.id?.takeIf { it.isNotEmpty() },
            artistId = artist?.id?.takeIf { it.isNotEmpty() },
            coverArt = album?.let { it.coverArt ?: it.coverUrl },
            durationSeconds = duration,
        )
    }
}
