package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ConnectionTest {
    private val kima = FakeServer()
    private val elsewhere = FakeServer()

    @After
    fun close() {
        kima.close()
        elsewhere.close()
    }

    @Test
    fun `every request names the app and its contract level`() = runBlocking {
        kima.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        testConnections().open(kima.address, key = { "the-key" }).api.bootstrap()
        val request = kima.requests.single()
        assertEquals("KimaHub-Android/0.1.0-test", request.headers["User-Agent"])
        assertEquals("android; 0.1.0-test; ${AppContract.API_LEVEL}", request.headers["X-Kima-Client"])
        assertEquals("the-key", request.headers["X-API-Key"])
        assertNull("The app's own timeout hint must not leave the phone", request.headers[KimaApi.READ_TIMEOUT_HEADER])
    }

    @Test
    fun `without a key nothing is sent as one`() = runBlocking {
        kima.fixture("GET", "/api/client/bootstrap", "error.not-signed-in")
        val result = attempt { testConnections().open(kima.address).api.bootstrap() }
        assertEquals(Failure.Http(401, "Not authenticated"), (result as Outcome.Failed).failure)
        assertNull(kima.requests.single().headers["X-API-Key"])
    }

    @Test
    fun `the key never follows a redirect to another address`() {
        kima.on("GET", "/api/library/cover-art") {
            MockResponse.Builder().code(302).addHeader("Location", elsewhere.server.url("/stolen").toString()).build()
        }
        elsewhere.on("GET", "/stolen") { MockResponse.Builder().code(200).body("ok").build() }
        val connection = testConnections().open(kima.address, key = { "the-key" })
        connection.http.newCall(Request.Builder().url(connection.coverUrl("native:albums/a.png", 300)).build()).execute().use { response ->
            assertEquals(200, response.code)
        }
        assertEquals("the-key", kima.requests.single().headers["X-API-Key"])
        assertNull("The key went to a server it was not issued for", elsewhere.requests.single().headers["X-API-Key"])
    }

    @Test
    fun `a key a caller tries to send elsewhere is taken off`() {
        elsewhere.on("GET", "/x") { MockResponse.Builder().code(200).body("ok").build() }
        val connection = testConnections().open(kima.address, key = { "the-key" })
        connection.http.newCall(Request.Builder().url(elsewhere.server.url("/x")).header("X-API-Key", "the-key").build()).execute().close()
        assertNull(elsewhere.requests.single().headers["X-API-Key"])
    }

    @Test
    fun `a refused key is reported once per refusal, with the key that was refused`() = runBlocking {
        kima.fixture("GET", "/api/client/bootstrap", "error.not-signed-in")
        val rejected = CopyOnWriteArrayList<String>()
        val connection = testConnections().open(kima.address, key = { "revoked-key" }, onRejected = { rejected += it })
        val result = attempt { connection.api.bootstrap() }
        assertTrue(result is Outcome.Failed)
        assertEquals(listOf("revoked-key"), rejected.toList())
    }

    @Test
    fun `a 401 without a key is not a revoked key`() = runBlocking {
        kima.on("POST", "/api/auth/login") { json(401, """{"error":"Invalid credentials"}""") }
        val rejected = CopyOnWriteArrayList<String>()
        val connection = testConnections().open(kima.address, onRejected = { rejected += it })
        attempt { connection.api.login(io.github.oxygengs.kimahub.core.contract.LoginRequest("a", "b")) }
        assertTrue(rejected.isEmpty())
    }

    @Test
    fun `stream and cover addresses`() {
        val connection = testConnections().open(ServerAddress.stored("https://music.example.org/kima")!!)
        assertEquals(
            "https://music.example.org/kima/api/library/tracks/track%2F1/stream?quality=high",
            connection.streamUrl("track/1", Quality.High).toString(),
        )
        assertEquals(
            "https://music.example.org/kima/api/library/cover-art?url=native%3Aalbums%2Fa%20b.png&size=320",
            connection.coverUrl("native:albums/a b.png", 200).toString(),
        )
        assertEquals(listOf(160, 160, 320, 640, 1200, 1200), listOf(1, 160, 161, 600, 641, 5000).map(ServerConnection::coverSize))
    }

    @Test
    fun `failures are told apart`() = runBlocking {
        kima.on("GET", "/api/library/albums/x") { json(404, """{"error":"Album not found"}""") }
        kima.on("GET", "/api/library/albums/y") { MockResponse.Builder().code(200).body("<html>not json</html>").build() }
        kima.on("GET", "/api/library/albums/z") { json(500, "oops") }
        val api = testConnections().open(kima.address).api
        assertEquals(Failure.Http(404, "Album not found"), (attempt { api.album("x") } as Outcome.Failed).failure)
        assertTrue((attempt { api.album("y") } as Outcome.Failed).failure is Failure.BadAnswer)
        assertEquals(Failure.Http(500), (attempt { api.album("z") } as Outcome.Failed).failure)
        kima.close()
        assertTrue((attempt { api.album("x") } as Outcome.Failed).failure is Failure.Unreachable)
    }
}
