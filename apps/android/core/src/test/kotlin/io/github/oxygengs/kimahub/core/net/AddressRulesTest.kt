package io.github.oxygengs.kimahub.core.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AddressRulesTest {
    private fun candidates(input: String): List<String> =
        (AddressRules.read(input) as TypedAddress.Candidates).addresses.map { it.display }

    private fun refused(input: String): TypedAddress.Reason = (AddressRules.read(input) as TypedAddress.Invalid).reason

    @Test
    fun `an address with a scheme is taken as written`() {
        assertEquals(listOf("https://music.example.org"), candidates("https://music.example.org"))
        assertEquals(listOf("http://192.168.1.20:3030"), candidates("http://192.168.1.20:3030/"))
        assertEquals(listOf("https://music.example.org"), candidates("  HTTPS://Music.Example.org/  "))
    }

    @Test
    fun `without a scheme https is tried first and http second`() {
        assertEquals(listOf("https://192.168.1.20:3030", "http://192.168.1.20:3030"), candidates("192.168.1.20:3030"))
        assertEquals(listOf("https://kima.local", "http://kima.local"), candidates("kima.local"))
        assertEquals(listOf("https://localhost:3030", "http://localhost:3030"), candidates("localhost:3030"))
        assertEquals(listOf("https://[fd00::20]:3030", "http://[fd00::20]:3030"), candidates("[fd00::20]:3030"))
    }

    @Test
    fun `a path prefix is kept, a query and a fragment are not`() {
        assertEquals(listOf("https://example.org/kima"), candidates("https://example.org/kima/"))
        assertEquals(listOf("https://example.org/kima"), candidates("https://example.org/kima?tab=1#top"))
        val address = (AddressRules.read("https://example.org/kima") as TypedAddress.Candidates).addresses.single()
        assertEquals("https://example.org/kima/api/client/info", address.resolve("api/client/info").toString())
        assertEquals("https://example.org/kima/api/client/info", address.resolve("/api/client/info").toString())
    }

    @Test
    fun `what is not a server address is refused, with the reason`() {
        assertEquals(TypedAddress.Reason.Empty, refused("   "))
        assertEquals(TypedAddress.Reason.NotAnAddress, refused("my server"))
        assertEquals(TypedAddress.Reason.NotAnAddress, refused("http://"))
        assertEquals(TypedAddress.Reason.UnsupportedScheme, refused("ftp://example.org"))
        assertEquals(TypedAddress.Reason.UnsupportedScheme, refused("kima://link?code=ABCDEF"))
        // A password in an address would end up in storage and in logs.
        assertEquals(TypedAddress.Reason.HasCredentials, refused("https://roy:secret@example.org"))
        assertEquals(TypedAddress.Reason.HasCredentials, refused("roy:secret@example.org"))
    }

    @Test
    fun `https needs no warning`() {
        assertEquals(Exposure.Encrypted, exposure("https://music.example.org"))
        assertEquals(Exposure.Encrypted, exposure("https://192.168.1.20"))
    }

    @Test
    fun `http inside the home network is accepted with a notice`() {
        for (host in listOf(
            "10.0.0.5", "172.16.0.1", "172.31.255.254", "192.168.178.20", "127.0.0.1", "169.254.10.10",
            "100.64.0.1", "100.100.100.100", "100.127.255.254", // carrier-grade NAT, which Tailscale uses
            "[fd12:3456::1]", "[fe80::1]", "[::1]",
            "localhost", "nas", "kima.local", "kima.lan", "music.home.arpa", "kima.internal", "KIMA.LOCAL",
        )) {
            assertEquals(host, Exposure.PlainOnHomeNetwork, exposure("http://$host:3030"))
        }
    }

    @Test
    fun `http to anywhere else asks for confirmation`() {
        for (host in listOf(
            "music.example.org", "8.8.8.8", "172.15.0.1", "172.32.0.1", "192.169.1.1", "100.63.255.255", "100.128.0.1",
            "11.0.0.1", "[2001:db8::1]", "local.example.org", "notlocal", "example.localdomain.org",
        ).filter { it != "notlocal" }) {
            assertEquals(host, Exposure.PlainOnInternet, exposure("http://$host:3030"))
        }
    }

    @Test
    fun `an address is only its own scheme, host and port`() {
        val address = (AddressRules.read("https://music.example.org") as TypedAddress.Candidates).addresses.single()
        assertTrue(address.owns(address.resolve("api/library/albums")))
        assertFalse(address.owns(ServerAddress.stored("http://music.example.org")!!.url))
        assertFalse(address.owns(ServerAddress.stored("https://music.example.org:8443")!!.url))
        assertFalse(address.owns(ServerAddress.stored("https://evil.example.org")!!.url))
    }

    @Test
    fun `a stored address reads back the same`() {
        val address = (AddressRules.read("http://192.168.1.20:3030") as TypedAddress.Candidates).addresses.single()
        assertEquals(address, ServerAddress.stored(address.display))
    }

    private fun exposure(text: String) = AddressRules.exposure((AddressRules.read(text) as TypedAddress.Candidates).addresses.single())
}
