package io.github.oxygengs.kimahub.core.updates

import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.SocketEffect
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** The one request the app makes to GitHub: what it carries, and what it makes of every kind of answer. */
class ReleaseFeedTest {
    private val github = MockWebServer()
    private lateinit var feed: ReleaseFeed

    @Before
    fun start() {
        github.start()
        feed = ReleaseFeed("KimaHub-Android/0.6.0-beta.1", github.url("/repos/OxygenGS/kima-hub/releases?per_page=50"))
    }

    @After
    fun stop() = github.close()

    private fun answer(body: String, code: Int = 200) =
        github.enqueue(MockResponse.Builder().code(code).addHeader("Content-Type", "application/json; charset=utf-8").body(body).build())

    private fun ask(current: String = "0.6.0-beta.1") = runBlocking { feed.ask(current) }

    private val newer = """[{"tag_name":"v1.48.0","draft":false,"prerelease":false},{"tag_name":"android-v0.6.0-beta.2","draft":false,"prerelease":true,"html_url":"https://elsewhere.example/"}]"""

    @Test
    fun `the address asked is GitHub's list of this repository's releases`() {
        assertEquals("https://api.github.com/repos/OxygenGS/kima-hub/releases?per_page=50", ReleaseFeed.RELEASES.toString())
    }

    @Test
    fun `a newer release is found`() {
        answer(newer)
        assertEquals(ReleaseAnswer.Read(AvailableUpdate.of("0.6.0-beta.2", "0.6.0-beta.1")), ask())
        answer(newer)
        // The address in the answer plays no part: the page is the one made from the version.
        assertEquals("https://github.com/OxygenGS/kima-hub/releases/tag/android-v0.6.0-beta.2", (ask() as? ReleaseAnswer.Read)?.update?.page)
    }

    @Test
    fun `nothing newer is an answer too`() {
        answer(newer)
        assertEquals(ReleaseAnswer.Read(null), ask("0.6.0-beta.2"))
        answer("[]")
        assertEquals(ReleaseAnswer.Read(null), ask())
    }

    @Test
    fun `the request says which app asks and nothing about the person or a server`() {
        answer("[]")
        ask()
        val request = github.takeRequest(5, TimeUnit.SECONDS)!!
        assertEquals("GET", request.method)
        assertEquals("/repos/OxygenGS/kima-hub/releases", request.url.encodedPath)
        assertEquals("per_page=50", request.url.encodedQuery)
        assertEquals("KimaHub-Android/0.6.0-beta.1", request.headers["User-Agent"])
        assertEquals("application/vnd.github+json", request.headers["Accept"])
        // Everything that is sent, by name: what OkHttp needs for the connection, and the two lines above.
        val sent = request.headers.names().map { it.lowercase() }.toSet()
        assertEquals(setOf("host", "connection", "accept-encoding", "user-agent", "accept"), sent)
        listOf("X-API-Key", "X-Kima-Client", "Authorization", "Cookie", "Referer", "Origin").forEach { assertNull(it, request.headers[it]) }
        assertEquals(0L, request.bodySize)
    }

    @Test
    fun `a cookie that is offered is not kept`() {
        github.enqueue(MockResponse.Builder().code(200).addHeader("Set-Cookie", "seen=1; Path=/").body("[]").build())
        answer("[]")
        ask()
        ask()
        github.takeRequest(5, TimeUnit.SECONDS)
        assertNull(github.takeRequest(5, TimeUnit.SECONDS)!!.headers["Cookie"])
    }

    @Test
    fun `an answer that is not a list of releases is a failure`() {
        listOf("", "not json", "{", "[", "[{", "{}", "null", "7", """{"message":"API rate limit exceeded"}""", "<html><body>Sign in to the Wi-Fi</body></html>", "[".repeat(100_000), "\u0000\u0001\u0002").forEach { body ->
            answer(body)
            assertEquals(body.take(40), ReleaseAnswer.Failed, ask())
        }
    }

    @Test
    fun `any status but a plain 200 is a failure, whatever comes with it`() {
        listOf(201, 204, 301, 302, 304, 400, 401, 403, 404, 429, 500, 502, 503).forEach { code ->
            answer(newer, code)
            assertEquals("status $code", ReleaseAnswer.Failed, ask())
        }
    }

    @Test
    fun `a redirect is not followed`() {
        val elsewhere = MockWebServer().also { it.start() }
        try {
            github.enqueue(MockResponse.Builder().code(302).addHeader("Location", elsewhere.url("/releases").toString()).build())
            assertEquals(ReleaseAnswer.Failed, ask())
            assertEquals(0, elsewhere.requestCount)
        } finally {
            elsewhere.close()
        }
    }

    @Test
    fun `an answer that is too long is not read`() {
        val filler = """{"tag_name":"v1.0.0","body":"${"x".repeat(1024)}"},"""
        val entries = (ReleaseFeed.LIMIT_BYTES / filler.length).toInt() + 2
        val long = "[" + filler.repeat(entries) + """{"tag_name":"android-v9.0.0"}]"""
        assertTrue(long.length > ReleaseFeed.LIMIT_BYTES)
        // Its length announced.
        answer(long)
        assertEquals(ReleaseAnswer.Failed, ask())
        // Its length not announced: it is found out while reading.
        github.enqueue(MockResponse.Builder().code(200).chunkedBody(Buffer().writeUtf8(long), 64 * 1024).build())
        assertEquals(ReleaseAnswer.Failed, ask())
        // The same list, short enough, is read.
        val short = "[" + filler.repeat(100) + """{"tag_name":"android-v9.0.0"}]"""
        github.enqueue(MockResponse.Builder().code(200).chunkedBody(Buffer().writeUtf8(short), 64 * 1024).build())
        assertEquals(ReleaseAnswer.Read(AvailableUpdate.of("9.0.0", "0.6.0-beta.1")), ask())
    }

    @Test
    fun `a connection that breaks is a failure`() {
        github.enqueue(MockResponse.Builder().onRequestStart(SocketEffect.CloseSocket()).build())
        assertEquals(ReleaseAnswer.Failed, ask())
        github.enqueue(MockResponse.Builder().code(200).body(newer).onResponseBody(SocketEffect.CloseSocket()).build())
        assertEquals(ReleaseAnswer.Failed, ask())
    }

    @Test
    fun `a server that is not there is a failure`() {
        github.close()
        assertEquals(ReleaseAnswer.Failed, ask())
    }
}
