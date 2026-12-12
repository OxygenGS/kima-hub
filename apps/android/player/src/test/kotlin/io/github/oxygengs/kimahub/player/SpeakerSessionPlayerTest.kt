package io.github.oxygengs.kimahub.player

import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.DeviceInfo
import androidx.media3.common.Player
import androidx.media3.common.SimpleBasePlayer
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/**
 * What the media session sees of the player while a speaker plays for the account: the notification
 * said "paused" at a place that stood still, and the volume keys set the device's own volume.
 */
@RunWith(RobolectricTestRunner::class)
class SpeakerSessionPlayerTest {
    private val tracks = listOf("t1", "t2", "t3").map { QueueTrack(id = it, title = "Song $it", artistName = "Artist") }

    /** This device's own player: it notes what it is asked, and does it. */
    private class Own(private val queue: List<QueueTrack>) : SimpleBasePlayer(Looper.getMainLooper()) {
        val asked = mutableListOf<String>()
        var playing = false
        var index = 0
        var position = 0L

        fun invalidate() = invalidateState()

        override fun getState(): State = State.Builder()
            .setAvailableCommands(Player.Commands.Builder().addAllCommands().build())
            .setPlaylist(ImmutableList.copyOf(queue.mapIndexed { at, track -> MediaItemData.Builder(at.toLong()).setMediaItem(track.toMediaItem()).build() }))
            .setCurrentMediaItemIndex(index)
            .setContentPositionMs(position)
            .setPlayWhenReady(playing, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
            .setPlaybackState(Player.STATE_READY)
            .build()

        override fun handleSetPlayWhenReady(playWhenReady: Boolean): ListenableFuture<*> {
            asked += if (playWhenReady) "play" else "pause"
            playing = playWhenReady
            return Futures.immediateVoidFuture()
        }

        override fun handleSeek(mediaItemIndex: Int, positionMs: Long, seekCommand: Int): ListenableFuture<*> {
            asked += "seek $mediaItemIndex $positionMs"
            if (mediaItemIndex != C.INDEX_UNSET) index = mediaItemIndex
            position = if (positionMs == C.TIME_UNSET) 0 else positionMs
            return Futures.immediateVoidFuture()
        }
    }

    private class Remote : SpeakerRemote {
        val asked = mutableListOf<String>()
        var level = 8

        override fun play() { asked += "play" }

        override fun pause() { asked += "pause" }

        override fun next() { asked += "next" }

        override fun previous() { asked += "previous" }

        override fun seekTo(positionMillis: Long) { asked += "seek $positionMillis" }

        override fun setVolume(level: Int) {
            asked += "volume $level"
            this.level = level
        }

        override fun stepVolume(steps: Int): Int {
            level += steps
            asked += "step $steps"
            return level
        }
    }

    /** What a listener is handed, which is what the session shows: it does not ask the player. */
    private class Told : Player.Listener {
        val said = mutableListOf<String>()

        override fun onIsPlayingChanged(isPlaying: Boolean) { said += "playing $isPlaying" }

        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) { said += "play when ready $playWhenReady" }

        override fun onPlaybackStateChanged(playbackState: Int) { said += "state $playbackState" }

        override fun onDeviceInfoChanged(deviceInfo: DeviceInfo) { said += "device ${deviceInfo.playbackType} up to ${deviceInfo.maxVolume}" }

        override fun onDeviceVolumeChanged(volume: Int, muted: Boolean) { said += "volume $volume" }

