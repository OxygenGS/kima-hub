package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.albumOf
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.audioAnswer
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.sound
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.track
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Downloads against a stand-in server that serves audio, and ranges of it, as the real one does. */
@RunWith(RobolectricTestRunner::class)
class DownloaderTest {
    private val bench = OfflineBench()
    private val offline = bench.offline
    private val downloader = bench.downloader

    @After
    fun close() = bench.close()

    private fun fileOf(id: String): ByteArray? = bench.files.finished(id)?.readBytes()

    @Test
    fun `a saved track is fetched whole and can then be played from its file`() = runBlocking {
        val song = sound(300_000)
        bench.audio("a", song)
        offline.saveTrack(track("a"))
        assertNull(offline.localFile("a"))

        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertArrayEquals(song, fileOf("a"))
        val row = bench.row("a")!!
        assertEquals(SavedState.DONE, row.state)
        assertEquals(300_000L, row.bytesDone)
        assertEquals(300_000L, row.bytesTotal)
        assertEquals(bench.clock, row.doneAt)
        bench.awaitShown("a", SavedState.DONE)
        assertEquals(bench.files.finished("a"), offline.localFile("a"))
        assertEquals(listOf(track("a")), offline.downloadedTracks())
        val request = bench.streamRequests("a").single()
        assertEquals("original", request.url.queryParameter("quality"))
        assertEquals("the-key", request.headers["X-API-Key"])
        assertNull(request.headers["Range"])
        assertNull(downloader.progress.value)
    }

    @Test
    fun `a download that was cut off goes on from where it stopped, and the file is the same as the server's`() = runBlocking {
        val song = sound(400_000)
        bench.audio("a", song) { onResponseBody(SocketEffect.ShutdownConnection) }
        bench.audio("b", sound(1_000))
        offline.saveAlbum(albumOf("al", "a", "b"))

        // Three attempts in one run, each cut off: the run gives up on the track for now.
        assertEquals(QueueResult.Unreachable, downloader.runQueue())
        val kept = bench.files.partBytes("a")
        assertTrue("some of it arrived", kept in 1 until song.size)
        assertEquals(kept, bench.row("a")!!.bytesDone)
        assertEquals("\"v1\"", bench.row("a")!!.etag)
        assertNull(offline.localFile("a"))

        bench.audio("a", song)
        offline.retryFailed()
        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertArrayEquals(song, fileOf("a"))
        assertEquals("bytes=$kept-", bench.streamRequests("a").last().headers["Range"])
        assertEquals(0L, bench.files.partBytes("a"))
        assertEquals(SavedState.DONE, bench.state("b"))
    }

    @Test
    fun `each new attempt asks only for what is still missing`() = runBlocking {
        val song = sound(400_000)
        val attempts = AtomicInteger()
        bench.audio("a", song) { if (attempts.incrementAndGet() == 1) onResponseBody(SocketEffect.ShutdownConnection) }
        offline.saveTrack(track("a"))

        assertEquals(QueueResult.Finished, downloader.runQueue())

        val requests = bench.streamRequests("a")
        assertEquals(2, requests.size)
        assertNull(requests[0].headers["Range"])
        assertTrue(requests[1].headers["Range"]!!.matches(Regex("bytes=[1-9]\\d*-")))
        assertArrayEquals(song, fileOf("a"))
        assertEquals(1, bench.row("a")!!.attempts)
    }

    @Test
    fun `when the file changed on the server in between, the part is thrown away and the track starts again`() = runBlocking {
        val old = sound(400_000, seed = 1)
        val new = sound(350_000, seed = 2)
        bench.audio("a", old, etag = "\"old\"") { onResponseBody(SocketEffect.ShutdownConnection) }
        offline.saveTrack(track("a"))
        assertEquals(QueueResult.Unreachable, downloader.runQueue())
        assertTrue(bench.files.partBytes("a") > 0)
        val before = bench.streamRequests("a").size

        bench.audio("a", new, etag = "\"new\"")
        offline.retryFailed()
        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertArrayEquals(new, fileOf("a"))
        val after = bench.streamRequests("a").drop(before)
        assertEquals("first the rest is asked for, then, as it is another file, all of it", listOf(true, false), after.map { it.headers["Range"] != null })
        assertEquals("\"new\"", bench.row("a")!!.etag)
    }

