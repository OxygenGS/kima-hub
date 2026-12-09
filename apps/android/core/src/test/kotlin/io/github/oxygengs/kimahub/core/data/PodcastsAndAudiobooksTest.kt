package io.github.oxygengs.kimahub.core.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.BookShelf
import io.github.oxygengs.kimahub.core.model.EpisodeOrder
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.model.SpokenPlace
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.OfflineBench
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.flow.last
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Podcasts and audiobooks against the server's own example answers. */
@RunWith(RobolectricTestRunner::class)
class PodcastsAndAudiobooksTest {
    private val bench = OfflineBench()
    private val kima: FakeServer = bench.kima
    private val cache = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LibraryCache::class.java).allowMainThreadQueries().build()
    private val api = bench.connection.api
    private val places = SpokenProgress({ api }, bench.outbox)
    private val unsubscribed = CopyOnWriteArrayList<String>()
    private val podcasts = Podcasts(cache, { api }, places, { bench.clock }) { unsubscribed += it }

    private var account: Account? = Account(userId = "u", username = "listener", apiLevel = 4, capabilities = setOf("podcasts", "audiobooks"))
    private val audiobooks = Audiobooks(cache, { api }, { account }, places) { bench.clock }

    @After
    fun close() {
        cache.close()
        bench.close()
    }

    private fun sent(path: String) = KimaJson.parseToJsonElement(kima.requestsTo(path).last().body!!.utf8()).jsonObject

    @Test
    fun `the followed shows are read once and then come from the device`() = runBlocking {
        kima.fixture("GET", "/api/podcasts", "podcasts.list")

        val first = podcasts.subscriptions().last()
        val again = podcasts.subscriptions().last()

        assertEquals(listOf("The Quiet Hours", "Field Notes"), first.value!!.map { it.title })
        assertEquals(first.value, again.value)
        assertEquals("Fresh enough: not asked twice", 1, kima.requestsTo("/api/podcasts").size)
        assertEquals("the-key", kima.requestsTo("/api/podcasts").single().headers["X-API-Key"])
    }

    @Test
    fun `a show is asked for in the chosen order, and further episodes page by page`() = runBlocking {
        kima.fixture("GET", "/api/podcasts/contract-podcast-1", "podcasts.detail")
        kima.fixture("GET", "/api/podcasts/contract-podcast-1/episodes", "podcasts.episodes")

        val detail = podcasts.podcast("contract-podcast-1", EpisodeOrder.Oldest).last().value!!
        val page = (podcasts.episodes(detail.podcast, offset = 1, order = EpisodeOrder.Oldest, limit = 2) as Outcome.Ok).value

        val asked = kima.requestsTo("/api/podcasts/contract-podcast-1").single().url
        assertEquals("oldest", asked.queryParameter("order"))
        assertEquals("0", asked.queryParameter("offset"))
        assertEquals(3, detail.episodeTotal)
        val more = kima.requestsTo("/api/podcasts/contract-podcast-1/episodes").single().url
        assertEquals(listOf("2", "1", "oldest"), listOf(more.queryParameter("limit"), more.queryParameter("offset"), more.queryParameter("order")))
        assertEquals(listOf("The Last Train", "What the Night Shift Knows"), page.episodes.map { it.title })
        assertEquals(1, page.offset)
    }

    @Test
    fun `a place this device knows to be newer is shown instead of the server's, and an older one is not`() = runBlocking {
        kima.fixture("GET", "/api/podcasts/contract-podcast-1", "podcasts.detail")
        val serverAt = Instant.parse("2026-01-01T12:00:00.000Z").toEpochMilli()

        places.note(SpokenPlace(SpokenKind.Episode, "contract-episode-1", "contract-podcast-1", seconds = 1200.0, durationSeconds = 1800.0, atMillis = serverAt + 60_000))
        places.note(SpokenPlace(SpokenKind.Episode, "contract-episode-2", "contract-podcast-1", seconds = 30.0, durationSeconds = 2460.0, atMillis = serverAt + 60_000))
        val newer = podcasts.podcast("contract-podcast-1").last().value!!.episodes

        assertEquals(1200.0, newer[0].progress!!.seconds, 0.0)
        assertEquals("An episode the server has no place for gets this device's", 30.0, newer[1].progress!!.seconds, 0.0)

        places.note(SpokenPlace(SpokenKind.Episode, "contract-episode-1", "contract-podcast-1", seconds = 5.0, durationSeconds = 1800.0, atMillis = serverAt - 60_000))
        val older = podcasts.podcast("contract-podcast-1").last().value!!.episodes
        assertEquals("The server's place is the newer one", 600.0, older[0].progress!!.seconds, 0.0)
    }

    @Test
    fun `following by feed sends the feed, and the list of shows is read again afterwards`() = runBlocking {
        kima.fixture("GET", "/api/podcasts", "podcasts.list")
        kima.fixture("POST", "/api/podcasts/subscribe", "podcasts.subscribe")
        podcasts.subscriptions().last()

        val id = (podcasts.subscribe("  https://feeds.example.org/night-shift.xml ") as Outcome.Ok).value
        podcasts.subscriptions().last()

        assertEquals("contract-podcast-new", id)
        assertEquals("https://feeds.example.org/night-shift.xml", sent("/api/podcasts/subscribe").getValue("feedUrl").jsonPrimitive.content)
        assertFalse("Only what is known is sent", "itunesId" in sent("/api/podcasts/subscribe"))
        assertEquals(2, kima.requestsTo("/api/podcasts").size)
    }

    @Test
    fun `a suggestion without a feed is followed by its catalogue number, and one with neither is not sent`() = runBlocking {
        kima.fixture("GET", "/api/podcasts/discover/top", "podcasts.top")
        kima.fixture("GET", "/api/podcasts/preview/1000000001", "podcasts.preview")
        kima.fixture("POST", "/api/podcasts/subscribe", "podcasts.subscribe")

        val top = (podcasts.top(limit = 500) as Outcome.Ok).value
        assertEquals("The server takes fifty at most", "50", kima.requestsTo("/api/podcasts/discover/top").single().url.queryParameter("limit"))
        val preview = (podcasts.preview(top[0].id) as Outcome.Ok).value
        assertEquals("The Quiet Hours", preview.title)

        assertTrue(podcasts.subscribe(top[0].copy(feedUrl = null)) is Outcome.Ok)
        assertEquals("1000000001", sent("/api/podcasts/subscribe").getValue("itunesId").jsonPrimitive.content)

        val nothingToGoBy = podcasts.subscribe(top[1])
        assertEquals(400, ((nothingToGoBy as Outcome.Failed).failure as Failure.Http).status)
        assertEquals(1, kima.requestsTo("/api/podcasts/subscribe").size)
    }

    @Test
    fun `a feed the server cannot read is a failure with the server's status`() = runBlocking {
        kima.on("POST", "/api/podcasts/subscribe") { json(422, """{"error":"Could not read the feed"}""") }

        val answer = podcasts.subscribe("https://feeds.example.org/broken.xml")

        val failure = (answer as Outcome.Failed).failure as Failure.Http
        assertEquals(422, failure.status)
        assertEquals("Could not read the feed", failure.message)
    }

    @Test
    fun `unfollowing tells who keeps the downloads, also when the show was already gone`() = runBlocking {
        kima.fixture("DELETE", "/api/podcasts/contract-podcast-1/unsubscribe", "podcasts.unsubscribe")
        kima.on("DELETE", "/api/podcasts/gone/unsubscribe") { json(404, """{"error":"Subscription not found"}""") }
        kima.on("DELETE", "/api/podcasts/broken/unsubscribe") { json(500, """{"error":"Failed"}""") }

        assertTrue(podcasts.unsubscribe("contract-podcast-1") is Outcome.Ok)
        assertTrue(podcasts.unsubscribe("gone") is Outcome.Ok)
        assertTrue(podcasts.unsubscribe("broken") is Outcome.Failed)

        assertEquals(listOf("contract-podcast-1", "gone"), unsubscribed)
    }

    @Test
    fun `refreshing a show says how many episodes were new`() = runBlocking {
        kima.fixture("GET", "/api/podcasts/contract-podcast-1/refresh", "podcasts.refresh")

        assertEquals(1, (podcasts.refresh("contract-podcast-1") as Outcome.Ok).value)
    }

    @Test
    fun `clearing an episode's place also forgets what this device remembered of it`() = runBlocking {
        kima.fixture("GET", "/api/podcasts/contract-podcast-1", "podcasts.detail")
        kima.fixture("DELETE", "/api/podcasts/contract-podcast-1/episodes/contract-episode-2/progress", "podcasts.progress.clear")
        places.note(SpokenPlace(SpokenKind.Episode, "contract-episode-2", "contract-podcast-1", seconds = 30.0, durationSeconds = 2460.0, atMillis = bench.clock))
        bench.outbox.placeLater(SpokenPlace(SpokenKind.Episode, "contract-episode-2", "contract-podcast-1", seconds = 20.0, durationSeconds = 2460.0, atMillis = bench.clock))

        assertTrue(podcasts.clearProgress("contract-podcast-1", "contract-episode-2") is Outcome.Ok)

        assertNull(podcasts.podcast("contract-podcast-1").last().value!!.episodes[1].progress)
        assertTrue(bench.outbox.places().isEmpty())
    }

    @Test
    fun `the books are grouped by series, and what goes on comes from the list`() = runBlocking {
        kima.fixture("GET", "/api/audiobooks", "audiobooks.list")

        val shelf = audiobooks.shelf().last().value!!

        assertTrue(shelf.enabled)
        val series = shelf.shelves.single() as BookShelf.Series
        assertEquals(listOf("The Long Winter", "A Short Summer"), series.books.map { it.title })
        assertEquals(listOf("The Long Winter"), shelf.continueListening.map { it.title })
        assertTrue("The route for what goes on is never used", kima.requests.none { "continue-listening" in it.url.encodedPath })
    }

    @Test
    fun `a server that answers the list with an object has no books, and nothing breaks`() = runBlocking {
        kima.fixture("GET", "/api/audiobooks", "audiobooks.off")

        val shelf = audiobooks.shelf().last()

        assertNull(shelf.failure)
        assertFalse(shelf.value!!.enabled)
        assertTrue(shelf.value!!.shelves.isEmpty())
    }

    @Test
    fun `without the capability, or below level 4, the server is not asked for books at all`() = runBlocking {
        account = account!!.copy(capabilities = setOf("podcasts"))
        assertFalse(audiobooks.shelf().last().value!!.enabled)
        assertEquals(404, (audiobooks.book("contract-book-1").last().failure as Failure.Http).status)
        assertEquals(emptyList<Any>(), (audiobooks.series("Northern Tales") as Outcome.Ok).value)

        account = account!!.copy(capabilities = setOf("audiobooks"), apiLevel = 3)
        assertFalse(audiobooks.shelf().last().value!!.enabled)

        assertTrue(kima.requests.isEmpty())
    }

    @Test
    fun `a book is read with its files and chapters, and laid over with a newer place of this device`() = runBlocking {
        kima.fixture("GET", "/api/audiobooks/contract-book-1", "audiobooks.detail")
        kima.fixture("GET", "/api/audiobooks/series/Northern%20Tales", "audiobooks.series")

        val detail = audiobooks.book("contract-book-1").last().value!!
        assertEquals(2, detail.files.size)
        assertEquals(3, detail.chapters.size)
        assertEquals(1830.0, detail.book.progress!!.resumeSeconds, 0.0)

        places.note(SpokenPlace(SpokenKind.Book, "contract-book-1", seconds = 4000.0, durationSeconds = 7200.5, atMillis = Instant.parse("2026-02-01T00:00:00Z").toEpochMilli()))
        assertEquals(4000.0, audiobooks.book("contract-book-1").last().value!!.book.progress!!.seconds, 0.0)
        val series = (audiobooks.series("Northern Tales") as Outcome.Ok).value
        assertEquals(listOf(4000.0, null), series.map { it.progress?.seconds })
    }

    @Test
    fun `clearing a book's place that the server did not clear is a failure`() = runBlocking {
        kima.fixture("DELETE", "/api/audiobooks/contract-book-1/progress", "audiobooks.progress.clear")
        kima.on("DELETE", "/api/audiobooks/contract-book-2/progress") { json(200, """{"success":false,"message":"Audiobookshelf is not enabled"}""") }

        assertTrue(audiobooks.clearProgress("contract-book-1") is Outcome.Ok)
        val refused = audiobooks.clearProgress("contract-book-2")
        assertEquals("Audiobookshelf is not enabled", ((refused as Outcome.Failed).failure as Failure.Http).message)
    }
}
