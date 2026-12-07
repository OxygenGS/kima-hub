package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.selfSigned
import java.net.ConnectException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.security.cert.CertificateException
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLHandshakeException
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerProbeTest {
    private val servers = mutableListOf<FakeServer>()
    private fun server(certificate: HeldCertificate? = null) = FakeServer(certificate).also { servers += it }

    @After
    fun close() = servers.forEach { it.close() }

    private fun probe(connections: ConnectionFactory = testConnections()) = ServerProbe(connections, HandshakeCertificateReader(timeoutMillis = 5_000))

    @Test
    fun `a Kima Hub server is found`() = runBlocking {
        val kima = server().apply { fixture("GET", "/api/client/info", "client.info") }
        val found = probe().check(kima.address) as ProbeResult.Found
        assertEquals(kima.address, found.address)
        assertEquals("Kima", found.info.instanceName)
        assertNull(found.pin)
        assertNull("Asking who a server is must not carry a key", kima.requests.single().headers["X-API-Key"])
    }

    @Test
    fun `a Kima from before the contract is too old, and says which version it is`() = runBlocking {
        val old = server().apply { on("GET", "/api/health") { json(200, """{"status":"ok","uptime":12,"version":"1.41.2","db":"ok"}""") } }
        assertEquals(ProbeResult.Incompatible(old.address, Compat.ServerTooOld("1.41.2")), probe().check(old.address))
    }

    @Test
    fun `an unhealthy old Kima is still recognised`() = runBlocking {
        val old = server().apply { on("GET", "/api/health") { json(503, """{"status":"degraded","version":"1.40.0","db":"error"}""") } }
        assertEquals(ProbeResult.Incompatible(old.address, Compat.ServerTooOld("1.40.0")), probe().check(old.address))
    }

    @Test
    fun `a web page or another API is not a Kima Hub server`() = runBlocking {
        val router = server().apply {
            on("GET", "/api/client/info") { MockResponse.Builder().code(200).addHeader("Content-Type", "text/html").body("<html>Router</html>").build() }
            on("GET", "/api/health") { json(200, """{"ok":true}""") }
        }
        assertEquals(ProbeResult.Incompatible(router.address, Compat.NotKimaHub), probe().check(router.address))
        val other = server().apply { on("GET", "/api/client/info") { json(200, """{"product":"something-else","apiLevel":1}""") } }
        assertEquals(ProbeResult.Incompatible(other.address, Compat.NotKimaHub), probe().check(other.address))
    }

    @Test
    fun `a server that asks for a newer app says so`() = runBlocking {
        val future = server().apply { on("GET", "/api/client/info") { json(200, """{"product":"kima-hub","version":"3.0.0","apiLevel":9,"minClientApiLevel":5}""") } }
        assertEquals(ProbeResult.Incompatible(future.address, Compat.AppTooOld), probe().check(future.address))
    }

    @Test
    fun `nothing listening is unreachable`() = runBlocking {
        val gone = server()
        val address = gone.address
        gone.close()
        assertTrue(probe().check(address) is ProbeResult.Unreachable)
    }

    @Test
    fun `a server that redirects is kept under the address it ended on`() = runBlocking {
        val real = server().apply { fixture("GET", "/api/client/info", "client.info") }
        val front = server().apply {
            on("GET", "/api/client/info") { MockResponse.Builder().code(301).addHeader("Location", real.server.url("/api/client/info").toString()).build() }
        }
        assertEquals(real.address, (probe().check(front.address) as ProbeResult.Found).address)
    }

    @Test
    fun `typed without a scheme, https is tried first and http is used when nothing speaks https there`() = runBlocking {
        PlainOnlyServer(Fixtures.body("client.info")).use { plain ->
            val typed = AddressRules.read(plain.typed) as TypedAddress.Candidates
            assertEquals(listOf(true, false), typed.addresses.map { it.isHttps })
            val found = probe().find(typed.addresses) as ProbeResult.Found
            assertFalse(found.address.isHttps)
            assertEquals(plain.address, found.address)
        }
    }

    @Test
    fun `when nothing is found the most telling result is given`() = runBlocking {
        val router = server().apply { on("GET", "/api/client/info") { json(200, """{"hello":"world"}""") } }
        val gone = server().also { it.close() }
        assertTrue(probe().find(listOf(gone.address, router.address)) is ProbeResult.Incompatible)
        assertTrue(probe().find(listOf(gone.address)) is ProbeResult.Unreachable)
    }

    // --- certificates ---------------------------------------------------------------------------------------

    @Test
    fun `a self-signed certificate is not accepted, and is shown with its fingerprint and names`() = runBlocking {
        val held = selfSigned("localhost", "kima.home.arpa")
        val kima = server(held).apply { fixture("GET", "/api/client/info", "client.info") }
        val result = probe().check(kima.address) as ProbeResult.Untrusted
        assertFalse(result.changed)
        val shown = assertNotNull(result.certificate).let { result.certificate!! }
        assertEquals(ServerCertificate.sha256(held.certificate), shown.sha256)
        assertEquals(setOf("localhost", "kima.home.arpa"), shown.names.toSet())
        assertEquals(95, shown.fingerprint.length) // 32 bytes as AB:CD:…
        assertTrue("Nothing may be asked of a server that is not trusted yet", kima.requests.isEmpty())
    }

    @Test
    fun `an untrusted https address stops the search, http is not tried behind the person's back`() = runBlocking {
        val kima = server(selfSigned("localhost")).apply { fixture("GET", "/api/client/info", "client.info") }
        val plainTwin = ServerAddress.stored("http://${kima.server.hostName}:${kima.server.port}")!!
        assertTrue(probe().find(listOf(kima.address, plainTwin)) is ProbeResult.Untrusted)
    }

    @Test
    fun `once accepted, that certificate works for that server`() = runBlocking {
        val held = selfSigned("localhost")
        val kima = server(held).apply { fixture("GET", "/api/client/info", "client.info") }
        val pin = ServerCertificate.sha256(held.certificate)
        val found = probe().check(kima.address, pin) as ProbeResult.Found
        assertEquals(pin, found.pin)
        assertEquals(1, kima.requests.size)
    }

    @Test
    fun `an accepted certificate that carries another name still works, because it was accepted for this server`() = runBlocking {
        val held = selfSigned("nas.example.net")
        val kima = server(held).apply { fixture("GET", "/api/client/info", "client.info") }
        assertTrue(probe().check(kima.address) is ProbeResult.Untrusted)
        assertTrue(probe().check(kima.address, ServerCertificate.sha256(held.certificate)) is ProbeResult.Found)
    }

    @Test
    fun `a changed certificate stops the connection and is reported as changed`() = runBlocking {
        val before = selfSigned("localhost")
        val after = selfSigned("localhost")
        val kima = server(after).apply { fixture("GET", "/api/client/info", "client.info") }
        val result = probe().check(kima.address, ServerCertificate.sha256(before.certificate)) as ProbeResult.Untrusted
        assertTrue(result.changed)
        assertEquals(ServerCertificate.sha256(after.certificate), result.certificate?.sha256)
        assertTrue(kima.requests.isEmpty())
    }

    @Test
    fun `a pin opens nothing but its own certificate`() = runBlocking {
        val accepted = selfSigned("localhost")
        val impostor = server(selfSigned("localhost")).apply { fixture("GET", "/api/client/info", "client.info") }
        val connection = testConnections().open(impostor.address, pin = ServerCertificate.sha256(accepted.certificate))
        val result = attempt { connection.api.bootstrap() }
        assertTrue((result as Outcome.Failed).failure is Failure.Untrusted)
    }

    @Test
    fun `a certificate from an authority the phone trusts needs no question`() = runBlocking {
        val authority = HeldCertificate.Builder().certificateAuthority(0).commonName("Home CA").build()
        val held = HeldCertificate.Builder().signedBy(authority).addSubjectAlternativeName("localhost").build()
        val kima = server(held).apply { fixture("GET", "/api/client/info", "client.info") }
        // The phone's trust store, with the home authority installed by the user.
        val phone = HandshakeCertificates.Builder().addTrustedCertificate(authority.certificate).build()
        val base = ConnectionFactory.baseClient().newBuilder().sslSocketFactory(phone.sslSocketFactory(), phone.trustManager).build()
        assertTrue(probe(ConnectionFactory(base, testIdentity)).check(kima.address) is ProbeResult.Found)
    }

    @Test
    fun `a trusted authority's certificate for another name is refused until accepted`() = runBlocking {
        val authority = HeldCertificate.Builder().certificateAuthority(0).commonName("Home CA").build()
        val held = HeldCertificate.Builder().signedBy(authority).addSubjectAlternativeName("other.example.net").build()
        val kima = server(held).apply { fixture("GET", "/api/client/info", "client.info") }
        val phone = HandshakeCertificates.Builder().addTrustedCertificate(authority.certificate).build()
        val base = ConnectionFactory.baseClient().newBuilder().sslSocketFactory(phone.sslSocketFactory(), phone.trustManager).build()
        val connections = ConnectionFactory(base, testIdentity) { phone.trustManager }
        assertTrue(probe(connections).check(kima.address) is ProbeResult.Untrusted)
        assertTrue(probe(connections).check(kima.address, ServerCertificate.sha256(held.certificate)) is ProbeResult.Found)
    }

    // --- a name with more than one address ----------------------------------------------------------------

    /**
     * What a name with more than one address looks like when the server answers on one of them only:
     * [dead], which nothing answers on, then the server's own.
     */
    private fun deadThenLive(port: Int, dead: String): List<InetAddress> {
        val loopbacks = listOf(InetAddress.getByName("127.0.0.1"), InetAddress.getByName("::1"))
        val live = loopbacks.first { address -> runCatching { Socket().use { it.connect(InetSocketAddress(address, port), 2_000) } }.isSuccess }
        return listOf(InetAddress.getByName(dead), live).distinct()
    }

    /** Both ways a second address fails: the other family (IPv6 beside IPv4), and one that refuses. */
    private val deadAddresses = listOf("::1", "127.0.0.1", "127.0.0.2")

    @Test
    fun `a certificate that is not trusted is shown also when one of the name's addresses does not answer`() = runBlocking {
        for (dead in deadAddresses) {
            val held = selfSigned("localhost")
            val kima = server(held).apply { fixture("GET", "/api/client/info", "client.info") }
            val addresses = deadThenLive(kima.server.port, dead)
            val base = ConnectionFactory.baseClient().newBuilder().dns { addresses }.build()
            val probe = ServerProbe(testConnections(base), HandshakeCertificateReader(timeoutMillis = 5_000) { addresses })

            val result = probe.check(kima.address)
            assertTrue("The certificate is the news, not the address that does not answer ($addresses): $result", result is ProbeResult.Untrusted)
            assertEquals(ServerCertificate.sha256(held.certificate), (result as ProbeResult.Untrusted).certificate?.sha256)
            assertTrue(probe.check(kima.address, ServerCertificate.sha256(held.certificate)) is ProbeResult.Found)
        }
    }

    @Test
    fun `an address that does not answer, with an untrusted certificate behind it, is about trust`() {
        val untrusted = SSLHandshakeException("PKIX path building failed").apply { initCause(CertificateException("unable to find valid certification path")) }
        val refusedFirst = ConnectException("Failed to connect to localhost/[::1]:443").apply { addSuppressed(untrusted) }
        assertTrue(refusedFirst.isAboutTrust())
        assertTrue("Also when it arrives wrapped", ConnectException("Failed to connect").apply { initCause(refusedFirst) }.isAboutTrust())
        assertTrue(untrusted.isAboutTrust())
        assertFalse(ConnectException("Failed to connect").apply { addSuppressed(SocketTimeoutException("timeout")) }.isAboutTrust())
        assertFalse("A handshake that failed for another reason is not about who the server is", SSLHandshakeException("Remote host terminated the handshake").isAboutTrust())
    }

    @Test
    fun `reading a certificate sends the server nothing`() = runBlocking {
        val kima = server(selfSigned("localhost"))
        assertNotNull(HandshakeCertificateReader(5_000).read(kima.address))
        assertNull(kima.server.takeRequest(300, TimeUnit.MILLISECONDS))
        assertNull(HandshakeCertificateReader(5_000).read(ServerAddress.stored("http://localhost:1")!!))
    }
}
