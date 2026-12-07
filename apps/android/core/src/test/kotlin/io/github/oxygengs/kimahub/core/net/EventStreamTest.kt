package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The event stream against a stand-in server that ends, breaks and refuses connections. */
class EventStreamTest {
    private val kima = FakeServer()
    private val connection = testConnections().open(kima.address, key = { "the-key" })
    private val stream = EventStream(connection, retryDelaysMillis = listOf(1, 2))

    @After
    fun close() = kima.close()

    private fun events(body: String): MockResponse =
        MockResponse.Builder().code(200).addHeader("Content-Type", "text/event-stream").body(body).build()

    private fun message(json: String) = "data: $json\n\n"

    @Test
    fun `events arrive as they are sent, heartbeats are skipped`() = runBlocking {
        kima.fixture("POST", "/api/events/ticket", "events.ticket")
        kima.on("GET", "/api/events") {
            events(
                message("""{"type":"connected"}""") +
                    ": heartbeat\n\n" +
                    message("""{"type":"playback-state:updated","updatedAt":"2026-01-01T12:00:00.000Z","changedBy":"Laptop"}""") +
                    message("""{"type":"something-new","detail":{"a":1}}""") +
                    message("not json at all"),
            )
        }

        val seen = withTimeout(10_000) { stream.events().take(3).toList() }

        assertEquals(listOf(ServerEvent.CONNECTED, ServerEvent.PLAYBACK_STATE, "something-new"), seen.map { it.type })
        assertEquals("2026-01-01T12:00:00.000Z", seen[1].text("updatedAt"))
        assertEquals("Laptop", seen[1].text("changedBy"))
        assertNull(seen[1].text("missing"))
        val request = kima.requestsTo("/api/events").first()
        assertTrue("The ticket from the server is handed in", !request.url.queryParameter("ticket").isNullOrEmpty())
    }

    @Test
    fun `a stream that ends or fails is opened again, each time with a new ticket`() = runBlocking {
        val tickets = AtomicInteger()
        kima.on("POST", "/api/events/ticket") {
            val number = tickets.incrementAndGet()
            // The third ticket request finds the server down for a moment.
            if (number == 3) json(503, """{"error":"Starting"}""") else json(200, """{"ticket":"ticket-$number"}""")
        }
        val connections = AtomicInteger()
        kima.on("GET", "/api/events") {
            when (connections.incrementAndGet()) {
                // Refused once: too many streams open.
                2 -> json(429, """{"error":"Too many event streams open"}""")
                else -> events(message("""{"type":"connected"}""") + message("""{"type":"tick","n":${connections.get()}}"""))
            }
        }

        val seen = withTimeout(10_000) { stream.events().take(6).toList() }

        // Every connection announces itself, so whoever listens knows to look at the server again.
        assertEquals(listOf("connected", "tick", "connected", "tick", "connected", "tick"), seen.map { it.type })
        assertEquals(listOf("ticket-1", "ticket-2", "ticket-4", "ticket-5"), kima.requestsTo("/api/events").take(4).map { it.url.queryParameter("ticket") })
    }

    @Test
    fun `a refused key ends the stream instead of asking for ever`() = runBlocking {
        kima.on("POST", "/api/events/ticket") { json(401, """{"error":"Not authenticated"}""") }

        val seen = withTimeout(10_000) { stream.events().toList() }

        assertTrue(seen.isEmpty())
        assertEquals(1, kima.requestsTo("/api/events/ticket").size)
    }

    @Test
    fun `letting go of the stream hangs up at once, also in the middle of a silence`() = runBlocking {
        kima.fixture("POST", "/api/events/ticket", "events.ticket")
        kima.on("GET", "/api/events") {
            // One message, and then a line that stays open and silent for a long time.
            MockResponse.Builder().code(200).addHeader("Content-Type", "text/event-stream")
                .body(message("""{"type":"connected"}""") + ": heartbeat\n\n".repeat(200))
                .throttleBody(40, 2, TimeUnit.SECONDS)
                .build()
        }
        val first = Channel<ServerEvent>(Channel.UNLIMITED)
        val listening = CoroutineScope(Dispatchers.Default).launch { stream.events().collect { first.send(it) } }

        assertEquals(ServerEvent.CONNECTED, withTimeout(10_000) { first.receive() }.type)
        withTimeout(3_000) { listening.cancelAndJoin() }
        assertEquals("No second connection is made after letting go", 1, kima.requestsTo("/api/events").size)
    }
}
