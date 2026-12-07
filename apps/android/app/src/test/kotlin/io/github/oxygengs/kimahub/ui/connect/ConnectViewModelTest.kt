package io.github.oxygengs.kimahub.ui.connect

import io.github.oxygengs.kimahub.InviteInbox
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.ui.common.LocalNetworkGate
import io.github.oxygengs.kimahub.ui.finish
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.DeviceLinker
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.auth.PasswordSignIn
import io.github.oxygengs.kimahub.core.auth.SecretBox
import io.github.oxygengs.kimahub.core.auth.Vault
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.net.AppContract
import io.github.oxygengs.kimahub.core.net.Exposure
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.selfSigned
import io.github.oxygengs.kimahub.core.net.LinkInvite
import io.github.oxygengs.kimahub.core.net.PlainOnlyServer
import io.github.oxygengs.kimahub.core.net.ServerCertificate
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import java.io.File
import java.security.GeneralSecurityException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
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
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import okhttp3.tls.HeldCertificate
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** The whole first start, from a typed address to a stored key, against a stand-in server. */
@OptIn(ExperimentalCoroutinesApi::class)
class ConnectViewModelTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val main = Executors.newSingleThreadExecutor()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val servers = mutableListOf<FakeServer>()
    private val models = mutableListOf<ConnectViewModel>()
    private val memory = object : ConnectMemory {
        override var lastServer: String? = null
    }
    private val inbox = InviteInbox()
    private var box: SecretBox = MemorySecretBox()

    private fun store() = CredentialStore(File(folder.root, "link.bin"), box)
    private val sessions by lazy { SessionRepository(store(), testConnections(), { emptySet() }, scope) }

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

    private fun viewModel(): ConnectViewModel {
        runBlocking { sessions.start() }
        return ConnectViewModel(ServerProbe(testConnections()), testConnections(), DeviceLinker(), PasswordSignIn(), sessions, memory, inbox, LocalNetworkGate(sdk = 35, granted = { true })) { "Test phone" }.also { models += it }
    }

    private fun ConnectViewModel.await(what: String, condition: (ConnectUi) -> Boolean): ConnectUi = runBlocking {
        try {
            withTimeout(15_000) { state.first(condition) }
        } catch (error: Exception) {
            throw AssertionError("Never happened: $what. Last state: ${state.value}", error)
        }
    }

    private fun ConnectViewModel.settled() = await("the search to end") { !it.busy }

    private fun awaitSignedIn() = runBlocking { withTimeout(15_000) { sessions.state.first { it is SessionState.SignedIn } as SessionState.SignedIn } }

    /** Types the address of [server] and goes on to the step where a code is asked. */
    private fun ConnectViewModel.reach(server: FakeServer): ConnectStep.Link {
        onAddressChange(server.address.display)
        submitAddress()
        await("the http notice") { it.step is ConnectStep.PlainHttp }
        acceptPlainHttp()
        return state.value.step as ConnectStep.Link
    }

    private fun bodyOf(server: FakeServer, path: String) = KimaJson.parseToJsonElement(server.requestsTo(path).last().body!!.utf8()).jsonObject

    @Test
    fun `what is not an address is said so, and no server is asked anything`() {
        val model = viewModel()
        fun errorFor(text: String): Int? {
            model.onAddressChange(text)
            model.submitAddress()
            return model.state.value.error?.text
        }
        assertEquals(R.string.error_address_empty, errorFor("  "))
        assertEquals(R.string.error_address_invalid, errorFor("my server"))
        assertEquals(R.string.error_address_scheme, errorFor("ftp://music.example.org"))
        assertEquals(R.string.error_address_credentials, errorFor("https://me:secret@music.example.org"))
        assertEquals(ConnectStep.Address, model.state.value.step)
        assertFalse(model.state.value.busy)
        model.onAddressChange("music")
        assertNull("Typing takes the old message away", model.state.value.error)
    }

    @Test
    fun `a server on the home network over http is found, explained, and remembered once accepted`() {
        // A port that speaks only http, as a Kima on the home network does.
        val server = PlainOnlyServer(Fixtures.body("client.info"))
        try {
            val model = viewModel()
            // Typed without a scheme: https is tried first, nothing speaks it there, and http answers.
            model.onAddressChange(server.typed)
            model.submitAddress()
            val notice = model.await("the http notice") { it.step is ConnectStep.PlainHttp }.step as ConnectStep.PlainHttp
            assertEquals(Exposure.PlainOnHomeNetwork, notice.exposure)
            assertNull("Nothing is remembered before the person agrees", memory.lastServer)
            model.acceptPlainHttp()
            val link = model.state.value.step as ConnectStep.Link
            assertEquals(server.address, link.server.address)
            assertEquals(server.address.display, memory.lastServer)
            assertEquals(server.address.display, model.state.value.address)
        } finally {
            server.close()
        }
    }

    @Test
    fun `servers the app cannot work with are told apart`() {
        val model = viewModel()
        fun errorAt(address: String): Message? {
            model.onAddressChange(address)
            model.submitAddress()
            return model.settled().also { assertEquals(ConnectStep.Address, it.step) }.error
        }
        val router = FakeServer().also { servers += it }
        assertEquals(Message(R.string.error_not_kima), errorAt(router.address.display))

        val old = FakeServer().also { servers += it }
        old.on("GET", "/api/health") { json(200, """{"status":"ok","version":"1.41.2"}""") }
        assertEquals(Message(R.string.error_server_too_old_version, listOf("1.41.2", AppContract.FIRST_SERVER_VERSION)), errorAt(old.address.display))

        val demanding = FakeServer().also { servers += it }
        demanding.on("GET", "/api/client/info") { json(200, """{"product":"kima-hub","version":"9.0.0","apiLevel":9,"minClientApiLevel":9}""") }
        assertEquals(Message(R.string.error_app_too_old), errorAt(demanding.address.display))

        val nobody = FakeServer().let { gone -> gone.address.display.also { gone.close() } }
        assertEquals(Message(R.string.error_unreachable), errorAt(nobody))
    }

    @Test
    fun `a certificate of the owner's own is shown first and used only after it is accepted`() {
        val certificate = selfSigned("localhost")
        val server = kima(certificate)
        val model = viewModel()
        model.onAddressChange(server.address.display)
        model.submitAddress()
        val step = model.await("the certificate question") { it.step is ConnectStep.Certificate }.step as ConnectStep.Certificate
        assertEquals(ServerCertificate.sha256(certificate.certificate), step.certificate.sha256)
        assertFalse(step.changed)
        assertTrue("Only a handshake so far: nothing was asked of the server", server.requests.isEmpty())

        model.trustCertificate()
        val link = model.await("the code step") { it.step is ConnectStep.Link }.step as ConnectStep.Link
        assertEquals(step.certificate.sha256, link.server.pin)

        server.fixture("POST", "/api/device-link/verify", "device-link.verify")
        model.onCodeChange("ABC234")
        model.startLink()
        val session = awaitSignedIn().session
        assertEquals("The accepted certificate is kept with the link", step.certificate.sha256, session.credentials.pin)
        assertEquals(step.certificate.sha256, store().read().credentials?.pin)
    }

    @Test
    fun `a typed code links the device after the approval, with the number shown on both screens`() {
        val server = kima()
        server.fixture("POST", "/api/device-link/verify", "device-link.verify")
        val model = viewModel()
        model.reach(server)
        model.onCodeChange("abc 2-34")
        assertEquals("ABC234", model.state.value.code)
        model.onDeviceNameChange("  Living room tablet ")
        model.startLink()

        val session = awaitSignedIn().session
        val sent = bodyOf(server, "/api/device-link/verify")
        assertEquals("ABC234", sent.getValue("code").jsonPrimitive.content)
        assertEquals("Living room tablet", sent.getValue("deviceName").jsonPrimitive.content)
        assertTrue(Regex("\\d{4}").matches(sent.getValue("pairingNumber").jsonPrimitive.content))
        assertEquals("contract-listener", session.credentials.username)
        assertEquals(session.credentials, store().read().credentials)
    }

    @Test
    fun `while waiting the pairing number is shown, and cancelling stops the wait`() {
        val server = kima()
        server.on("POST", "/api/device-link/verify") { MockResponse.Builder().code(408).headersDelay(3, TimeUnit.SECONDS).body("{}").build() }
        val model = viewModel()
        model.reach(server)
        model.onCodeChange("ABC234")
        model.startLink()
        val waiting = model.state.value
        assertTrue(waiting.waitingForApproval)
        assertTrue(Regex("\\d{4}").matches((waiting.step as ConnectStep.Link).pairingNumber!!))
        model.startLink()
        assertEquals("A second tap does not start a second request", (waiting.step as ConnectStep.Link).pairingNumber, (model.state.value.step as ConnectStep.Link).pairingNumber)

        model.cancelLink()
        assertFalse(model.state.value.waitingForApproval)
        assertEquals("ABC234", model.state.value.code)
        runBlocking { delay(300) }
        assertTrue(sessions.state.value is SessionState.SignedOut)
    }

    @Test
    fun `each way a code can fail has its own words, and a spent code is cleared`() {
        val server = kima()
        val model = viewModel()
        model.reach(server)
        fun failWith(status: Int): ConnectUi {
            server.on("POST", "/api/device-link/verify") { json(status, """{"error":"no"}""") }
            model.onCodeChange("ABC234")
            model.startLink()
            return model.await("the answer $status") { !it.waitingForApproval && it.error != null }
        }
        failWith(404).let {
            assertEquals(R.string.link_wrong_code, it.error?.text)
            assertEquals("A typing mistake can be corrected", "ABC234", it.code)
        }
        failWith(403).let {
            assertEquals(R.string.link_denied, it.error?.text)
            assertEquals("", it.code)
        }
        assertEquals(R.string.link_code_spent, failWith(400).error?.text)
        assertEquals(R.string.link_busy, failWith(409).error?.text)
        assertEquals(Message(R.string.server_said, listOf("no")), failWith(500).error)
        assertTrue(model.state.value.step is ConnectStep.Link)
        assertTrue(sessions.state.value is SessionState.SignedOut)
    }

    @Test
    fun `a password signs in once, buys a key for this device, and is not kept`() {
        val server = kima()
        server.fixture("POST", "/api/auth/login", "auth.login")
        server.fixture("POST", "/api/api-keys", "api-keys.create")
        val model = viewModel()
        model.reach(server)
        model.usePassword()
        assertTrue(model.state.value.step is ConnectStep.Password)
        model.signIn(" contract-listener ", "the password", secondFactor = "ignored until asked for")

        val session = awaitSignedIn().session
        val login = bodyOf(server, "/api/auth/login")
        assertEquals("contract-listener", login.getValue("username").jsonPrimitive.content)
        assertNull("No code is sent before the server asks for one", login["token"])
        assertEquals("Test phone", bodyOf(server, "/api/api-keys").getValue("deviceName").jsonPrimitive.content)
        assertEquals("contract-key-2", session.credentials.apiKeyId)
        val kept = KimaJson.encodeToString(Vault.serializer(), store().read())
        assertTrue("The key is what is kept", kept.contains(session.credentials.apiKey))
        assertFalse("The password is not", kept.contains("the password"))
    }

    @Test
    fun `an account with two-factor is asked for the code, and wrong answers are told apart`() {
        val server = kima()
        val model = viewModel()
        model.reach(server)
        model.usePassword()

        server.on("POST", "/api/auth/login") { json(401, """{"error":"Invalid credentials"}""") }
        model.signIn("contract-two-factor", "wrong", null)
        assertEquals(R.string.password_wrong, model.await("the refusal") { !it.busy && it.error != null }.error?.text)

        server.fixture("POST", "/api/auth/login", "auth.login.second-factor")
        model.signIn("contract-two-factor", "right", null)
        val asked = model.await("the question for a code") { (it.step as? ConnectStep.Password)?.needsSecondFactor == true && !it.busy }
        assertNull(asked.error)

        server.on("POST", "/api/auth/login") { json(401, """{"error":"Invalid 2FA token"}""") }
        model.signIn("contract-two-factor", "right", "000000")
        assertEquals(R.string.password_wrong_factor, model.await("the refusal of the code") { !it.busy && it.error != null }.error?.text)
        assertEquals("000000", bodyOf(server, "/api/auth/login").getValue("token").jsonPrimitive.content)

        server.on("POST", "/api/auth/login") { json(429, """{"error":"Too many attempts"}""") }
        model.signIn("contract-two-factor", "right", "000000")
        assertEquals(R.string.password_too_many, model.await("the limit") { !it.busy && it.error?.text == R.string.password_too_many }.error?.text)

        server.fixture("POST", "/api/auth/login", "auth.login")
        server.fixture("POST", "/api/api-keys", "api-keys.create")
        model.signIn("contract-two-factor", "right", "123456")
        awaitSignedIn()
    }

    @Test
    fun `a scanned code links by itself, a link that opened the app waits for a tap`() {
        val server = kima()
        server.fixture("POST", "/api/device-link/verify", "device-link.verify")
        val invite = "kima://link?code=ABC234&server=${java.net.URLEncoder.encode(server.address.display, "UTF-8")}"

        val opened = viewModel()
        inbox.offer(LinkInvite.parse(invite.replace("kima://", "kimahub://"))!!)
        opened.await("the http notice") { it.step is ConnectStep.PlainHttp }
        opened.acceptPlainHttp()
        assertEquals("ABC234", opened.state.value.code)
        assertFalse("Any web page can offer such a link: the person decides", opened.state.value.waitingForApproval)
        assertNull(inbox.invite.value)
        assertTrue(server.requestsTo("/api/device-link/verify").isEmpty())

        assertFalse(opened.onScanned("https://example.org/not-a-kima-code"))
        assertTrue(opened.onScanned(invite))
        opened.await("the http notice") { it.step is ConnectStep.PlainHttp }
        opened.acceptPlainHttp()
        awaitSignedIn()
        assertEquals("ABC234", bodyOf(server, "/api/device-link/verify").getValue("code").jsonPrimitive.content)
    }

    @Test
    fun `when the phone cannot store the key safely, the link is undone on the server too`() {
        box = object : SecretBox {
            override fun seal(plain: ByteArray): ByteArray = throw GeneralSecurityException("No Keystore today")
            override fun open(sealed: ByteArray): ByteArray = throw GeneralSecurityException("No Keystore today")
            override fun destroy() = Unit
        }
        val server = kima()
        server.fixture("POST", "/api/device-link/verify", "device-link.verify")
        server.fixture("DELETE", "/api/api-keys/current", "api-keys.current.remove")
        val model = viewModel()
        model.reach(server)
        model.onCodeChange("ABC234")
        model.startLink()
        val failed = model.await("the failure") { it.error != null }
        assertEquals(R.string.link_store_failed, failed.error?.text)
        assertFalse(failed.waitingForApproval)
        assertTrue(sessions.state.value is SessionState.SignedOut)
        val removal = server.requestsTo("/api/api-keys/current").single()
        assertNotNull("The new key itself is used to remove it", removal.headers["X-API-Key"])
    }

    @Test
    fun `after the server removed this device, the screen says why and starts clean at the old address`() {
        val server = kima()
        server.fixture("POST", "/api/device-link/verify", "device-link.verify")
        val model = viewModel()
        model.reach(server)
        model.onCodeChange("ABC234")
        model.startLink()
        val session = awaitSignedIn().session

        // The device is removed in the web app: the next request with its key is refused.
        server.on("GET", "/api/client/bootstrap") { json(401, """{"error":"Not authenticated"}""") }
        runBlocking { sessions.refreshAccount() }
        runBlocking { withTimeout(15_000) { sessions.state.first { it is SessionState.SignedOut } } }
        val again = model.await("a clean start") { it.notice != null }
        assertEquals(R.string.link_revoked_notice, again.notice?.text)
        assertEquals(ConnectStep.Address, again.step)
        assertEquals("", again.code)
        assertEquals(session.connection.address.display, again.address)
    }

    @Test
    fun `going back returns to the address, and at the address leaves it to the system`() {
        val server = kima()
        val model = viewModel()
        assertFalse(model.back())
        model.reach(server)
        model.usePassword()
        model.useCode()
        assertTrue(model.state.value.step is ConnectStep.Link)
        assertTrue(model.back())
        assertEquals(ConnectStep.Address, model.state.value.step)
        assertFalse(model.back())
    }
}