    @Test
    fun `a server that answers a range request with the whole file is taken at its word`() = runBlocking {
        val song = sound(400_000)
        val attempts = AtomicInteger()
        bench.kima.on("GET", bench.streamPath("a")) { request ->
            val whole = MockResponse.Builder().code(200).addHeader("ETag", "\"v1\"").body(Buffer().write(song))
            if (attempts.incrementAndGet() == 1) whole.onResponseBody(SocketEffect.ShutdownConnection)
            assertEquals(attempts.get() > 1, request.headers["Range"] != null)
            whole.build()
        }
        offline.saveTrack(track("a"))

        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertArrayEquals(song, fileOf("a"))
    }

    @Test
    fun `a file that does not end up as long as the server said is not kept`() = runBlocking {
        val song = sound(400_000)
        val attempts = AtomicInteger()
        bench.kima.on("GET", bench.streamPath("a")) { request ->
            when (attempts.incrementAndGet()) {
                1 -> audioAnswer(request, song, "\"v1\"").onResponseBody(SocketEffect.ShutdownConnection).build()
                // The rest, but a hundred bytes short of the length it names.
                2 -> {
                    val from = request.headers["Range"]!!.removePrefix("bytes=").substringBefore("-").toInt()
                    MockResponse.Builder().code(206).addHeader("ETag", "\"v1\"")
                        .addHeader("Content-Range", "bytes $from-${song.size - 1}/${song.size}")
                        .body(Buffer().write(song, from, song.size - from - 100)).build()
                }
                else -> audioAnswer(request, song, "\"v1\"").build()
            }
        }
        offline.saveTrack(track("a"))

        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertEquals(3, attempts.get())
        assertNull("the third attempt starts from the first byte", bench.streamRequests("a").last().headers["Range"])
        assertArrayEquals(song, fileOf("a"))
        assertEquals(2, bench.row("a")!!.attempts)
    }

    @Test
    fun `stopping the work keeps what was fetched, and the next run goes on from there`() = runBlocking {
        val song = sound(600_000)
        bench.audio("a", song) { throttleBody(32 * 1024, 100, TimeUnit.MILLISECONDS) }
        offline.saveTrack(track("a"))

        val run = async(Dispatchers.IO) { downloader.runQueue() }
        withTimeout(10_000) { while (bench.files.partBytes("a") == 0L) delay(20) }
        assertEquals("a", downloader.progress.first { it != null }!!.trackId)
        run.cancelAndJoin()

        assertTrue(run.isCancelled)
        val kept = bench.files.partBytes("a")
        assertTrue(kept in 1 until song.size)
        val row = bench.row("a")!!
        assertEquals(SavedState.QUEUED, row.state)
        assertEquals(kept, row.bytesDone)
        assertEquals("\"v1\"", row.etag)
        assertEquals("stopping is nobody's failure", 0, row.attempts)
        assertNull(downloader.progress.value)

        bench.audio("a", song)
        assertEquals(QueueResult.Finished, downloader.runQueue())
        assertEquals("bytes=$kept-", bench.streamRequests("a").last().headers["Range"])
        assertArrayEquals(song, fileOf("a"))
    }

    @Test
    fun `a track left as running by a killed process is picked up again`() = runBlocking {
        bench.audio("a", sound(1_000))
        offline.saveTrack(track("a"))
        bench.db.tracks().claim("a")

        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertEquals(SavedState.DONE, bench.state("a"))
    }

    @Test
    fun `the storage limit stops the queue without failing anything, and raising it lets the rest through`() = runBlocking {
        for (id in listOf("a", "b", "c")) bench.audio(id, sound(1_000, seed = id.hashCode()))
        bench.settings.setLimitBytes(2_500)
        offline.saveAlbum(albumOf("al", "a", "b", "c"))

        assertEquals(QueueResult.StorageFull, downloader.runQueue())

        assertEquals(listOf(SavedState.DONE, SavedState.DONE, SavedState.QUEUED), listOf("a", "b", "c").map { bench.state(it) })
        assertNull(bench.row("c")!!.failure)
        assertEquals(0, bench.row("c")!!.attempts)
        assertEquals(2_000L, offline.bytesUsed.first())
        assertEquals(2_000L, bench.files.bytesUsed())

        // Still full: nothing changes, however often it is tried.
        assertEquals(QueueResult.StorageFull, downloader.runQueue())
        assertEquals(SavedState.QUEUED, bench.state("c"))

        bench.settings.setLimitBytes(3_000)
        assertEquals(QueueResult.Finished, downloader.runQueue())
        assertEquals(SavedState.DONE, bench.state("c"))
    }

