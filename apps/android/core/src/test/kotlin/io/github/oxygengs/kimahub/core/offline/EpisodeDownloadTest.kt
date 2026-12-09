package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.ListenProgress
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.audioAnswer
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.sound
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.track
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Podcast episodes kept on the device, through the same store, queue and rules as music. */
@RunWith(RobolectricTestRunner::class)
class EpisodeDownloadTest {
    private val bench = OfflineBench()
    private val offline = bench.offline
    private val downloader = bench.downloader

    @After
    fun close() = bench.close()

    private fun episode(id: String, podcast: String = "p1") = Episode(
        id = id, podcastId = podcast, title = "Episode $id", podcastTitle = "Show $podcast", durationSeconds = 1800, cover = "/podcasts/$podcast/cover",
        progress = ListenProgress(seconds = 600.0),
    )

    private fun path(id: String, podcast: String = "p1") = "/api/podcasts/$podcast/episodes/$id/stream"

    private fun serve(id: String, bytes: ByteArray, podcast: String = "p1", etag: String = "\"v1\"", shape: MockResponse.Builder.(RecordedRequest) -> Unit = {}) =
        bench.kima.on("GET", path(id, podcast)) { request -> audioAnswer(request, bytes, etag).apply { shape(request) }.build() }

    private fun name(id: String) = SpokenIds.episode(id)

    @Test
    fun `an episode is fetched from its own route as the server has it, and can then be played from its file`() = runBlocking {
        val audio = sound(200_000)
        serve("e1", audio)

        assertEquals(SaveResult.Saved, offline.saveEpisode(episode("e1")))
        assertEquals(QueueResult.Finished, downloader.runQueue())

        val request = bench.kima.requestsTo(path("e1")).single()
        assertEquals("the-key", request.headers["X-API-Key"])
        assertNull("The quality chosen for music is not an episode's", request.url.query)
        assertArrayEquals(audio, bench.files.finished(name("e1"))!!.readBytes())
        bench.awaitShown(name("e1"), SavedState.DONE)
        assertEquals(bench.files.finished(name("e1")), offline.localFile(name("e1")))
        assertEquals(200_000L, offline.bytesUsed.first())
        assertEquals(200_000L, bench.files.bytesUsed())
    }

    @Test
    fun `a kept episode is listed as an episode, among the downloads and not among the tracks`() = runBlocking {
        serve("e1", sound(1_000))
        bench.audio("t1", sound(1_000, seed = 2))
        offline.saveEpisode(episode("e1"))
        offline.saveTrack(track("t1"))
        downloader.runQueue()

        assertEquals("Without the place in it, which changes", listOf(episode("e1").copy(progress = null)), offline.downloadedEpisodes())
        assertEquals(listOf(track("t1")), offline.downloadedTracks())
        assertEquals(episode("e1").copy(progress = null), offline.savedEpisode("e1"))
        val group = bench.db.groups().get(GroupKind.EPISODE.key("e1"))!!
        assertEquals(listOf(GroupKind.EPISODE, "e1", "Episode e1", "Show p1", "/podcasts/p1/cover"), listOf(group.kind, group.refId, group.title, group.subtitle, group.coverArt))
        assertEquals(episode("e1").copy(progress = null), offline.episodeOf(group.key))
        assertTrue(offline.tracksOf(group.key).isEmpty())
        assertEquals(setOf(name("e1"), "t1"), bench.files.ids())
    }

    @Test
    fun `an episode cut off half way goes on from there when the server names the version of its file`() = runBlocking {
        val audio = sound(400_000)
        serve("e1", audio) { onResponseBody(SocketEffect.ShutdownConnection) }
        offline.saveEpisode(episode("e1"))

        assertEquals(QueueResult.Unreachable, downloader.runQueue())
        val kept = bench.files.partBytes(name("e1"))
        assertTrue(kept in 1 until audio.size)
        assertEquals("\"v1\"", bench.row(name("e1"))!!.etag)

        serve("e1", audio)
        offline.retryFailed()
        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertEquals("bytes=$kept-", bench.kima.requestsTo(path("e1")).last().headers["Range"])
        assertArrayEquals(audio, bench.files.finished(name("e1"))!!.readBytes())
    }