        override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) { said += "place ${newPosition.positionMs}" }
    }

    private val own = Own(tracks)
    private val remote = Remote()
    private val told = Told()
    private var now = 1_000L
    private var ownScreens = false
    private val seen = SpeakerSessionPlayer(own, remote = { remote }, fromOwnScreens = { ownScreens }, clock = { now }).also { it.addListener(told) }

    private fun settle() = shadowOf(Looper.getMainLooper()).idle()

    private fun speaker(track: String = "t1", playing: Boolean = true, position: Long = 16_000, volume: Int? = 8) =
        OnSpeaker(trackId = track, sounding = playing, playing = playing, positionMillis = position, atMillis = now, durationMillis = 242_000, volume = volume)

    @Test
    fun `without a speaker the session sees the player as it is`() {
        own.position = 5_000
        own.invalidate()
        settle()

        assertFalse(seen.playWhenReady)
        assertFalse(seen.isPlaying)
        assertEquals(5_000, seen.currentPosition)
        assertEquals(DeviceInfo.PLAYBACK_TYPE_LOCAL, seen.deviceInfo.playbackType)

        seen.play()
        settle()
        assertEquals(listOf("play"), own.asked)
        assertTrue(seen.isPlaying)
        assertEquals(emptyList<String>(), remote.asked)
        assertTrue("playing true" in told.said)
    }

    @Test
    fun `while a speaker plays the session plays too, at the speaker's place, which moves on by the clock`() {
        seen.show(speaker())
        settle()

        assertTrue(seen.playWhenReady)
        assertTrue(seen.isPlaying)
        assertEquals(Player.STATE_READY, seen.playbackState)
        assertEquals(16_000, seen.currentPosition)
        now += 5_000
        assertEquals(21_000, seen.currentPosition)
        assertEquals("The length is the speaker's while the player here has not read the file", 242_000, seen.duration)
        assertTrue("play when ready true" in told.said)
        assertTrue("playing true" in told.said)
        assertTrue("place 16000" in told.said)
        assertEquals("This device's own player was left alone", emptyList<String>(), own.asked)

        // Paused on the speaker: the place stands still.
        seen.show(speaker(playing = false, position = 21_000))
        now += 60_000
        assertFalse(seen.playWhenReady)
        assertEquals(21_000, seen.currentPosition)
        assertEquals("playing false", told.said.last { it.startsWith("playing") })

        // The cast is over: the player here is what is seen again.
        seen.show(null)
        settle()
        assertFalse(seen.isPlaying)
        assertEquals(0, seen.currentPosition)
        assertEquals(DeviceInfo.PLAYBACK_TYPE_LOCAL, seen.deviceInfo.playbackType)
    }

    @Test
    fun `a speaker that is about to play shows as loading, and its place waits`() {
        seen.show(OnSpeaker("t1", sounding = true, playing = false, positionMillis = 0, atMillis = now, durationMillis = 242_000, volume = 8))
        now += 3_000

        assertTrue(seen.playWhenReady)
        assertFalse(seen.isPlaying)
        assertEquals(Player.STATE_BUFFERING, seen.playbackState)
        assertEquals(0, seen.currentPosition)
    }

    @Test
    fun `the session plays somewhere else than on the device, with the speaker's volume, and the volume keys are the speaker's`() {
        seen.show(speaker(volume = 8))

        assertEquals(DeviceInfo.PLAYBACK_TYPE_REMOTE, seen.deviceInfo.playbackType)
        assertEquals(OnSpeaker.VOLUME_STEPS, seen.deviceInfo.maxVolume)
        assertEquals(8, seen.deviceVolume)
        assertTrue(seen.isCommandAvailable(Player.COMMAND_ADJUST_DEVICE_VOLUME_WITH_FLAGS))
        assertTrue(seen.isCommandAvailable(Player.COMMAND_SET_DEVICE_VOLUME_WITH_FLAGS))
        assertTrue("device ${DeviceInfo.PLAYBACK_TYPE_REMOTE} up to ${OnSpeaker.VOLUME_STEPS}" in told.said)
        assertTrue("volume 8" in told.said)

        // A press shows at once, before the speaker has answered.
        seen.increaseDeviceVolume(0)
        assertEquals(9, seen.deviceVolume)
        assertEquals("volume 9", told.said.last())
        seen.decreaseDeviceVolume(0)
        seen.decreaseDeviceVolume(0)
        assertEquals(7, seen.deviceVolume)
        // The slider of the volume panel.
        seen.setDeviceVolume(15, 0)
        assertEquals(15, seen.deviceVolume)
        assertEquals(listOf("step 1", "step -1", "step -1", "volume 15"), remote.asked)

        // The app's own screens are no exception: the device's own volume is not what is heard.
        ownScreens = true
        seen.increaseDeviceVolume(0)
        assertEquals("step 1", remote.asked.last())
    }

    @Test
    fun `a speaker that has not said its volume leaves the volume keys to the device`() {
        seen.show(speaker(volume = null))

        assertEquals(DeviceInfo.PLAYBACK_TYPE_LOCAL, seen.deviceInfo.playbackType)
        assertTrue(seen.isPlaying)
    }

    @Test
    fun `buttons outside the app go to the speaker`() {
        seen.show(speaker())

        seen.pause()
        seen.play()
        seen.playWhenReady = false
        seen.seekToNext()
        seen.seekToNextMediaItem()
        seen.seekToPrevious()
        seen.seekTo(30_000)
        seen.seekTo(0, 45_000)
        seen.stop()
        settle()

        assertEquals(listOf("pause", "play", "pause", "next", "next", "previous", "seek 30000", "seek 45000", "pause"), remote.asked)
        assertEquals("This device's own player was left alone", emptyList<String>(), own.asked)
    }

    @Test
    fun `what the app's own screens ask reaches the player itself, also while a speaker plays`() {
        seen.show(speaker())
        ownScreens = true

        seen.seekTo(2, 0)
        seen.play()
        settle()

        assertEquals(listOf("seek 2 0", "play"), own.asked)
        assertEquals(emptyList<String>(), remote.asked)
        // Started here, it is this device's own player that is seen until casting has silenced it again.
        assertTrue(seen.isPlaying)
        assertEquals(0, seen.currentPosition)
    }

    @Test
    fun `this device's own player falling silent for the speaker is not told as a pause`() {
        ownScreens = true
        seen.play()
        settle()
        seen.show(speaker())
        told.said.clear()

        // Casting pauses the player here once the speaker has the queue.
        seen.pause()
        settle()

        assertEquals(listOf("play", "pause"), own.asked)
        assertTrue(seen.isPlaying)
        assertEquals(16_000, seen.currentPosition)
        assertTrue("The place is the speaker's from here on: ${told.said}", "place 16000" in told.said)
        assertFalse("Told: ${told.said}", "playing false" in told.said)
        assertFalse("Told: ${told.said}", "play when ready false" in told.said)
    }

    @Test
    fun `the player here goes along to the speaker's next track, silently, and shows its place there`() {
        seen.show(speaker(track = "t1", position = 240_000))
        own.asked.clear()

        seen.show(speaker(track = "t2", position = 1_000))
        settle()

        assertEquals(listOf("seek 1 0"), own.asked)
        assertEquals("t2", seen.currentMediaItem?.mediaId)
        assertEquals(1_000, seen.currentPosition)
        assertFalse(own.playing)
    }

    @Test
    fun `a track the queue here does not have leaves the player where it is, and only the place is its own`() {
        own.position = 7_000
        own.invalidate()
        seen.show(speaker(track = "elsewhere", position = 90_000))
        settle()

        assertEquals(emptyList<String>(), own.asked)
        assertTrue(seen.isPlaying)
        assertEquals(7_000, seen.currentPosition)
    }

    @Test
    fun `a place picked on the speaker is told, a place that was played to is not`() {
        seen.show(speaker(position = 16_000))
        told.said.clear()

        now += 2_000
        seen.show(speaker(position = 18_200))
        assertEquals(emptyList<String>(), told.said.filter { it.startsWith("place") })

        now += 2_000
        seen.show(speaker(position = 120_000))
        assertEquals(listOf("place 120000"), told.said.filter { it.startsWith("place") })
    }
}