    @Test
    fun `removing something saved makes room under the limit for what waits`() = runBlocking {
        for (id in listOf("a", "b", "c")) bench.audio(id, sound(1_000, seed = id.hashCode()))
        bench.settings.setLimitBytes(2_000)
        offline.saveTrack(track("a"))
        offline.saveTrack(track("b"))
        offline.saveTrack(track("c"))
        assertEquals(QueueResult.StorageFull, downloader.runQueue())
        assertEquals(0, bench.streamRequests("c").size)

        offline.remove(GroupKind.TRACK.key("a"))

        assertEquals(QueueResult.Finished, downloader.runQueue())
        assertEquals(SavedState.DONE, bench.state("c"))
        assertNull(bench.files.finished("a"))
    }

    @Test
    fun `without a limit only the device's own room counts`() = runBlocking {
        bench.audio("a", sound(5_000))
        bench.settings.setLimitBytes(null)
        offline.saveTrack(track("a"))

        assertEquals(QueueResult.Finished, downloader.runQueue())
    }

    @Test
    fun `a device that is nearly full is left its reserve`() = runBlocking {
        bench.audio("a", sound(1_000))
        offline.saveTrack(track("a"))

        bench.freeBytes = Downloader.MIN_FREE_BYTES + 999
        assertEquals(QueueResult.StorageFull, downloader.runQueue())
        assertEquals(SavedState.QUEUED, bench.state("a"))
        assertNull(bench.files.finished("a"))

        bench.freeBytes = Downloader.MIN_FREE_BYTES
        assertEquals(QueueResult.StorageFull, downloader.runQueue())
        assertEquals("with no room at all the server is not even asked", 1, bench.streamRequests("a").size)

        bench.freeBytes = Downloader.MIN_FREE_BYTES + 1_000
        assertEquals(QueueResult.Finished, downloader.runQueue())
        assertEquals(SavedState.DONE, bench.state("a"))
    }

    @Test
    fun `a track that is gone from the server is marked so, and the queue moves on`() = runBlocking {
        bench.audio("b", sound(1_000))
        offline.saveAlbum(albumOf("al", "a", "b"))

        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertEquals(SavedState.GONE, bench.state("a"))
        assertEquals(SavedState.DONE, bench.state("b"))
        assertEquals(0L, bench.files.partBytes("a"))
        assertEquals(1, bench.streamRequests("a").size)
        val group = offline.groups.first().single()
        assertEquals(listOf(2, 1, 0, 1), listOf(group.tracks, group.done, group.failed, group.gone))
        assertFalse(group.complete)
    }

    @Test
    fun `a refused key stops the queue and blames no track`() = runBlocking {
        bench.kima.on("GET", bench.streamPath("a")) { json(401, """{"error":"Not authenticated"}""") }
        offline.saveTrack(track("a"))

        assertEquals(QueueResult.NotLinked, downloader.runQueue())

        assertEquals(SavedState.QUEUED, bench.state("a"))
        assertEquals(0, bench.row("a")!!.attempts)
    }

    @Test
    fun `a device that is not linked downloads nothing`() = runBlocking {
        offline.saveTrack(track("a"))
        bench.linked = false

        assertEquals(QueueResult.NotLinked, downloader.runQueue())

        assertTrue(bench.kima.requests.isEmpty())
    }

    @Test
    fun `a track the server will not give is given up on, and the queue moves on`() = runBlocking {
        bench.kima.on("GET", bench.streamPath("a")) { json(403, """{"error":"Forbidden"}""") }
        bench.audio("b", sound(1_000))
        offline.saveAlbum(albumOf("al", "a", "b"))

        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertEquals(SavedState.FAILED, bench.state("a"))
        assertEquals(SavedTrack.REFUSED, bench.row("a")!!.failure)
        assertEquals(SavedState.DONE, bench.state("b"))
    }

