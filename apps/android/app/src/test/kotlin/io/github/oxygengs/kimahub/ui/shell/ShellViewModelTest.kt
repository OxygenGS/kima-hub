package io.github.oxygengs.kimahub.ui.shell

import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.ui.common.LocalNetworkGate
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.selfSigned
import io.github.oxygengs.kimahub.core.net.ServerCertificate
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.ui.connect.Message
import io.github.oxygengs.kimahub.ui.finish
import java.io.File
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import okhttp3.tls.HeldCertificate
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** What a linked phone notices about its server when the app comes on screen. */
@OptIn(ExperimentalCoroutinesApi::class)
class ShellViewModelTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val main = Executors.newSingleThreadExecutor()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val servers = mutableListOf<FakeServer>()
    private val models = mutableListOf<ShellViewModel>()
    private val sessions by lazy {
        SessionRepository(CredentialStore(File(folder.root, "link.bin"), MemorySecretBox()), testConnections(), { emptySet() }, scope).also { runBlocking { it.start() } }
    }

    @Before
    fun setUp() = Dispatchers.setMain(main.asCoroutineDispatcher())

    @After
    fun tearDown() {
        models.forEach { it.finish() }
        scope.finish()
        servers.forEach { it.close() }
        Dispatchers.resetMain()
        main.shutdownNow()
    }

    private fun kima(certificate: HeldCertificate? = null) = FakeServer(certificate).also {
        servers += it
        it.fixture("GET", "/api/client/info", "client.info")
        it.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
    }

    /** A phone linked to [server], which it trusts through [pin] when that is given. */
    private fun linkedTo(server: FakeServer, pin: String? = null): ShellViewModel {
        runBlocking {
            sessions.adopt(Credentials(server = server.address.display, pin = pin, apiKey = "the-key", apiKeyId = "contract-key-1", userId = "contract-user", username = "contract-listener", deviceName = "Test phone"))
        }
        return ShellViewModel(sessions, ServerProbe(testConnections()), LocalNetworkGate(sdk = 35, granted = { true }), io.github.oxygengs.kimahub.ui.common.Notices()).also { models += it }
    }

    private fun ShellViewModel.awaitNotice(): ShellNotice = runBlocking {
        try {
            withTimeout(15_000) { notice.first { it != null }!! }
        } catch (error: Exception) {
            throw AssertionError("The app never said anything about its server", error)
        }
    }

    /** Waits for [server] to have been looked at [times] times, and a moment more for the answer to be weighed. */
    private fun awaitLooks(server: FakeServer, times: Int) = runBlocking {
        withTimeout(15_000) { while (server.requestsTo("/api/client/info").size < times) delay(20) }
        delay(300)
    }

    @Test
    fun `a server that is as it was gives nothing to say, and is not asked again for a while`() {
        val server = kima()
        val shell = linkedTo(server)
        shell.check(now = 1_000_000)
        awaitLooks(server, 1)
        assertNull(shell.notice.value)

        shell.check(now = 1_000_000 + 9 * 60_000)
        shell.check(now = 1_000_000 + 11 * 60_000)
        awaitLooks(server, 2)
        assertEquals("Once at first, once after ten minutes", 2, server.requestsTo("/api/client/info").size)
    }

    @Test
    fun `a server that was updated past this app is said so, a sign-in page in the way is not`() {
        val server = kima()
        val shell = linkedTo(server)
        server.on("GET", "/api/client/info") { json(200, """{"product":"kima-hub","version":"9.0.0","apiLevel":9,"minClientApiLevel":9}""") }
        shell.check(now = 1_000_000)
        assertEquals(ShellNotice.Incompatible(Message(R.string.error_app_too_old)), shell.awaitNotice())

        // The hotel's Wi-Fi answers instead of the server: what was said stays, nothing new is claimed.
        server.on("GET", "/api/client/info") { json(200, """{"portal":"sign in"}""") }
        server.on("GET", "/api/health") { json(404, "{}") }
        shell.check(now = 2_000_000)
        awaitLooks(server, 2)
        assertNull("A page that is not Kima at all is not worth an alarm", shell.notice.value)
    }

    @Test
    fun `a replaced certificate is shown, and trusted only when the person says so`() {
        val renewed = selfSigned("localhost")
        val server = kima(renewed)
        val shell = linkedTo(server, pin = "0".repeat(64))
        shell.check()
        val notice = shell.awaitNotice()
        assertTrue("Told as a changed certificate: $notice", notice is ShellNotice.CertificateChanged)
        val shown = (notice as ShellNotice.CertificateChanged).certificate
        assertEquals(ServerCertificate.sha256(renewed.certificate), shown.sha256)
        assertEquals("Nothing with the key was sent to a server that is not trusted yet", 0, server.requestsTo("/api/client/bootstrap").size)

        shell.trust(shown)
        runBlocking { withTimeout(15_000) { while (sessions.current?.credentials?.pin != shown.sha256 || shell.notice.value != null) delay(20) } }
        runBlocking { withTimeout(15_000) { while (server.requestsTo("/api/client/bootstrap").isEmpty()) delay(20) } }
        assertEquals("the-key", sessions.current!!.credentials.apiKey)
    }

    @Test
    fun `an untrusted certificate where an ordinary one was is not offered for trusting`() {
        // Linked without a pin, as with a certificate from a public authority; now something else answers.
        val server = kima(selfSigned("localhost"))
        val shell = linkedTo(server)
        shell.check()
        assertEquals(ShellNotice.NotTrustedHere, shell.awaitNotice())
    }
}
