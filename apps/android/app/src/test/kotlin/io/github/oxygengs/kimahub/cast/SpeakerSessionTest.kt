package io.github.oxygengs.kimahub.cast

import io.github.oxygengs.kimahub.cast.SpeakerSession.Companion.onSpeaker
import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.core.model.CastStatus
import io.github.oxygengs.kimahub.core.model.CastTrack
import io.github.oxygengs.kimahub.player.OnSpeaker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** What the media session is told of a speaker that plays. */
class SpeakerSessionTest {
    private val track = CastTrack(id = "t2", title = "Song", durationSeconds = 242.0)

    private fun casting(state: CastState, volume: Double? = 0.4) =
        Casting("speaker-1", "Kitchen", CastStatus(active = true, speakerId = "speaker-1", state = state, track = track, positionSeconds = 16.5, volume = volume), heardAtMillis = 9_000)

    @Test
    fun `a speaker that plays is shown playing, at its place and with its volume in steps`() {
        assertEquals(
            OnSpeaker(trackId = "t2", sounding = true, playing = true, positionMillis = 16_500, atMillis = 9_000, durationMillis = 242_000, volume = 40),
            casting(CastState.Playing).onSpeaker(0.4),
        )
    }

    @Test
    fun `a speaker that is loading shows "pause" and does not move, one that is paused shows "play"`() {
        val loading = casting(CastState.Buffering).onSpeaker(0.4)
        assertEquals(true to false, loading.sounding to loading.playing)
        val paused = casting(CastState.Paused).onSpeaker(0.4)
        assertEquals(false to false, paused.sounding to paused.playing)
    }

    @Test
    fun `the volume is the one that is being set, and none while the speaker has not said it`() {
        assertEquals(55, casting(CastState.Playing).onSpeaker(0.55).volume)
        assertNull(casting(CastState.Playing, volume = null).onSpeaker(null).volume)
        assertEquals(listOf(0, 3, 100, 100), listOf(0.0, 0.03, 1.0, 1.4).map(SpeakerSession::steps))
    }
}