    @Test
    fun `a server in trouble is tried three times, then the track is set aside until asked for again`() = runBlocking {
        val song = sound(1_000)
        bench.kima.on("GET", bench.streamPath("a")) { json(503, """{"error":"Busy"}""") }
        bench.audio("b", sound(1_000))
        offline.saveAlbum(albumOf("al", "a", "b"))
        val kicksBefore = bench.kicks.get()

        assertEquals(QueueResult.Unreachable, downloader.runQueue())

        assertEquals(3, bench.streamRequests("a").size)
        assertEquals(SavedState.FAILED, bench.state("a"))
        assertEquals(SavedTrack.SERVER, bench.row("a")!!.failure)
        assertEquals(3, bench.row("a")!!.attempts)
        assertEquals("the run ended; the next one starts with the track behind it", SavedState.QUEUED, bench.state("b"))

        assertEquals(QueueResult.Finished, downloader.runQueue())
        assertEquals(SavedState.DONE, bench.state("b"))
        assertEquals(SavedState.FAILED, bench.state("a"))

        bench.audio("a", song)
        offline.retryFailed()
        assertEquals(kicksBefore + 1, bench.kicks.get())
        assertEquals(SavedState.QUEUED, bench.state("a"))
        assertNull(bench.row("a")!!.failure)
        assertEquals(QueueResult.Finished, downloader.runQueue())
        assertArrayEquals(song, fileOf("a"))
    }

    @Test
    fun `with no server in reach nothing is given up on`() = runBlocking {
        offline.saveAlbum(albumOf("al", "a", "b"))
        bench.kima.close()

        assertEquals(QueueResult.Unreachable, downloader.runQueue())
        assertEquals(QueueResult.Unreachable, downloader.runQueue())
        assertEquals(QueueResult.Unreachable, downloader.runQueue())

        assertEquals(listOf(SavedState.QUEUED, SavedState.QUEUED), listOf("a", "b").map { bench.state(it) })
    }

    @Test
    fun `a track that is removed while it is being fetched leaves nothing behind`() = runBlocking {
        val arrived = CountDownLatch(1)
        val release = CountDownLatch(1)
        bench.audio("a", sound(50_000)) {
            arrived.countDown()
            release.await(10, TimeUnit.SECONDS)
        }
        offline.saveTrack(track("a"))

        val run = async(Dispatchers.IO) { downloader.runQueue() }
        withContext(Dispatchers.IO) { assertTrue(arrived.await(10, TimeUnit.SECONDS)) }
        offline.remove(GroupKind.TRACK.key("a"))
        release.countDown()

        assertEquals(QueueResult.Finished, run.await())
        assertNull(bench.row("a"))
        assertTrue(bench.files.ids().isEmpty())
    }

    @Test
    fun `files that nothing saved needs are cleared away at the next run`() = runBlocking {
        bench.files.part("stray").writeBytes(sound(100))
        bench.files.part("other").writeBytes(sound(100))
        bench.files.promote("other")

        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertTrue(bench.files.ids().isEmpty())
    }

    @Test
    fun `new downloads use the quality chosen now, and what is already saved keeps its own`() = runBlocking {
        bench.audio("a", sound(1_000))
        bench.audio("b", sound(800))
        offline.saveTrack(track("a"))
        downloader.runQueue()

        bench.settings.setQuality(Quality.Medium)
        offline.saveTrack(track("b"))
        offline.saveTrack(track("a"))
        downloader.runQueue()

        assertEquals(1, bench.streamRequests("a").size)
        assertEquals("original", bench.row("a")!!.quality)
        assertEquals("medium", bench.streamRequests("b").single().url.queryParameter("quality"))
        assertEquals("medium", bench.row("b")!!.quality)
    }

    @Test
    fun `two runs at once fetch each track once`() = runBlocking {
        for (id in listOf("a", "b", "c")) bench.audio(id, sound(20_000, seed = id.hashCode()))
        offline.saveAlbum(albumOf("al", "a", "b", "c"))

        val first = async(Dispatchers.IO) { downloader.runQueue() }
        val second = async(Dispatchers.IO) { downloader.runQueue() }

        assertEquals(QueueResult.Finished, first.await())
        assertEquals(QueueResult.Finished, second.await())
        assertEquals(listOf(1, 1, 1), listOf("a", "b", "c").map { bench.streamRequests(it).size })
        assertNotNull(bench.files.finished("c"))
    }
}
