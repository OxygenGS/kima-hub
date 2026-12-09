package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.model.SpokenPlace
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Outcome
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Where listening stopped in an episode or a book: told to the server, or kept until it can be. */
@RunWith(RobolectricTestRunner::class)
class SpokenProgressTest {
    private val bench = OfflineBench()
    private val kima = bench.kima
    private val outbox = bench.outbox
    private var offline = false
    private val places = SpokenProgress({ if (bench.linked) bench.connection.api else null }, outbox) { offline }

    /** The places the stand-in server was told, in the order they arrived. */
    private val told = CopyOnWriteArrayList<Double>()

    private val episodePath = "/api/podcasts/p1/episodes/e1/progress"
    private val bookPath = "/api/audiobooks/b1/progress"

    @After
    fun close() = bench.close()

    private fun episode(seconds: Double, at: Long = bench.clock, finished: Boolean = false) =
        SpokenPlace(SpokenKind.Episode, "e1", "p1", seconds = seconds, durationSeconds = 1800.0, finished = finished, atMillis = at)

    private fun book(seconds: Double, length: Double = 7200.5, finished: Boolean = false) =
        SpokenPlace(SpokenKind.Book, "b1", seconds = seconds, durationSeconds = length, finished = finished, atMillis = bench.clock)

    private fun serve(path: String = episodePath) = kima.on("POST", path) { request ->
        told += KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject.getValue("currentTime").jsonPrimitive.content.toDouble()
        json(200, Fixtures.body("podcasts.progress.save"))
    }

    private fun unreachable(path: String = episodePath) = kima.on("POST", path) { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }

    private fun body(path: String) = KimaJson.parseToJsonElement(kima.requestsTo(path).last().body!!.utf8()).jsonObject

    @Test
    fun `a place is told to the server with the key, and nothing is left waiting`() = runBlocking {
        serve()

        places.note(episode(900.0))
        places.send()

        val request = kima.requestsTo(episodePath).single()
        assertEquals("the-key", request.headers["X-API-Key"])
        assertEquals(mapOf("currentTime" to "900.0", "duration" to "1800.0", "isFinished" to "false"), body(episodePath).mapValues { it.value.jsonPrimitive.content })
        assertTrue(outbox.places().isEmpty())
        assertEquals(900.0, places.latest.value.getValue(SpokenPlace.key(SpokenKind.Episode, "e1")).seconds, 0.0)
    }

    @Test
    fun `a book's place goes to the book, counted over the whole of it, and a length that is not known is left out`() = runBlocking {
        serve(bookPath)

        places.note(book(3660.0))
        places.send()
        assertEquals(mapOf("currentTime" to "3660.0", "duration" to "7200.5", "isFinished" to "false"), body(bookPath).mapValues { it.value.jsonPrimitive.content })

        places.note(book(7300.0, length = 0.0, finished = true))
        places.send()
        assertEquals(setOf("currentTime", "isFinished"), body(bookPath).keys)
        assertEquals("true", body(bookPath).getValue("isFinished").jsonPrimitive.content)
    }

    @Test
    fun `of several places noted before sending, only the newest is sent`() = runBlocking {
        serve()

        places.note(episode(10.0))
        places.note(episode(20.0))
        places.note(episode(30.0))
        places.send()

        assertEquals(listOf(30.0), told)
    }

    @Test
    fun `a server that cannot be reached leaves one place waiting, the newest, and it is sent once when the server is back`() = runBlocking {
        unreachable()

        for (seconds in listOf(100.0, 115.0, 130.0)) {
            places.note(episode(seconds))
            places.send()
        }

        assertEquals("One entry, whatever was tried", 1, bench.db.outbox().all().size)
        assertEquals(130.0, outbox.places().values.single().seconds, 0.0)
        assertEquals("p1", outbox.places().values.single().podcastId)

        serve()
        assertTrue(outbox.flush() is Outcome.Ok)

        assertEquals(listOf(130.0), told)
        assertTrue(outbox.places().isEmpty())
        assertTrue(outbox.flush() is Outcome.Ok)
        assertEquals("Not sent a second time", listOf(130.0), told)
    }