    @Test
    fun `an episode the server gives no version for starts again from the beginning`() = runBlocking {
        // Passed through from the publisher: no ETag, so a part cannot be known to belong to the same file.
        val audio = sound(400_000)
        val attempts = AtomicInteger()
        bench.kima.on("GET", path("e1")) { request ->
            val answer = MockResponse.Builder().code(200).addHeader("Content-Type", "audio/mpeg").body(Buffer().write(audio))
            if (attempts.incrementAndGet() <= 3) answer.onResponseBody(SocketEffect.ShutdownConnection)
            assertNull("Nothing to go on from", request.headers["Range"])
            answer.build()
        }
        offline.saveEpisode(episode("e1"))

        assertEquals(QueueResult.Unreachable, downloader.runQueue())
        assertNull(bench.row(name("e1"))!!.etag)

        offline.retryFailed()
        assertEquals(QueueResult.Finished, downloader.runQueue())

        assertTrue(bench.kima.requestsTo(path("e1")).all { it.headers["Range"] == null })
        assertArrayEquals(audio, bench.files.finished(name("e1"))!!.readBytes())
    }

    @Test
    fun `unfollowing a show removes its episodes from the device, and leaves everything else`() = runBlocking {
        serve("e1", sound(1_000))
        serve("e2", sound(1_000, seed = 2))
        serve("other", sound(1_000, seed = 3), podcast = "p2")
        bench.audio("t1", sound(1_000, seed = 4))
        offline.saveEpisode(episode("e1"))
        offline.saveEpisode(episode("e2"))
        offline.saveEpisode(episode("other", podcast = "p2"))
        offline.saveTrack(track("t1"))
        downloader.runQueue()

        offline.removeEpisodesOf("p1")

        assertNull(bench.files.finished(name("e1")))
        assertNull(bench.files.finished(name("e2")))
        assertNull(bench.row(name("e1")))
        assertEquals(listOf("other"), offline.downloadedEpisodes().map { it.id })
        assertNotNull(bench.files.finished(name("other")))
        assertNotNull(bench.files.finished("t1"))
        bench.awaitShown(name("e1"), null)
        assertNull(offline.localFile(name("e1")))
    }

    @Test
    fun `removing one episode takes its file with it`() = runBlocking {
        serve("e1", sound(1_000))
        offline.saveEpisode(episode("e1"))
        downloader.runQueue()

        offline.removeEpisode("e1")

        assertNull(bench.files.finished(name("e1")))
        assertTrue(offline.downloadedEpisodes().isEmpty())
        assertEquals(0L, bench.files.bytesUsed())
    }

    @Test
    fun `an account that may not keep music keeps no episodes either, and loses the ones it had`() = runBlocking {
        serve("e1", sound(1_000))
        offline.saveEpisode(episode("e1"))
        downloader.runQueue()
        assertNotNull(bench.files.finished(name("e1")))

        bench.account = Account(userId = "u", username = "listener", canKeepOffline = false)
        offline.enforcePermission()

        assertNull(bench.files.finished(name("e1")))
        assertTrue(offline.downloadedEpisodes().isEmpty())
        assertEquals(SaveResult.NotAllowed, offline.saveEpisode(episode("e2")))
        assertNull(bench.row(name("e2")))
    }

    @Test
    fun `unlinking the device removes the episodes with everything else`() = runBlocking {
        serve("e1", sound(1_000))
        offline.saveEpisode(episode("e1"))
        downloader.runQueue()

        offline.clear()

        assertNull(bench.files.finished(name("e1")))
        assertNull(bench.row(name("e1")))
    }

    @Test
    fun `episodes count towards the storage limit like music does`() = runBlocking {
        serve("e1", sound(1_500))
        serve("e2", sound(1_500, seed = 2))
        bench.settings.setLimitBytes(2_000)
        offline.saveEpisode(episode("e1"))
        offline.saveEpisode(episode("e2"))

        assertEquals(QueueResult.StorageFull, downloader.runQueue())
        assertEquals(listOf(SavedState.DONE, SavedState.QUEUED), listOf("e1", "e2").map { bench.state(name(it)) })

        bench.settings.setLimitBytes(null)
        assertEquals(QueueResult.Finished, downloader.runQueue())
        assertEquals(SavedState.DONE, bench.state(name("e2")))
    }

    @Test
    fun `an episode the server no longer gives is marked gone, and leaves the downloads at the next comparison`() = runBlocking {
        bench.kima.on("GET", path("e1")) { json(404, """{"error":"Episode not found"}""") }
        offline.saveEpisode(episode("e1"))

        assertEquals(QueueResult.Finished, downloader.runQueue())
        assertEquals(SavedState.GONE, bench.state(name("e1")))

        assertTrue(bench.sync.run() is Outcome.Ok)
        assertNull(bench.db.groups().get(GroupKind.EPISODE.key("e1")))
        assertNull(bench.row(name("e1")))
    }

    @Test
    fun `an episode whose id could not be a file name is not kept`() = runBlocking {
        assertEquals(SaveResult.NothingToSave, offline.saveEpisode(episode("../../etc")))
        assertEquals(SaveResult.NothingToSave, offline.saveEpisode(episode("e1").copy(podcastId = "")))
        assertTrue(bench.db.groups().all().isEmpty())
    }
}
