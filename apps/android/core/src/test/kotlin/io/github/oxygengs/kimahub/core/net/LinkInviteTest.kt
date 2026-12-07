package io.github.oxygengs.kimahub.core.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LinkInviteTest {
    @Test
    fun `reads the web app's QR code`() {
        assertEquals(
            LinkInvite(server = "http://192.168.1.20:3030", code = "ABC234"),
            LinkInvite.parse("kima://link?code=ABC234&server=http%3A%2F%2F192.168.1.20%3A3030"),
        )
    }

    @Test
    fun `reads the Open in the app link`() {
        assertEquals(
            LinkInvite(server = "https://music.example.org", code = "XYZ789"),
            LinkInvite.parse("kimahub://link?server=https%3A%2F%2Fmusic.example.org&code=XYZ789"),
        )
    }

    @Test
    fun `tolerates a lowercase code and extra parameters`() {
        assertEquals("ABC234", LinkInvite.parse("kimahub://link?code=abc234&server=https%3A%2F%2Fa.example&utm=x")?.code)
    }

    @Test
    fun `anything else is not an invite`() {
        for (text in listOf(
            "", "https://music.example.org", "kima://link", "kima://link?code=ABC234", "kima://link?server=https%3A%2F%2Fa.example",
            "kima://other?code=ABC234&server=https%3A%2F%2Fa.example", "kima://link?code=ABC&server=https%3A%2F%2Fa.example",
            "kima://link?code=ABC10O&server=https%3A%2F%2Fa.example", "WIFI:S:home;T:WPA;P:secret;;", "not a uri at all %%%",
        )) {
            assertNull(text, LinkInvite.parse(text))
        }
    }

    @Test
    fun `a code keeps only what the server can have issued`() {
        assertEquals("ABC234", LinkCode.clean(" abc-234 "))
        assertNull(LinkCode.clean("ABC23"))
        assertNull(LinkCode.clean("ABC2345"))
        assertNull(LinkCode.clean("ABCO23")) // O is never issued: it reads as 0
        assertEquals("ABC2", LinkCode.typed("a b-c 2!"))
        assertEquals("ABC234", LinkCode.typed("abc234xyz"))
    }
}