    @Test
    fun `without a connection nothing is tried and the place waits`() = runBlocking {
        serve()
        offline = true

        places.note(episode(42.0))
        places.send()

        assertTrue(kima.requests.isEmpty())
        assertEquals(42.0, outbox.places().values.single().seconds, 0.0)
        assertEquals("What waits is known to the lists the screens show", 42.0, places.known().values.single().seconds, 0.0)
    }

    @Test
    fun `a place that reaches the server makes an older one that still waited pointless`() = runBlocking {
        unreachable()
        places.note(episode(100.0))
        places.send()
        assertEquals(1, outbox.places().size)

        serve()
        places.note(episode(200.0))
        places.send()

        assertTrue("The older place must never follow the newer one", outbox.places().isEmpty())
        outbox.flush()
        assertEquals(listOf(200.0), told)
    }

    @Test
    fun `a server in trouble keeps the place for later, and an answer that will not change drops it`() = runBlocking {
        kima.on("POST", episodePath) { json(503, """{"error":"Busy"}""") }
        places.note(episode(50.0))
        places.send()
        assertEquals(1, outbox.places().size)

        // The show is no longer followed: asking again would get the same answer.
        kima.on("POST", episodePath) { json(404, """{"error":"Episode not found"}""") }
        places.note(episode(60.0))
        places.send()
        assertTrue(outbox.places().isEmpty())

        // And the same for a place that had waited in the outbox.
        outbox.placeLater(episode(70.0))
        assertTrue(outbox.flush() is Outcome.Ok)
        assertTrue(outbox.places().isEmpty())
    }

    @Test
    fun `a refused key and an unlinked device keep nothing`() = runBlocking {
        kima.on("POST", episodePath) { json(401, """{"error":"Not authenticated"}""") }
        places.note(episode(50.0))
        places.send()
        assertTrue(outbox.places().isEmpty())

        bench.linked = false
        places.note(episode(60.0))
        places.send()
        assertTrue(outbox.places().isEmpty())
        assertEquals(1, kima.requests.size)
    }

    @Test
    fun `places wait in line with likes and plays, and one that cannot be sent holds the line`() = runBlocking {
        unreachable()
        unreachable(bookPath)
        outbox.placeLater(episode(10.0))
        outbox.placeLater(book(20.0))
        outbox.placeLater(episode(30.0))

        assertTrue(outbox.flush() is Outcome.Failed)
        assertEquals("The book first: the episode's newer place took the place of its older one at the end of the line", listOf(OutboxKind.BOOK_PLACE, OutboxKind.EPISODE_PLACE), bench.db.outbox().all().map { it.kind })

        serve()
        serve(bookPath)
        assertTrue(outbox.flush() is Outcome.Ok)
        assertEquals(listOf(20.0, 30.0), told)
    }

    @Test
    fun `sending from two sides at once sends each place once`() = runBlocking {
        serve()
        places.note(episode(77.0))

        listOf(async(Dispatchers.Default) { places.send() }, async(Dispatchers.Default) { places.send() }).awaitAll()

        assertEquals(listOf(77.0), told)
    }

    @Test
    fun `what this device knows is newer than the server only when it is`() = runBlocking {
        val mine = episode(500.0, at = java.time.Instant.parse("2026-01-01T12:10:00Z").toEpochMilli())
        val earlier = io.github.oxygengs.kimahub.core.model.ListenProgress(seconds = 600.0, lastPlayedAt = "2026-01-01T12:00:00.000Z")
        val later = earlier.copy(lastPlayedAt = "2026-01-01T12:20:00.000Z")

        assertEquals(500.0, places.newest(earlier, mine)!!.seconds, 0.0)
        assertEquals(600.0, places.newest(later, mine)!!.seconds, 0.0)
        assertEquals(500.0, places.newest(null, mine)!!.seconds, 0.0)
        assertEquals(earlier, places.newest(earlier, null))
        assertTrue("Heard to the end on this device", places.newest(earlier, mine.copy(finished = true))!!.finished)
        assertFalse(places.newest(earlier, mine)!!.finished)

        places.note(mine)
        places.clear()
        assertTrue(places.latest.value.isEmpty())
    }
}
