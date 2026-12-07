package io.github.oxygengs.kimahub.core.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.model.FlowChoice
import io.github.oxygengs.kimahub.core.model.Station
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.testConnections
import kotlinx.coroutines.flow.last
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import io.github.oxygengs.kimahub.core.contract.KimaJson
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Search, the home screen, stations, mixes, Flow, similar tracks and lyrics against the server's own examples. */
@RunWith(RobolectricTestRunner::class)
class ListeningTest {
    private val kima = FakeServer()
    private val cache = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LibraryCache::class.java)
        .allowMainThreadQueries().build()
    private var clock = 1_000_000L
    private val api = testConnections().open(kima.address, key = { "the-key" }).api
    private val listening = Listening(cache, { api }) { clock }

    @After
    fun close() {
        cache.close()
        kima.close()
    }

    private fun body(path: String) = KimaJson.parseToJsonElement(kima.requestsTo(path).last().body!!.utf8()).jsonObject

    @Test
    fun `search asks for everything at once and trims what was typed`() = runBlocking {
        kima.fixture("GET", "/api/search", "search")

        val found = (listening.search("  fields ") as Outcome.Ok).value

        assertEquals(listOf("First Light", "Low Tide"), found.albums.map { it.title })
        val request = kima.requestsTo("/api/search").single()
        assertEquals("fields", request.url.queryParameter("q"))
        assertEquals("all", request.url.queryParameter("type"))
    }

    @Test
    fun `the home screen is four requests, and a row that fails stays empty`() = runBlocking {
        kima.fixture("GET", "/api/library/recently-listened", "home.recently-listened")
        kima.fixture("GET", "/api/library/recently-added", "home.recently-added")
        kima.fixture("GET", "/api/mixes/mood/buckets/presets", "mixes.moods")
        kima.on("GET", "/api/mixes") { json(500, """{"error":"Failed to generate mixes"}""") }

        val home = listening.home().last()

        assertNull(home.failure)
        assertEquals(listOf("Aurora Fields"), home.value!!.recentArtists.map { it.name })
        assertEquals(3, home.value!!.newArtists.size)
        assertTrue(home.value!!.mixes.isEmpty())
        assertEquals(listOf("chill"), home.value!!.moods.filter { it.available }.map { it.id })
    }

    @Test
    fun `a home screen that got nothing at all says so and keeps the saved copy`() = runBlocking {
        kima.fixture("GET", "/api/library/recently-listened", "home.recently-listened")
        listening.home().last()
        clock += Listening.HOME_FRESH_MILLIS + 1
        kima.close()

        val states = listening.home().toList()

        assertTrue(states.last().failure is Failure.Unreachable)
        assertEquals(listOf("Aurora Fields"), states.last().value!!.recentArtists.map { it.name })
    }

    @Test
    fun `a station names its kind and what it plays from`() = runBlocking {
        kima.fixture("GET", "/api/library/radio", "radio.tracks")

        val tracks = (listening.station(Station.OfDecade(1990)) as Outcome.Ok).value
        listening.station(Station.Everything)
        listening.station(Station.OfGenre("post-rock"), limit = 40)

        assertTrue(tracks.isNotEmpty())
        val asked = kima.requestsTo("/api/library/radio").map { Triple(it.url.queryParameter("type"), it.url.queryParameter("value"), it.url.queryParameter("limit")) }
        assertEquals(listOf(Triple("decade", "1990", "100"), Triple("all", null, "100"), Triple("genre", "post-rock", "40")), asked)
    }

    @Test
    fun `station choices come from two requests and survive one of them failing`() = runBlocking {
        kima.fixture("GET", "/api/library/genres", "radio.genres")

        val choices = listening.stationChoices().last()

        assertEquals(listOf("ambient"), choices.value!!.genres.map { it.name })
        assertTrue(choices.value!!.decades.isEmpty())
    }

    @Test
    fun `a mix is kept for a while, a mood mix is asked for every time`() = runBlocking {
        kima.fixture("GET", "/api/mixes/era-1990", "mixes.detail")
        kima.fixture("GET", "/api/mixes/mood/buckets/chill", "mixes.mood")

        assertEquals(2, listening.mix("era-1990").last().value!!.tracks.size)
        listening.mix("era-1990").last()
        assertEquals(1, kima.requestsTo("/api/mixes/era-1990").size)

        assertEquals("Calm Mix", (listening.moodMix("chill") as Outcome.Ok).value.mix.name)
        listening.moodMix("chill")
        assertEquals(2, kima.requestsTo("/api/mixes/mood/buckets/chill").size)
    }

    @Test
    fun `Flow sends the seed and what is already queued, and never more than the server takes`() = runBlocking {
        kima.fixture("POST", "/api/vibe/flow", "flow.tracks")

        val batch = (listening.flow(seedTrackId = "contract-track-2") as Outcome.Ok).value
        assertEquals("contract-track-2", batch.tracks.first().id)
        assertEquals("contract-track-2", body("/api/vibe/flow").getValue("seedTrackId").jsonPrimitive.content)
        assertEquals(25, body("/api/vibe/flow").getValue("limit").jsonPrimitive.content.toInt())

        listening.flow(alreadyQueued = (0 until 400).map { "t$it" })
        val next = body("/api/vibe/flow")
        assertFalse("Without a seed the field is left out, not sent as null", "seedTrackId" in next)
        val excluded = next.getValue("excludeTrackIds").jsonArray.map { it.jsonPrimitive.content }
        // The most recent 250: those are the ones that could come again.
        assertEquals(250, excluded.size)
        assertEquals("t399", excluded.last())
    }

    @Test
    fun `more and less for Flow, and taking it back`() = runBlocking {
        kima.fixture("PUT", "/api/vibe/flow/feedback", "flow.feedback")
        kima.fixture("DELETE", "/api/vibe/flow/feedback/contract-track-5", "flow.feedback.remove")

        assertEquals(Outcome.Ok(FlowChoice.Less), listening.flowFeedback("contract-track-5", FlowChoice.Less))
        assertEquals("""{"trackId":"contract-track-5","choice":"less"}""", kima.requestsTo("/api/vibe/flow/feedback").single().body!!.utf8())
        assertEquals(Outcome.Ok(null), listening.flowFeedback("contract-track-5", null))
    }

    @Test
    fun `a track that was not analysed has no similar tracks, which is not an error`() = runBlocking {
        kima.fixture("GET", "/api/vibe/similar/contract-track-1", "similar.tracks")
        kima.fixture("GET", "/api/vibe/similar/contract-track-3", "similar.not-analysed")
        kima.on("GET", "/api/vibe/similar/broken") { json(500, """{"error":"Failed"}""") }

        assertEquals("contract-track-2", (listening.similar("contract-track-1") as Outcome.Ok).value.first().id)
        assertEquals(Outcome.Ok(emptyList<Nothing>()), listening.similar("contract-track-3"))
        assertTrue(listening.similar("broken") is Outcome.Failed)
    }

    @Test
    fun `found lyrics are kept, missing lyrics are asked for again`() = runBlocking {
        kima.fixture("GET", "/api/library/tracks/contract-track-1/lyrics", "lyrics")
        kima.fixture("GET", "/api/library/tracks/contract-track-2/lyrics", "lyrics.none")

        val states = listening.lyrics("contract-track-1").toList()
        assertTrue(states.first().refreshing)
        assertEquals(2, states.last().value!!.lines.size)
        assertEquals(listOf(false), listening.lyrics("contract-track-1").toList().map { it.refreshing })
        assertEquals(1, kima.requestsTo("/api/library/tracks/contract-track-1/lyrics").size)

        assertTrue(listening.lyrics("contract-track-2").last().value!!.isEmpty)
        listening.lyrics("contract-track-2").last()
        assertEquals(2, kima.requestsTo("/api/library/tracks/contract-track-2/lyrics").size)
    }

    @Test
    fun `the language is saved for the account, and no choice is said with a null`() = runBlocking {
        kima.on("PUT", "/api/settings/language") { request -> json(200, request.body!!.utf8()) }

        assertEquals(Outcome.Ok("nl"), listening.setLanguage("nl"))
        assertEquals(Outcome.Ok(null), listening.setLanguage(null))

        assertEquals(listOf("""{"language":"nl"}""", """{"language":null}"""), kima.requestsTo("/api/settings/language").map { it.body!!.utf8() })
        assertEquals(Fixtures.file("settings.language").getValue("request").jsonObject.getValue("body").toString(), """{"language":"nl"}""")
    }
}
