package io.github.oxygengs.kimahub.player

import kotlinx.coroutines.flow.MutableStateFlow

/**
 * A speaker that plays for the account, as the media session shows it in place of this device's own
 * player, which is silent meanwhile.
 */
data class OnSpeaker(
    /** The track the speaker is on. Its place is shown only while the player here is on the same one. */
    val trackId: String?,
    /** What a play button shows as "pause": playing, or about to. */
    val sounding: Boolean,
    /** Sound comes out: the place moves on by the clock. */
    val playing: Boolean,
    /** Where the speaker was in its track at [atMillis], on the clock that counts since the device started. */
    val positionMillis: Long,
    val atMillis: Long,
    val durationMillis: Long,
    /** From 0 to [VOLUME_STEPS]; null until the speaker has said it. */
    val volume: Int?,
) {
    companion object {
        /** The steps of the speaker's volume, as the system's volume panel shows them: hundredths of the whole. */
        const val VOLUME_STEPS = 100
    }
}

/** What the media session passes on to the speaker: the buttons of a notification, a headset, a car, and the volume keys. */
interface SpeakerRemote {
    fun play()

    fun pause()

    fun next()

    fun previous()

    fun seekTo(positionMillis: Long)

    /** [level] from 0 to [OnSpeaker.VOLUME_STEPS]. */
    fun setVolume(level: Int)

    /** A volume key: [steps] up, or down when negative. Answers the level that is asked for; null when there is none to set. */
    fun stepVolume(steps: Int): Int?
}

/**
 * Where casting and the playback service meet. Casting says what the speaker does and takes its
 * buttons; the service shows that on its media session. Neither holds on to the other.
 */
class SpeakerLink {
    /** Null while no speaker plays that this device is the remote of. */
    val speaker = MutableStateFlow<OnSpeaker?>(null)

    @Volatile
    var remote: SpeakerRemote? = null
}
