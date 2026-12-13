package io.github.oxygengs.kimahub.player

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowPowerManager

/** A locked device has to stay awake while a speaker plays, or its volume keys do not reach the speaker. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AwakeForSpeakerTest {
    private val awake = AwakeForSpeaker(ApplicationProvider.getApplicationContext<Context>())
    private val lock get() = ShadowPowerManager.getLatestWakeLock()

    private fun speaker(sounding: Boolean, at: Long = 0) =
        OnSpeaker(trackId = "a", sounding = sounding, playing = sounding, positionMillis = 0, atMillis = at, durationMillis = 200_000, volume = 40)

    @Test
    fun `the device is kept awake while the speaker plays, and no longer when it is paused`() {
        awake.show(speaker(sounding = true))
        assertTrue(lock.isHeld)

        awake.show(speaker(sounding = false))
        assertFalse(lock.isHeld)
    }

    @Test
    fun `hearing from the speaker again does not hold the device twice`() {
        awake.show(speaker(sounding = true))
        awake.show(speaker(sounding = true, at = 5_000))
        awake.show(null)
        assertFalse(lock.isHeld)
    }

    @Test
    fun `nothing is held when no speaker plays, and letting go twice does no harm`() {
        awake.show(null)
        awake.release()
        awake.show(speaker(sounding = true))
        awake.release()
        awake.release()
        assertFalse(lock.isHeld)
        assertEquals(10 * 60_000L, AwakeForSpeaker.HOLD_MILLIS)
    }
}
