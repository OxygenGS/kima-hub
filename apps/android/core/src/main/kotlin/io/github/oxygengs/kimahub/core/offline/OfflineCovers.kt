package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.await
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Request
import okio.buffer
import okio.sink

/**
 * The covers of what is saved, kept next to the audio so that a downloaded album still has its picture
 * with no connection. The picture cache of the screens is no promise: it is limited in size and the
 * system may empty it.
 *
 * One file per cover under [root], in one size ([PIXELS]), named by a digest of the cover's reference:
 * a reference is whatever the server sends and never becomes part of a path. Which covers are wanted is
 * read from the database: those of the saved groups and of their tracks. [sync] fetches what is missing
 * and deletes what nothing saved needs any more; it runs by itself whenever a group is saved or
 * removed, and the download work calls it once more, for tracks a playlist gained since.
 *
 * Covers are small and do not count towards the person's limit for downloads.
 *
 * [connection] is the signed-in server, or null when the device is not linked.
 */
class OfflineCovers(
    private val db: OfflineDb,
    private val root: File,
    private val connection: () -> ServerConnection?,
    scope: CoroutineScope,
    private val io: CoroutineDispatcher = Dispatchers.IO,
) : SessionCleanup {
    private val working = Mutex()
    private val mutableSaved = MutableStateFlow<Set<String>>(emptySet())

    /** The covers on the device, by [name]. Empty for a moment after the app started, until the folder is read. */
    val saved: StateFlow<Set<String>> = mutableSaved.asStateFlow()

    init {
        scope.launch {
            // The newest list of groups is the one that counts: a comparison still fetching for an older one stops.
            db.groups().keys().distinctUntilChanged().collectLatest { sync() }
        }
    }

    /**
     * The file of the cover [reference], or null when it is not on the device. Looks only at what is
     * known in memory, so it may be asked from any thread, the one that draws included.
     */
    fun file(reference: String): File? {
        val name = name(reference)
        return if (name in mutableSaved.value) File(root, name) else null
    }

    /**
     * Makes the folder hold exactly the covers of what is saved, as far as the server can be reached.
     * Safe to stop at any moment: a cover is there whole or not at all.
     */
    suspend fun sync(): Unit = working.withLock {
        withContext(io) {
            val wanted = wanted()
            val onDisk = root.list().orEmpty().toSet()
            (onDisk - wanted.keys).forEach { File(root, it).delete() }
            val have = (onDisk intersect wanted.keys).toMutableSet()
            mutableSaved.value = have.toSet()

            val server = connection() ?: return@withContext
            var unseen = 0
            for ((name, reference) in wanted) {
                if (name in have) continue
                currentCoroutineContext().ensureActive()
                when (fetch(server, reference, name)) {
                    Fetched.Saved -> {
                        have += name
                        // Told in batches: every screen that shows a cover looks again when this changes.
                        if (++unseen >= TELL_EVERY) {
                            mutableSaved.value = have.toSet()
                            unseen = 0
                        }
                    }
                    Fetched.Refused -> Unit
                    // No use asking for the next hundred: they are fetched the next time.
                    Fetched.Unreachable -> break
                }
            }
            mutableSaved.value = have.toSet()
        }
    }

    /** The device was unlinked: the pictures belong to the account that was signed in. */
    override suspend fun clear() = working.withLock {
        withContext(io) {
            root.deleteRecursively()
            mutableSaved.value = emptySet()
        }
    }

    /** Every cover something saved needs, by file name. */
    private suspend fun wanted(): Map<String, String> {
        // An episode's description has its picture under another name; it is the picture of its group as well.
        val ofTracks = db.tracks().descriptions().mapNotNull { json -> runCatching { KimaJson.decodeFromString(Track.serializer(), json).coverArt }.getOrNull() }
        return (db.groups().covers() + ofTracks).filter { it.isNotBlank() }.distinct().associateBy(::name)
    }

    private enum class Fetched { Saved, Refused, Unreachable }

    private suspend fun fetch(server: ServerConnection, reference: String, name: String): Fetched {
        val part = File(root, name + PART)
        try {
            val response = server.http.newCall(Request.Builder().url(server.coverUrl(reference, PIXELS)).build()).await()
            response.use {
                if (!it.isSuccessful) return Fetched.Refused
                if (!root.isDirectory && !root.mkdirs() && !root.isDirectory) return Fetched.Unreachable
                val source = it.body.source()
                part.sink().buffer().use { out ->
                    var written = 0L
                    while (true) {
                        val read = source.read(out.buffer, CHUNK_BYTES)
                        if (read == -1L) break
                        written += read
                        // Not a cover: nothing the server makes at this size is anywhere near as large.
                        if (written > MAX_BYTES) return Fetched.Refused
                        out.emitCompleteSegments()
                    }
                }
            }
            Files.move(part.toPath(), File(root, name).toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            return Fetched.Saved
        } catch (_: IOException) {
            return Fetched.Unreachable
        } finally {
            part.delete()
        }
    }

    companion object {
        /** The one size that is kept: enough for an album page and for the lock screen. */
        const val PIXELS = 640
        private const val PART = ".part"
        private const val CHUNK_BYTES = 64 * 1024L
        private const val MAX_BYTES = 8L * 1024 * 1024
        private const val TELL_EVERY = 24

        /** The file name for a cover: letters and digits only, the same for the same reference every time. */
        fun name(reference: String): String =
            MessageDigest.getInstance("SHA-256").digest(reference.toByteArray()).take(16).joinToString("") { "%02x".format(it) }
    }
}
