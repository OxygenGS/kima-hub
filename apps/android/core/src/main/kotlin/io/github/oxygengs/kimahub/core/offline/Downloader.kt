package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.await
import io.github.oxygengs.kimahub.core.net.isAboutTrust
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.UnknownHostException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Request
import okhttp3.Response
import okio.BufferedSource

/** Why the queue of downloads stopped. */
enum class QueueResult {
    /** Nothing is waiting any more. */
    Finished,

    /** The device is not linked, or the server refused its key. */
    NotLinked,

    /** The limit for downloads is reached or the device is nearly full. What waits keeps waiting. */
    StorageFull,

    /** The server could not be reached or kept failing: worth trying again later. */
    Unreachable,
}

/**
 * The download that is running. [track] is null when the saved description cannot be read, and for a
 * podcast episode, which is no track; [trackId] is then the episode's name in the offline store.
 */
data class DownloadProgress(
    val trackId: String,
    val track: Track?,
    val bytesDone: Long,
    /** Null while the server has not said how large the file is. */
    val bytesTotal: Long?,
    /** How many more tracks wait behind this one. */
    val remaining: Int,
)

/**
 * Fetches what [Offline] queued, one track at a time, the oldest first.
 *
 * It knows nothing of Android: whether the connection is the right kind, and running at all while the
 * app is closed, is the job of whoever calls [runQueue]. What it does take care of is that a download
 * can stop at any byte, for any reason, and go on from there the next time.
 *
 * Going on works like this. The bytes so far stay in a `.part` file, and the row remembers the `ETag`
 * the server gave with them. The next request asks for the rest with `Range`. The server has no
 * `If-Range`, so the answer is checked here: only a `206` that starts at the byte asked for and carries
 * the same `ETag` continues the file. Anything else means the file changed or the server did not
 * understand, and the track starts again from its first byte.
 *
 * A podcast episode is fetched the same way, from its own route and as the server has it: the quality
 * chosen for downloads does not apply. One thing differs. An episode the server does not hold yet is
 * passed through from its publisher, and that answer has no `ETag`. A download of it that is cut off
 * cannot be continued, because nothing says the next answer is the same file: it starts over. By then
 * the server usually holds the episode itself, and from there on a cut-off download goes on as a
 * track's does.
 *
 * [connection] is the signed-in server, or null when the device is not linked.
 */
