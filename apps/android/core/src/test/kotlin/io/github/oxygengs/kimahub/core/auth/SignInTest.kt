package io.github.oxygengs.kimahub.core.auth

import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.testConnections
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SignInTest {
    private val kima = FakeServer()
    private val connection = testConnections().open(kima.address)

    @After
    fun close() = kima.close()

    private fun link(linker: DeviceLinker = DeviceLinker(), patience: Long = 60_000) =
        runBlocking { linker.link(connection, "ABC234", "Test phone", "4821", patience) }

    private fun bodyOf(path: String, index: Int = 0) =
        KimaJson.parseToJsonElement(kima.requestsTo(path)[index].body!!.utf8()).jsonObject

    // --- link with a code -----------------------------------------------------------------------------------

    @Test
    fun `an approved link gives this device its own key`() {
        kima.fixture("POST", "/api/device-link/verify", "device-link.verify")
        val linked = link() as LinkResult.Linked
        assertEquals(kima.address.display, linked.credentials.server)
        assertEquals("contract-key-1", linked.credentials.apiKeyId)
        assertEquals("contract-user", linked.credentials.userId)
        assertEquals("contract-listener", linked.credentials.username)
        assertEquals("Test phone", linked.credentials.deviceName)
        assertTrue(linked.credentials.apiKey.isNotEmpty())

        val sent = bodyOf("/api/device-link/verify")
        assertEquals(setOf("code", "deviceName", "pairingNumber"), sent.keys)
        assertEquals("ABC234", sent.getValue("code").jsonPrimitive.content)
        assertEquals("4821", sent.getValue("pairingNumber").jsonPrimitive.content)
    }

    @Test
    fun `the server's refusals are told apart`() {
        val expected = mapOf(
            404 to LinkResult.WrongCode,
            403 to LinkResult.Denied,
            409 to LinkResult.Busy,
            400 to LinkResult.CodeSpent,
        )
        for ((status, result) in expected) {
            kima.on("POST", "/api/device-link/verify") { json(status, """{"error":"whatever the server says"}""") }
            assertEquals("HTTP $status", result, link())
        }
        kima.on("POST", "/api/device-link/verify") { json(429, """{"error":"Too many requests"}""") }
        assertEquals(LinkResult.Failed(Failure.Http(429, "Too many requests")), link())
    }

    @Test
    fun `when nobody answered yet the app keeps asking, and stops when the owner approves`() {
        val calls = AtomicInteger()
        kima.on("POST", "/api/device-link/verify") {
            if (calls.incrementAndGet() < 3) json(408, """{"error":"Nobody approved the link in time, try again"}""")
            else json(200, Fixtures.body("device-link.verify"))
        }
        assertTrue(link() is LinkResult.Linked)
        assertEquals(3, calls.get())
        assertTrue(kima.requestsTo("/api/device-link/verify").all { it.body!!.utf8().contains("4821") })
    }

    @Test
    fun `the app gives up when its patience is over`() {
        val time = java.util.concurrent.atomic.AtomicLong()
        kima.on("POST", "/api/device-link/verify") {
            time.addAndGet(45_000)
            json(408, """{"error":"Nobody approved the link in time, try again"}""")
        }
        assertEquals(LinkResult.NoAnswer, link(DeviceLinker(now = { time.get() }), patience = 100_000))
        // The HTTP client itself repeats a 408 once, so two server waits pass per attempt of the app.
        assertEquals(4, kima.requestsTo("/api/device-link/verify").size)
        assertTrue(time.get() >= 100_000)
    }

    @Test
    fun `an unreachable server is a failure, not a wrong code`() {
        kima.close()
        assertTrue((link() as LinkResult.Failed).failure is Failure.Unreachable)
    }

    @Test
    fun `pairing numbers are four digits and differ`() {
        val linker = DeviceLinker()
        val numbers = (1..200).map { linker.newPairingNumber() }
        assertTrue(numbers.all { it.matches(Regex("\\d{4}")) })
        assertTrue(numbers.toSet().size > 150)
    }

    // --- password fallback ----------------------------------------------------------------------------------

    private fun signIn(password: String = "correct horse", factor: String? = null) =
        runBlocking { PasswordSignIn().signIn(connection, " contract-listener ", password, factor, "Test phone") }

    @Test
    fun `a password buys a key, and the token is used for nothing else`() {
        kima.fixture("POST", "/api/auth/login", "auth.login")
        kima.fixture("POST", "/api/api-keys", "api-keys.create")
        val signedIn = signIn() as PasswordResult.SignedIn
        assertEquals("contract-key-2", signedIn.credentials.apiKeyId)
        assertEquals("contract-listener", signedIn.credentials.username)
        assertEquals("contract-user", signedIn.credentials.userId)
        assertFalse("The stored link must not contain the password", signedIn.credentials.toString().contains("correct horse"))
        assertFalse(KimaJson.encodeToString(Credentials.serializer(), signedIn.credentials).contains("correct horse"))

        val login = bodyOf("/api/auth/login")
        assertEquals("contract-listener", login.getValue("username").jsonPrimitive.content)
        assertNull("No second factor is sent when none was typed", login["token"])
        val create = kima.requestsTo("/api/api-keys").single()
        assertEquals("Bearer <access token>", create.headers["Authorization"])
        assertEquals("Test phone", bodyOf("/api/api-keys").getValue("deviceName").jsonPrimitive.content)
        assertEquals("Exactly two requests: sign in, create the key", 2, kima.requests.size)
    }

    @Test
    fun `an account with two-factor asks for the code, then signs in with it`() {
        kima.on("POST", "/api/auth/login") { request ->
            val sent = KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject
            if (sent["token"] == null) json(200, Fixtures.body("auth.login.second-factor")) else json(200, Fixtures.body("auth.login"))
        }
        kima.fixture("POST", "/api/api-keys", "api-keys.create")
        assertEquals(PasswordResult.NeedsSecondFactor, signIn())
        assertTrue(kima.requestsTo("/api/api-keys").isEmpty())
        assertTrue(signIn(factor = " 123456 ") is PasswordResult.SignedIn)
        assertEquals("123456", bodyOf("/api/auth/login", index = 1).getValue("token").jsonPrimitive.content)
    }

    @Test
    fun `wrong password, wrong code and too many attempts are told apart`() {
        kima.on("POST", "/api/auth/login") { json(401, """{"error":"Invalid credentials"}""") }
        assertEquals(PasswordResult.WrongPassword, signIn())
        assertEquals(PasswordResult.WrongSecondFactor, signIn(factor = "000000"))
        kima.on("POST", "/api/auth/login") { json(429, """{"error":"Too many login attempts, please try again in 15 minutes."}""") }
        assertEquals(PasswordResult.TooManyAttempts, signIn())
        assertTrue(kima.requestsTo("/api/api-keys").isEmpty())
    }

    @Test
    fun `a key that cannot be created is a failure, and nothing is kept`() {
        kima.fixture("POST", "/api/auth/login", "auth.login")
        kima.on("POST", "/api/api-keys") { json(500, """{"error":"Failed to create API key"}""") }
        assertEquals(PasswordResult.Failed(Failure.Http(500, "Failed to create API key")), signIn())
    }
}
