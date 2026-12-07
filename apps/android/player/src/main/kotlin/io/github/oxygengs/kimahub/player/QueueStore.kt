package io.github.oxygengs.kimahub.player

import io.github.oxygengs.kimahub.core.contract.KimaJson
import java.io.File
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable

/** The queue as it was when the app was last seen, so playback can pick up after the app was closed or killed. */
data class SavedQueue(
    val tracks: List<QueueTrack> = emptyList(),
    val index: Int = 0,
    val positionMillis: Long = 0,
    val shuffle: Boolean = false,
    val repeat: Int = 0,
) {
    val isEmpty: Boolean get() = tracks.isEmpty()
}

@Serializable
private data class SavedTracks(val tracks: List<QueueTrack> = emptyList())

@Serializable
private data class SavedPlace(val index: Int = 0, val positionMillis: Long = 0, val shuffle: Boolean = false, val repeat: Int = 0)

/**
 * Small files in the app's private storage: the tracks (written when the queue changes), the place in
 * it (written often), and what was last agreed with the server about the queue. They name tracks, never
 * the server or the key.
 */
class QueueStore(private val directory: File) {
    private val tracksFile get() = File(directory, "queue.json")
    private val placeFile get() = File(directory, "queue-place.json")
    private val markFile get() = File(directory, "queue-sync.json")
    private val flowFile get() = File(directory, "queue-flow.json")

    @Synchronized
    fun read(): SavedQueue {
        val tracks = readFile(tracksFile, SavedTracks.serializer())?.tracks.orEmpty()
        if (tracks.isEmpty()) return SavedQueue()
        val place = readFile(placeFile, SavedPlace.serializer()) ?: SavedPlace()
        val inRange = place.index in tracks.indices
        return SavedQueue(
            tracks = tracks,
            index = if (inRange) place.index else 0,
            positionMillis = if (inRange) place.positionMillis.coerceAtLeast(0) else 0,
            shuffle = place.shuffle,
            repeat = place.repeat.coerceIn(0, 2),
        )
    }

    @Synchronized
    fun writeTracks(tracks: List<QueueTrack>) {
        if (tracks.isEmpty()) clear() else writeFile(tracksFile, SavedTracks.serializer(), SavedTracks(tracks))
    }

    @Synchronized
    fun writePlace(index: Int, positionMillis: Long, shuffle: Boolean, repeat: Int) {
        writeFile(placeFile, SavedPlace.serializer(), SavedPlace(index, positionMillis, shuffle, repeat))
    }

    /** Emptying the queue forgets the tracks and the place; what was agreed with the server stays. */
    @Synchronized
    fun clear() {
        tracksFile.delete()
        placeFile.delete()
    }

    /** The device was unlinked: nothing of the account stays behind. */
    @Synchronized
    fun forget() {
        clear()
        markFile.delete()
        flowFile.delete()
    }

    @Synchronized
    fun readFlow(): FlowSession? = readFile(flowFile, FlowSession.serializer())?.takeIf { it.trackIds.isNotEmpty() }

    /** Written last wins: the newest state of the session is what a restart finds. */
    @Synchronized
    fun writeFlow(session: FlowSession?) {
        if (session == null) flowFile.delete() else writeFile(flowFile, FlowSession.serializer(), session)
    }

    @Synchronized
    fun readMark(): SyncMark = readFile(markFile, SyncMark.serializer()) ?: SyncMark()

    @Synchronized
    fun writeMark(mark: SyncMark) = writeFile(markFile, SyncMark.serializer(), mark)

    private fun <T> readFile(file: File, serializer: KSerializer<T>): T? = try {
        if (file.exists()) KimaJson.decodeFromString(serializer, file.readText()) else null
    } catch (_: Exception) {
        file.delete()
        null
    }

    private fun <T> writeFile(file: File, serializer: KSerializer<T>, value: T) {
        runCatching {
            directory.mkdirs()
            val temporary = File(directory, file.name + ".new")
            temporary.writeText(KimaJson.encodeToString(serializer, value))
            if (!temporary.renameTo(file)) {
                file.delete()
                temporary.renameTo(file)
            }
        }
    }
}
