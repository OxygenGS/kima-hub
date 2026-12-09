package io.github.oxygengs.kimahub.core.net

import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The three kinds of cover an answer can carry, and that the key goes to the linked server alone, in its header. */
class CoverReferenceTest {
    private val kima = FakeServer()
    private val elsewhere = FakeServer()
    private val connection = testConnections().open(kima.address, key = { "the-key" })

    @After
    fun close() {
        kima.close()
        elsewhere.close()
    }

    private fun fetch(reference: String) = connection.http.newCall(Request.Builder().url(connection.coverUrl(reference, 300)).build()).execute().close()

    @Test
    fun `what the server gives becomes a reference, and what is no picture becomes none`() {
        assertEquals("/podcasts/p1/cover", CoverReferences.of("/podcasts/p1/cover"))
        assertEquals("/audiobooks/b1/cover", CoverReferences.of(" /audiobooks/b1/cover "))
        assertEquals(CoverReferences.outside("https://img.example.org/a.jpg"), CoverReferences.of("https://img.example.org/a.jpg"))
        for (nothing in listOf(null, "", "  ", "/", "/podcasts", "//img.example.org/a.jpg", "/library/cover-art?url=x", "/podcasts/../auth/me", "/podcasts/%2e%2e/x", "/settings/all", "ftp://img.example.org/a", "javascript:alert(1)", "native:albums/a.png")) {
            assertNull("$nothing", CoverReferences.of(nothing))
        }
    }

    @Test
    fun `a path of the server is asked of the linked server, with the key in the header and not in the address`() {
        fetch("/podcasts/p1/cover")
        fetch("/audiobooks/b 1/cover")

        val first = kima.requests[0]
        assertEquals("/api/podcasts/p1/cover", first.url.encodedPath)
        assertEquals("the-key", first.headers["X-API-Key"])
        assertNull(first.url.query)
        assertEquals("One part of the path stays one part", "/api/audiobooks/b%201/cover", kima.requests[1].url.encodedPath)
        assertTrue(kima.requests.none { "the-key" in it.url.toString() })
    }

    @Test
    fun `a picture at its publisher is fetched there without the key`() {
        val picture = elsewhere.server.url("/covers/a.jpg").toString()

        fetch(CoverReferences.outside(picture))

        val request = elsewhere.requests.single()
        assertEquals("/covers/a.jpg", request.url.encodedPath)
        assertNull("The key is for the linked server only", request.headers["X-API-Key"])
        assertFalse("the-key" in request.url.toString())
        assertTrue(kima.requests.isEmpty())
    }

    @Test
    fun `a cover of the library is asked for as before, whatever it looks like`() {
        for (reference in listOf("native:albums/a.png", "https://img.example.org/album.jpg", "/placeholder.png", "/podcasts")) {
            val url = connection.coverUrl(reference, 300)
            assertEquals(reference, "/api/library/cover-art", url.encodedPath)
            assertEquals(reference, url.queryParameter("url"))
            assertEquals("320", url.queryParameter("size"))
        }
    }

    @Test
    fun `episodes and books are streamed from their own routes`() {
        assertEquals("/api/podcasts/p1/episodes/e1/stream", connection.episodeStreamUrl("p1", "e1").encodedPath)
        assertNull(connection.episodeStreamUrl("p1", "e1").query)
        assertEquals("/api/audiobooks/b1/stream?trackIndex=2", connection.bookStreamUrl("b1", 2).let { "${it.encodedPath}?${it.encodedQuery}" })
        assertNull("A book in one file names no file", connection.bookStreamUrl("b1", null).query)
        assertEquals("An id cannot leave its place in the path", "/api/audiobooks/..%2F..%2Fauth/stream", connection.bookStreamUrl("../../auth", null).encodedPath)
    }
}
