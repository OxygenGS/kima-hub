package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import kotlinx.coroutines.runBlocking
import okhttp3.Request
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** When the app takes itself to be without a connection. */
class ConnectivityTest {
    private val wifi = Any()
    private val mobile = Any()

    @Test
    fun `the rule is no network, or two requests in a row that got no answer`() {
        assertFalse("Nothing is known yet", Connectivity.isOffline(hasNetwork = null, answered = false, failures = 0))
        assertFalse(Connectivity.isOffline(hasNetwork = true, answered = false, failures = 0))
        assertFalse("One failure can be bad luck", Connectivity.isOffline(hasNetwork = true, answered = true, failures = 1))
        assertTrue(Connectivity.isOffline(hasNetwork = true, answered = false, failures = 2))
        assertTrue(Connectivity.isOffline(hasNetwork = false, answered = false, failures = 0))
        assertFalse("The server's own answer counts for more than the system's opinion", Connectivity.isOffline(hasNetwork = false, answered = true, failures = 0))
        assertTrue(Connectivity.isOffline(hasNetwork = false, answered = true, failures = 2))
    }

    @Test
    fun `losing the network is offline at once, and getting one back is online again`() {
        val connectivity = Connectivity()
        connectivity.networkChanged(wifi, validated = true, unmetered = true)
        assertFalse(connectivity.offline.value)
        assertTrue(connectivity.unmetered.value)

        connectivity.networkChanged(null, validated = false, unmetered = false)
        assertTrue(connectivity.offline.value)
        assertFalse(connectivity.unmetered.value)

        connectivity.networkChanged(mobile, validated = true, unmetered = false)
        assertFalse(connectivity.offline.value)
        assertFalse(connectivity.unmetered.value)
    }

    @Test
    fun `a phone on a network that does not lead to the server is offline after two failures, until the server answers`() {
        val connectivity = Connectivity()
        connectivity.networkChanged(wifi, validated = true, unmetered = true)
        connectivity.unreachable()
        assertFalse(connectivity.offline.value)
        connectivity.unreachable()
        assertTrue(connectivity.offline.value)
        connectivity.answered()
        assertFalse(connectivity.offline.value)
        // An answer in between starts the count again.
        connectivity.unreachable()
        connectivity.answered()
        connectivity.unreachable()
        assertFalse(connectivity.offline.value)
    }

    @Test
    fun `another network forgets the failures seen on the one before, the same one again does not`() {
        val connectivity = Connectivity()
        connectivity.networkChanged(wifi, validated = true, unmetered = true)
        connectivity.unreachable()
        connectivity.unreachable()
        // The system repeats itself whenever the signal changes.
        connectivity.networkChanged(wifi, validated = true, unmetered = true)
        assertTrue(connectivity.offline.value)
        connectivity.networkChanged(mobile, validated = true, unmetered = false)
        assertFalse(connectivity.offline.value)
    }

    @Test
    fun `a server on a home network without internet counts as reachable once it has answered`() {
        val connectivity = Connectivity()
        connectivity.networkChanged(wifi, validated = false, unmetered = true)
        assertTrue(connectivity.offline.value)
        connectivity.answered()
        assertFalse(connectivity.offline.value)
        assertTrue(connectivity.unmetered.value)
    }

    @Test
    fun `requests to the linked server are counted as they end, requests to anything else are not`() = runBlocking {
        val kima = FakeServer()
        val elsewhere = FakeServer()
        var linked: String? = kima.server.url("/").host
        val connectivity = Connectivity { linked }
        val client = ConnectionFactory.baseClient().newBuilder().addInterceptor(connectivity).retryOnConnectionFailure(false).build()
        fun ask(server: FakeServer) = runCatching { client.newCall(Request.Builder().url(server.server.url("/x")).build()).execute().use { it.code } }
        kima.on("GET", "/x") { json(503, """{"error":"busy"}""") }
        val gone = kima.server.url("/x")
        connectivity.networkChanged(wifi, validated = false, unmetered = true)

        assertEquals("An error from the server is an answer all the same", 503, ask(kima).getOrThrow())
        assertFalse(connectivity.offline.value)

        kima.close()
        repeat(2) { assertTrue(runCatching { client.newCall(Request.Builder().url(gone).build()).execute() }.isFailure) }
        assertTrue(connectivity.offline.value)

        // Not the linked server: what happens there says nothing about it.
        linked = "music.example.org"
        assertEquals(404, ask(elsewhere).getOrThrow())
        assertTrue(connectivity.offline.value)
        elsewhere.close()
    }
}
