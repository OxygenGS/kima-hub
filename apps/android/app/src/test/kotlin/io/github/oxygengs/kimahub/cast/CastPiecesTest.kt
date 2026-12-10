package io.github.oxygengs.kimahub.cast

import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.core.model.CastStatus
import io.github.oxygengs.kimahub.core.model.CastTrack
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.player.Repeat
import io.github.oxygengs.kimahub.ui.player.over
import java.net.InetAddress
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Small parts of casting that stand on their own. */
class CastPiecesTest {
    // --- What the server is told about where this device is ---

    @Test
    fun `only an address of a home network is named to the server`() {
        fun named(address: String) = WifiAddress.homeAddress(InetAddress.getByName(address))
        assertEquals("192.168.1.10", named("192.168.1.10"))
        assertEquals("10.0.0.7", named("10.0.0.7"))
        assertEquals("172.16.4.2", named("172.16.4.2"))
        assertNull("An address on the internet", named("8.8.8.8"))
        assertNull("An address a provider shares between customers", named("100.64.3.4"))
        assertNull("An address a device gave itself", named("169.254.10.10"))
        assertNull("This device itself", named("127.0.0.1"))
        assertNull("IPv6, which the server does not look at", named("fd00::1"))
        assertNull(named("2001:db8::1"))
    }

    // --- The player's screens while a speaker plays ---

    private val own = PlayerState(
        connected = true,
        queue = listOf("a", "b", "c", "b").map { QueueTrack(id = it, title = "Song $it", durationSeconds = 100) },
        index = 0, isPlaying = false, durationMillis = 100_000, shuffle = true, repeat = Repeat.All, hasPrevious = false, hasNext = true, failed = true,
    )

    private fun casting(status: CastStatus) = Casting("s", "Kitchen", status, heardAtMillis = 0)

    @Test
    fun `the screens show the speaker's track, and whether the speaker plays`() {
        val shown = casting(CastStatus(active = true, speakerId = "s", state = CastState.Playing, index = 1, queueLength = 3, track = CastTrack("b", "Song b", durationSeconds = 187.5))).over(own)
        assertEquals("The nearest of the two entries of that track", 1, shown.index)
        assertEquals("b", shown.current?.id)
        assertTrue(shown.isPlaying)
        assertFalse(shown.isLoading)
        assertEquals(187_500L, shown.durationMillis)
        assertTrue(shown.hasNext && shown.hasPrevious)
        assertFalse("A track that failed here says nothing about the speaker", shown.failed)
        assertEquals("The queue itself is this device's own", own.queue, shown.queue)
    }

    @Test
    fun `a speaker that loads shows as busy, one that is paused as paused, and the last track has no next`() {
        val track = CastTrack("c", "Song c", durationSeconds = 100.0)
        val loading = casting(CastStatus(active = true, speakerId = "s", state = CastState.Buffering, index = 2, queueLength = 3, track = track)).over(own)
        assertTrue(loading.isLoading && loading.isPlaying)
        assertFalse(loading.hasNext)
        assertEquals(2, loading.index)

        val paused = casting(CastStatus(active = true, speakerId = "s", state = CastState.Paused, index = 0, queueLength = 3, track = track)).over(own)
        assertFalse(paused.isPlaying || paused.isLoading)
        assertTrue(paused.hasNext)
    }

    @Test
    fun `a track the queue here does not have leaves the queue where it is`() {
        val shown = casting(CastStatus(active = true, speakerId = "s", state = CastState.Playing, queueLength = 1, track = CastTrack("elsewhere", "Other", durationSeconds = 0.0))).over(own)
        assertEquals(0, shown.index)
        assertEquals("A length the speaker does not know leaves the one known here", 100_000L, shown.durationMillis)
        assertTrue(shown.isPlaying)
    }
}
