package io.github.oxygengs.kimahub.player

import java.io.IOException
import java.net.UnknownHostException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The diagnosis a person copies out of the app must never say where their server is or how to get in. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlaybackLogTest {
    @Test
    fun `the server's name is taken out wherever it stands`() {
        val clean = PlaybackLog.scrub("Unable to resolve host \"music.example.org\": No address associated with hostname (MUSIC.example.org)", "music.example.org")
        assertFalse(clean, clean.contains("example", ignoreCase = true))
    }

    @Test
    fun `an address keeps its path and loses its host, its port and its query`() {
        val clean = PlaybackLog.scrub("GET https://music.example.org:8443/api/library/tracks/abc/stream?quality=high&ticket=s3cret failed", host = null)
        assertEquals("GET https://<server>/api/library/tracks/abc/stream failed", clean)
    }

    @Test
    fun `numeric addresses and device keys are taken out`() {
        val clean = PlaybackLog.scrub("failed to connect to /192.168.1.20 (port 3030) from /10.0.0.7 via [fe80::1c2d:3e4f:5a6b:7c8d] with kima_AbC-123_def", host = null)
        listOf("192.168", "10.0.0.7", "fe80", "kima_AbC").forEach { assertFalse("$it in: $clean", clean.contains(it)) }
        assertTrue(clean, clean.contains("<key>"))
    }

    @Test
    fun `a host named by an error is taken out even when no server is linked`() {
        val clean = PlaybackLog.describe(IOException("outer", UnknownHostException("Unable to resolve host \"nas.fritz.box\": No address associated with hostname")))
        assertFalse(clean, PlaybackLog.scrub(clean, host = null).contains("fritz"))
    }

    @Test
    fun `what is noted is scrubbed, stamped and kept to the last lines`() {
        var time = 3_723_004L
        val log = PlaybackLog(capacity = 3, now = { time }, serverHost = { "nas.home.example" })
        log.note("first")
        time += 1_000
        log.note("load: FAILED java.net.ConnectException: Failed to connect to nas.home.example/192.168.1.20:3030")
        log.note("third")
        log.note("fourth")
        val lines = log.text().lines()
        assertEquals(3, lines.size)
        assertEquals("01:02:04.004 load: FAILED java.net.ConnectException: Failed to connect to <server>/<address>:3030", lines.first())
        assertEquals("01:02:04.004 fourth", lines.last())
    }

    @Test
    fun `an error is told with what caused it`() {
        assertEquals("none", PlaybackLog.describe(null))
        assertEquals("java.io.IOException: outer <- java.lang.IllegalStateException: inner", PlaybackLog.describe(IOException("outer", IllegalStateException("inner"))))
    }
}
