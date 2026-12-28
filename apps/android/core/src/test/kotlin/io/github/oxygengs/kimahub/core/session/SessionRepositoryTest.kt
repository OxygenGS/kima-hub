package io.github.oxygengs.kimahub.core.session

import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.auth.Vault
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.testConnections
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class SessionRepositoryTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val kima = FakeServer()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val box = MemorySecretBox()
    private val cleared = AtomicInteger()

    private fun store() = CredentialStore(File(folder.root, "link.bin"), box)
    private fun repository() = SessionRepository(store(), testConnections(), { setOf(SessionCleanup { cleared.incrementAndGet() }) }, scope, confirmDelayMillis = 50)

    private fun credentials(key: String = "the-key") = Credentials(
        server = kima.address.display, apiKey = key, apiKeyId = "contract-key-1", userId = "contract-user", username = "contract-listener", deviceName = "Test phone",
    )

    @After
    fun close() {
        scope.cancel()
        kima.close()
    }

    private suspend fun SessionRepository.awaitSignedOut() = withTimeout(5_000) { state.first { it is SessionState.SignedOut } as SessionState.SignedOut }

    @Test
    fun `a phone that was never linked starts signed out`() = runBlocking {
        val sessions = repository()
        assertEquals(SessionState.Starting, sessions.state.value)
        sessions.start()
        assertEquals(SessionState.SignedOut(SessionState.Reason.NotLinked), sessions.state.value)
        assertNull(sessions.current)
    }

    @Test
    fun `a new link is stored, used at once, and filled in from the server`() = runBlocking {
        kima.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        val sessions = repository().apply { start() }
        sessions.adopt(credentials())
        val session = sessions.current!!
        assertEquals("the-key", kima.requestsTo("/api/client/bootstrap").single().headers["X-API-Key"])
        assertEquals("Contract phone", session.account.value.keyName)
        assertTrue(session.account.value.canDownloadTracks)
        assertEquals(credentials(), store().read().credentials)
        assertEquals(session.account.value, store().read().account)
    }

    @Test
    fun `accepting a renewed certificate keeps the link and trusts only the new one`() = runBlocking {
        kima.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        val sessions = repository().apply { start() }
        sessions.adopt(credentials())
        val pin = "ab".repeat(32)
        sessions.acceptCertificate(pin)
        val session = sessions.current!!
        assertEquals(pin, session.connection.pin)
        assertEquals(credentials().copy(pin = pin), store().read().credentials)
        assertEquals("Nothing of the account is forgotten", "Contract phone", session.account.value.keyName)
        assertEquals(0, cleared.get())
        assertEquals("the-key", kima.requestsTo("/api/client/bootstrap").last().headers["X-API-Key"])
    }

    @Test
    fun `after a restart the app is signed in before the network answers, with what it knew`() = runBlocking {
        val known = Account(userId = "contract-user", username = "contract-listener", canDownloadTracks = true, serverVersion = "1.43.0")
        store().write(Vault(credentials(), known))
        kima.close() // no network at all
        val sessions = repository().apply { start() }
        val session = (sessions.state.value as SessionState.SignedIn).session
        assertEquals(known, session.account.value)
        assertEquals(kima.address, session.connection.address)
        assertTrue(sessions.refreshAccount() is Outcome.Failed)
        assertTrue("Being offline is not being signed out", sessions.state.value is SessionState.SignedIn)
    }

    @Test
    fun `one refused request does not end the session while the server still knows the key`() = runBlocking {
        store().write(Vault(credentials()))
        kima.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        kima.fixture("GET", "/api/library/albums/contract-album-1", "error.not-signed-in")
        val sessions = repository().apply { start() }
        val session = sessions.current!!
        attempt { session.connection.api.album("contract-album-1") }
        // Long enough for the second question to have been asked and answered.
        Thread.sleep(600)
        assertTrue("A hiccup is not a removed device", sessions.state.value is SessionState.SignedIn)
        assertEquals(credentials(), store().read().credentials)
        assertEquals("Nothing of the account is thrown away", 0, cleared.get())
    }

    @Test
    fun `a key the server refuses ends the session, on any request`() = runBlocking {
        store().write(Vault(credentials()))
        kima.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        kima.fixture("GET", "/api/library/albums/contract-album-1", "error.not-signed-in")
        val sessions = repository().apply { start() }
        val session = sessions.current!!
        // The device was removed: from here on the server refuses the question "who is this" as well.
        withTimeout(5_000) { while (kima.requestsTo("/api/client/bootstrap").isEmpty()) delay(10) }
        kima.fixture("GET", "/api/client/bootstrap", "error.not-signed-in")
        attempt { session.connection.api.album("contract-album-1") }
        assertEquals(SessionState.Reason.Revoked, sessions.awaitSignedOut().why)
        assertNull(store().read().credentials)
        assertTrue("A revoked key needs no revoking", store().read().pendingRevocations.isEmpty())
        // The account's data is let go of right after the state says "signed out", not before.
        withTimeout(5_000) { while (cleared.get() == 0) delay(10) }
        assertEquals(1, cleared.get())
    }

    @Test
    fun `a late refusal of an older key does not end a newer link`() = runBlocking {
        kima.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        val sessions = repository().apply { start() }
        sessions.adopt(credentials("first-key"))
        val first = sessions.current!!
        sessions.adopt(credentials("second-key"))
        kima.fixture("GET", "/api/library/albums/x", "error.not-signed-in")
        attempt { first.connection.api.album("x") }
        Thread.sleep(300)
        assertEquals("second-key", sessions.current?.credentials?.apiKey)
        assertEquals(0, cleared.get())
    }

    @Test
    fun `signing out removes the key on the server and on the phone`() = runBlocking {
        kima.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        kima.fixture("DELETE", "/api/api-keys/current", "api-keys.current.remove")
        val sessions = repository().apply { start() }
        sessions.adopt(credentials())
        sessions.signOut()
        assertEquals(SessionState.SignedOut(SessionState.Reason.SignedOut), sessions.state.value)
        assertEquals("the-key", kima.requestsTo("/api/api-keys/current").single().headers["X-API-Key"])
        assertEquals(Vault(), store().read())
        assertTrue(!File(folder.root, "link.bin").exists())
        assertEquals(1, cleared.get())
    }

    @Test
    fun `signing out without a connection removes the key here at once and tells the server later`() = runBlocking {
        kima.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        val sessions = repository().apply { start() }
        sessions.adopt(credentials())
        kima.on("DELETE", "/api/api-keys/current") { json(503, """{"error":"down"}""") }
        sessions.signOut()
        assertEquals(SessionState.SignedOut(SessionState.Reason.SignedOut), sessions.state.value)
        assertNull(store().read().credentials)
        assertEquals("the-key", store().read().pendingRevocations.single().apiKey)

        // Later, with the server back: a fresh start of the app finishes the job.
        kima.fixture("DELETE", "/api/api-keys/current", "api-keys.current.remove")
        repository().retryRevocations()
        assertTrue(store().read().pendingRevocations.isEmpty())
        assertEquals(listOf("the-key", "the-key"), kima.requestsTo("/api/api-keys/current").map { it.headers["X-API-Key"] })
    }

    @Test
    fun `a key the server no longer knows needs no further revoking`() = runBlocking {
        store().write(Vault(pendingRevocations = listOf(io.github.oxygengs.kimahub.core.auth.PendingRevocation(kima.address.display, null, "gone-key"))))
        kima.fixture("DELETE", "/api/api-keys/current", "error.not-signed-in")
        repository().retryRevocations()
        assertTrue(store().read().pendingRevocations.isEmpty())
    }
}
