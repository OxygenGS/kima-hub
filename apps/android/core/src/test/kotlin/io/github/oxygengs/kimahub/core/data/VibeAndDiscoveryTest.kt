package io.github.oxygengs.kimahub.core.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.testConnections
import kotlinx.coroutines.flow.last
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Vibe search and journeys, Discover Weekly and Release Radar against the server's own examples. */
@RunWith(RobolectricTestRunner::class)
class VibeAndDiscoveryTest {
    private val kima = FakeServer()
    private val cache = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LibraryCache::class.java).allowMainThreadQueries().build()
    private val api = testConnections().open(kima.address, key = { "the-key" }).api
    private val vibe = Vibe { api }
    private var account: Account? = Account(userId = "u", username = "listener", apiLevel = 4, capabilities = setOf("discover", "releaseRadar"), canRequestAlbums = true)
    private val discovery = Discovery(cache, { api }, { account }) { 1_000_000L }

    @After
    fun close() {
        cache.close()
        kima.close()
    }

    private fun sent(path: String) = KimaJson.parseToJsonElement(kima.requestsTo(path).last().body!!.utf8()).jsonObject

    @Test
    fun `words find tracks by their sound, and too few words are not sent`() = runBlocking {
        kima.fixture("POST", "/api/vibe/search", "vibe.search")

        val found = (vibe.search("  slow piano at night ", limit = 500) as Outcome.Ok).value

        assertEquals("Hour 3", found.first().title)
        assertEquals("slow piano at night", sent("/api/vibe/search").getValue("query").jsonPrimitive.content)
        assertEquals("100", sent("/api/vibe/search").getValue("limit").jsonPrimitive.content)
        assertEquals(emptyList<Any>(), (vibe.search(" a ") as Outcome.Ok).value)
        assertEquals(1, kima.requestsTo("/api/vibe/search").size)
    }

    @Test
    fun `an analyser that does not answer and a journey that cannot be made are told apart`() = runBlocking {
        kima.fixture("POST", "/api/vibe/search", "vibe.search.unavailable")
        kima.fixture("POST", "/api/vibe/path", "vibe.path.not-analysed")

        val search = (vibe.search("slow piano") as Outcome.Failed).failure
        val path = (vibe.path("a", "b") as Outcome.Failed).failure

        assertEquals(VibeProblem.AnalyserUnavailable, Vibe.explain(search))
        assertEquals(VibeProblem.NoJourney("One or both tracks have not been through the similarity step yet"), Vibe.explain(path))
        assertTrue(Vibe.explain(Failure.Http(500)) is VibeProblem.Other)
    }

    @Test
    fun `a journey is the list to play, and only what was chosen is sent`() = runBlocking {
        kima.fixture("POST", "/api/vibe/path", "vibe.path")

        val journey = (vibe.path("ccontractsound0000000001", "ccontractsound0000000008") as Outcome.Ok).value
        assertEquals("Hour 1" to "Hour 8", journey.first().title to journey.last().title)
        assertEquals(setOf("startTrackId", "endTrackId"), sent("/api/vibe/path").keys)

        vibe.path("ccontractsound0000000001", "ccontractsound0000000008", length = 12, discovery = true)
        assertEquals("12", sent("/api/vibe/path").getValue("length").jsonPrimitive.content)
        assertEquals("discovery", sent("/api/vibe/path").getValue("mode").jsonPrimitive.content)
    }

    @Test
    fun `discover weekly is read, and comes from the device the second time`() = runBlocking {
        kima.fixture("GET", "/api/discover/current", "discover.current")

        val week = discovery.week().last().value!!
        discovery.week().last()

        assertEquals(listOf("Fields"), week.tracks.map { it.title })
        assertTrue(week.tracks.single().playable)
        assertEquals(1, week.pending.size)
        assertEquals(1, week.unavailable.size)
        assertEquals(1, kima.requestsTo("/api/discover/current").size)
    }

    @Test
    fun `an album of the radar is asked for by its name and the server's id for it`() = runBlocking {
        kima.fixture("GET", "/api/releases/radar", "releases.radar")
        kima.fixture("POST", "/api/releases/download/44444444-4444-4444-8444-444444444442", "releases.download")

        val radar = discovery.radar().last().value!!
        val wanted = radar.recent.first { it.canRequest }

        assertTrue(discovery.request(wanted) is Outcome.Ok)
        val body = sent("/api/releases/download/44444444-4444-4444-8444-444444444442")
        assertEquals("Aurora Fields", body.getValue("artistName").jsonPrimitive.content)
        assertEquals("Tidewater", body.getValue("albumTitle").jsonPrimitive.content)
    }

    @Test
    fun `an account that may not request albums is refused without asking, and the server's refusal reads the same`() = runBlocking {
        kima.fixture("GET", "/api/releases/radar", "releases.radar")
        kima.fixture("POST", "/api/releases/download/44444444-4444-4444-8444-444444444442", "releases.download.refused")
        val wanted = discovery.radar().last().value!!.recent.first { it.canRequest }

        // The permission changed on the server since the account was read: the server says no.
        val byServer = (discovery.request(wanted) as Outcome.Failed).failure
        assertTrue(Discovery.isRefusal(byServer))
        assertEquals(403, (byServer as Failure.Http).status)

        account = account!!.copy(canRequestAlbums = false)
        val here = (discovery.request(wanted) as Outcome.Failed).failure
        assertTrue(Discovery.isRefusal(here))
        assertEquals("Not asked a second time", 1, kima.requests.count { it.method == "POST" })
        assertFalse(Discovery.isRefusal(Failure.Http(500)))

        account = account!!.copy(canRequestAlbums = true, apiLevel = 3)
        assertTrue("Below level 4 there is no radar to ask from", Discovery.isRefusal((discovery.request(wanted) as Outcome.Failed).failure))
    }
}