class Downloader(
    private val db: OfflineDb,
    private val files: OfflineFiles,
    private val settings: OfflineSettings,
    private val connection: () -> ServerConnection?,
    private val now: () -> Long = System::currentTimeMillis,
    private val retryPauseMillis: Long = 2_000,
) {
    private val tracks = db.tracks()
    private val running = Mutex()
    private val mutableProgress = MutableStateFlow<DownloadProgress?>(null)

    /** What is being fetched, for a notification; null while nothing is. */
    val progress: StateFlow<DownloadProgress?> = mutableProgress.asStateFlow()

    /**
     * Works through the queue and says why it stopped. Never throws, except when it is cancelled; then
     * the unfinished file and how far it got stay, and the next run goes on from there. A second call
     * while one is running waits for it and then finds the queue as the first left it.
     */
    suspend fun runQueue(): QueueResult = running.withLock {
        withContext(Dispatchers.IO) {
            try {
                drain()
            } finally {
                mutableProgress.value = null
            }
        }
    }

    private suspend fun drain(): QueueResult {
        // A run that was killed with the process left its track marked as running.
        tracks.requeueRunning()
        sweep()
        val failures = mutableMapOf<String, Int>()
        while (true) {
            currentCoroutineContext().ensureActive()
            val server = connection() ?: return QueueResult.NotLinked
            val next = tracks.nextQueued() ?: return QueueResult.Finished
            val step = try {
                fetch(server, next)
            } finally {
                // Whatever happened, cancellation included: a row still marked as running goes back to the
                // queue with what is on disk. A row that was settled above is not touched by this.
                withContext(NonCancellable) { tracks.release(next.trackId, files.partBytes(next.trackId)) }
            }
            when (step) {
                Step.Next -> Unit
                Step.NotLinked -> return QueueResult.NotLinked
                Step.StorageFull -> return QueueResult.StorageFull
                Step.Unreachable -> return QueueResult.Unreachable
                Step.Failed -> {
                    val count = (failures[next.trackId] ?: 0) + 1
                    failures[next.trackId] = count
                    if (count >= ATTEMPTS_PER_RUN) {
                        // Given up on for now, so that one bad track does not hold up the queue for good.
                        // What was fetched of it stays, for when the person asks again.
                        tracks.settle(next.trackId, SavedState.FAILED, SavedTrack.SERVER)
                        return QueueResult.Unreachable
                    }
                    delay(retryPauseMillis)
                }
            }
        }
    }

    /** Files without a row: left by a removal that was cut short. Only this class makes files, and it is not making one now. */
    private suspend fun sweep() {
        val onDisk = files.ids()
        if (onDisk.isEmpty()) return
        (onDisk - tracks.ids().toSet()).forEach(files::delete)
    }

    private enum class Step {
        /** This track is dealt with, or has to be asked for once more from the start: look at the queue again. */
        Next,
        NotLinked,
        StorageFull,

        /** The server cannot be reached at all; no track is to blame. */
        Unreachable,

        /** An attempt at this track went wrong. */
        Failed,
    }

    private suspend fun fetch(server: ServerConnection, row: SavedTrack): Step {
        val id = row.trackId
        val episode = if (SpokenIds.isEpisode(id)) row.episode() else null
        if (!OfflineFiles.canKeep(id) || (SpokenIds.isEpisode(id) && episode == null)) {
            // Never saved by this app as it is; no path is made from such an id.
            tracks.settle(id, SavedState.FAILED, SavedTrack.REFUSED)
            return Step.Next
        }
        val limit = settings.current().limitBytes
        // What is on disk is what counts; the row is only written now and then while a download runs.
        val onDisk = files.partBytes(id)
        val have = if (row.etag != null) onDisk else 0
        val others = tracks.totalBytes() - row.bytesDone

        // Before anything is asked of the server: is there room for at least one more byte?
        if (!fits(limit, others, have + 1) || !leavesRoom(1)) return Step.StorageFull
        if (tracks.claim(id) == 0) return Step.Next
        if (have == 0L && (onDisk > 0 || row.bytesDone > 0)) forget(id)
        mutableProgress.value = DownloadProgress(id, row.track(), have, row.bytesTotal, tracks.countQueued())

        val quality = Quality.fromWire(row.quality)
        val request = Request.Builder()
            .url(episode?.let { server.episodeStreamUrl(it.podcastId, it.id) } ?: server.streamUrl(id, quality))
            // The bytes as the server has them: lengths and ranges must mean the same on both sides.
            .header("Accept-Encoding", "identity")
            .header(KimaApi.READ_TIMEOUT_HEADER, (if (quality == Quality.Original || episode != null) PATIENCE_SECONDS else PATIENCE_CONVERTED_SECONDS).toString())
            .apply { if (have > 0) header("Range", "bytes=$have-") }
            .build()
        val call = server.http.newCall(request)
        val response = try {
            call.await()
        } catch (error: IOException) {
            tracks.retryLater(id, have)
            return if (error.saysNoServer()) Step.Unreachable else Step.Failed
        }
        return response.use { receive(call, it, row, have, others, limit) }
    }

    private suspend fun receive(call: Call, response: Response, row: SavedTrack, asked: Long, others: Long, limit: Long?): Step {
        val id = row.trackId
        val code = response.code
        when {
            // The session ends itself when the server refuses the key; nothing is wrong with the track.
            code == 401 -> return Step.NotLinked
            code == 404 -> {
                tracks.settle(id, SavedState.GONE, null)
                forget(id)
                return Step.Next
            }
            // The part on disk is as long as the server's file or longer: it is not a part of that file.
            code == 416 && asked > 0 -> {
                forget(id)
                return Step.Next
            }
            code >= 500 || code == 408 || code == 429 -> {
                tracks.retryLater(id, asked)
                return Step.Failed
            }
            code !in 200..299 -> {
                tracks.settle(id, SavedState.FAILED, SavedTrack.REFUSED)
                forget(id)
                return Step.Next
            }
        }

        val etag = response.header("ETag")
        var have = asked
        if (asked > 0) {
            val continues = code == 206 && etag != null && etag == row.etag && rangeStart(response) == asked
            when {
                continues -> Unit
                // The server sent the whole file instead: taken as it comes, from the first byte.
                code == 200 -> have = 0
                else -> {
                    forget(id)
                    return Step.Next
                }
            }
        } else if (code != 200) {
            tracks.retryLater(id, 0)
            return Step.Failed
        }

        val length = response.body.contentLength().takeIf { it >= 0 }
        val total = if (code == 206) rangeTotal(response) ?: length?.plus(have) else length
        if (tracks.started(id, have, total, etag) == 0) return vanished(id)
        if (total != null && (!fits(limit, others, total) || !leavesRoom(total - have))) return Step.StorageFull

        val part = try {
            files.part(id)
        } catch (_: IOException) {
            // The folder for downloads cannot be made: there is no room even for that.
            return Step.StorageFull
        }
        return when (copy(call, response.body.source(), part, have, row, total, others, limit)) {
            Copied.Whole -> finish(id, part, total)
            Copied.Cut -> {
                tracks.retryLater(id, part.length())
                Step.Failed
            }
            Copied.NoRoom -> Step.StorageFull
            Copied.Unwanted -> vanished(id)
        }
    }

    private suspend fun finish(id: String, part: File, total: Long?): Step {
        val size = part.length()
        if (total != null && size != total) {
            // Not the file the server announced. Nothing of it can be trusted.
            forget(id)
            tracks.retryLater(id, 0)
            return Step.Failed
        }
        try {
            files.promote(id)
        } catch (_: IOException) {
            // The part is no longer where it was written: the track was removed while its last bytes
            // arrived. When it is still wanted after all, it is fetched again.
            forget(id)
            tracks.retryLater(id, 0)
            return Step.Failed
        }
        return if (tracks.finish(id, size, id, now()) == 0) vanished(id) else Step.Next
    }

    /** The track was removed while it was being fetched. */
    private fun vanished(id: String): Step {
        files.delete(id)
        return Step.Next
    }

    private suspend fun forget(id: String) {
        files.delete(id)
        tracks.forgetBytes(id)
    }

    private enum class Copied { Whole, Cut, NoRoom, Unwanted }

    /**
     * Writes the answer's body to the end of [part]. Reading blocks its thread, so a second coroutine
     * waits for cancellation and then cancels the request, which wakes the read with an error.
     */
    private suspend fun copy(
        call: Call,
        source: BufferedSource,
        part: File,
        from: Long,
        row: SavedTrack,
        total: Long?,
        others: Long,
        limit: Long?,
    ): Copied = coroutineScope {
        var over = false
        val watcher = launch(start = CoroutineStart.UNDISPATCHED) {
            try {
                awaitCancellation()
            } finally {
                if (!over) call.cancel()
            }
        }
        try {
            val track = row.track()
            val waiting = mutableProgress.value?.remaining ?: 0
            var written = from
            var reported = from
            var reportedAt = System.nanoTime()
            val buffer = ByteArray(BUFFER_BYTES)
            val out = try {
                FileOutputStream(part, from > 0)
            } catch (_: IOException) {
                // The file cannot be opened for writing: on private storage that is a full disk.
                return@coroutineScope Copied.NoRoom
            }
            out.use {
                while (true) {
                    val read = try {
                        source.read(buffer)
                    } catch (_: IOException) {
                        // Cancelled, or the connection broke. What arrived stays for the next attempt.
                        ensureActive()
                        return@coroutineScope Copied.Cut
                    }
                    if (read == -1) break
                    try {
                        out.write(buffer, 0, read)
                    } catch (_: IOException) {
                        // Writing to the app's own folder fails for one reason in practice: no room.
                        return@coroutineScope Copied.NoRoom
                    }
                    written += read
                    val time = System.nanoTime()
                    if (written - reported >= REPORT_BYTES || time - reportedAt >= REPORT_NANOS) {
                        ensureActive()
                        reported = written
                        reportedAt = time
                        if (!fits(limit, others, written) || !leavesRoom(0)) return@coroutineScope Copied.NoRoom
                        if (tracks.progress(row.trackId, written) == 0) return@coroutineScope Copied.Unwanted
                        mutableProgress.value = DownloadProgress(row.trackId, track, written, total, waiting)
                    }
                }
                try {
                    // On the disk for real before the file is called finished.
                    out.fd.sync()
                } catch (_: IOException) {
                    return@coroutineScope Copied.NoRoom
                }
            }
            Copied.Whole
        } finally {
            over = true
            watcher.cancel()
        }
    }

    /** Whether everything saved stays within the person's limit when this track takes [size] bytes. */
    private fun fits(limit: Long?, others: Long, size: Long): Boolean = limit == null || others + size <= limit

    /** Whether the device keeps its reserve of free space after [more] bytes are written. */
    private fun leavesRoom(more: Long): Boolean = files.freeBytes() - more >= MIN_FREE_BYTES

    private fun rangeStart(response: Response): Long? = CONTENT_RANGE.matchEntire(response.header("Content-Range").orEmpty().trim())?.groupValues?.get(1)?.toLongOrNull()

    private fun rangeTotal(response: Response): Long? = CONTENT_RANGE.matchEntire(response.header("Content-Range").orEmpty().trim())?.groupValues?.get(2)?.toLongOrNull()

    /** True when no server was reached at all: retrying at once is pointless, and no track is to blame. */
    private fun IOException.saysNoServer(): Boolean =
        this is ConnectException || this is UnknownHostException || this is NoRouteToHostException || isAboutTrust()

    private fun SavedTrack.track(): Track? =
        if (SpokenIds.isEpisode(trackId)) null else runCatching { KimaJson.decodeFromString(Track.serializer(), json) }.getOrNull()

    private fun SavedTrack.episode(): Episode? = runCatching { KimaJson.decodeFromString(Episode.serializer(), json) }.getOrNull()

    companion object {
        /** Kept free on the device whatever the person's own limit says: a full phone stops working well. */
        const val MIN_FREE_BYTES = 200L * 1024 * 1024

        /** After this many failed attempts at one track in one run, the track is given up on and the run ends. */
        const val ATTEMPTS_PER_RUN = 3

        private const val BUFFER_BYTES = 64 * 1024
        private const val REPORT_BYTES = 1024 * 1024
        private const val REPORT_NANOS = 500_000_000L

        /** Seconds without a byte before a download counts as stuck. */
        private const val PATIENCE_SECONDS = 60

        /** Another quality is converted in full before its first byte is sent, which takes a while for a long track. */
        private const val PATIENCE_CONVERTED_SECONDS = 600

        private val CONTENT_RANGE = Regex("""bytes (\d+)-\d+/(\d+|\*)""")
    }
}
