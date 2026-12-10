package io.github.oxygengs.kimahub.core.model

/** A speaker or a TV the server can play on. [id] is only good for a while: the list is read again, not kept. */
data class Speaker(
    val id: String,
    val name: String,
    /** Added by an administrator by its address; otherwise found on the network. */
    val added: Boolean = false,
    val model: String? = null,
)

enum class CastState {
    Connecting, Buffering, Playing, Paused,

    /** The speaker has nothing more to play: the queue ran out, or a song failed. */
    Idle,

    /** Nothing is being cast. */
    Ended;

    companion object {
        /** A state this app does not know is one in which the speaker is busy. */
        fun fromWire(wire: String): CastState = when (wire) {
            "CONNECTING" -> Connecting
            "BUFFERING" -> Buffering
            "PLAYING" -> Playing
            "PAUSED" -> Paused
            "IDLE" -> Idle
            "ENDED" -> Ended
            else -> Buffering
        }
    }
}

data class CastTrack(
    val id: String,
    val title: String,
    val artist: String = "",
    val album: String = "",
    val durationSeconds: Double = 0.0,
    /** A cover reference, as an album carries it. */
    val cover: String? = null,
)

/** What the server is casting for the account, at the moment it answered. */
data class CastStatus(
    val active: Boolean = false,
    val speakerId: String? = null,
    val speakerName: String? = null,
    val state: CastState = CastState.Ended,
    /** The place in the queue the speaker was given, which may be shorter than the one that was sent. */
    val index: Int = 0,
    val queueLength: Int = 0,
    val track: CastTrack? = null,
    val positionSeconds: Double = 0.0,
    /** From 0 to 1; null until the speaker has said it. */
    val volume: Double? = null,
    val muted: Boolean = false,
    /** Nothing is cast any more because the speaker ended it: stopped there, or taken by someone else. */
    val endedBySpeaker: Boolean = false,
) {
    /** What a play button shows as "pause". */
    val sounding: Boolean get() = active && (state == CastState.Playing || state == CastState.Buffering || state == CastState.Connecting)

    val hasNext: Boolean get() = active && index + 1 < queueLength

    /** The speaker played the queue to its end and waits: there is nothing left to steer. */
    val finished: Boolean get() = active && state == CastState.Idle

    /**
     * Where the track is [elapsedMillis] after this answer: a speaker that plays moves on by the clock,
     * and never past the end of the track.
     */
    fun positionAfter(elapsedMillis: Long): Double {
        val moved = if (state == CastState.Playing) positionSeconds + elapsedMillis.coerceAtLeast(0) / 1000.0 else positionSeconds
        val length = track?.durationSeconds ?: 0.0
        return if (length > 0) moved.coerceAtMost(length) else moved
    }
}

/** Why the server refused something about casting, by the code it names. */
enum class CastRefusal {
    /** The speaker's id is unknown or too old: the list is to be read again. */
    SpeakerGone,

    /** None of the tracks can be played on a speaker. */
    NothingCastable,

    /** The speaker answered and said no, most often because it cannot fetch the music from the server's address. */
    SpeakerRefused,

    /** The speaker did not answer. */
    SpeakerUnreachable,

    /** A command, but nothing is being cast (any more). */
    NotCasting,

    /** The speaker did not carry out the command; the session goes on. */
    CommandFailed,

    /** The request itself was not accepted, or the reason is one this app does not know. */
    Other;

    companion object {
        fun fromCode(code: String?): CastRefusal = when (code) {
            "CAST_DEVICE_NOT_FOUND" -> SpeakerGone
            "CAST_NOTHING_CASTABLE" -> NothingCastable
            "CAST_SPEAKER_REFUSED" -> SpeakerRefused
            "CAST_UNREACHABLE" -> SpeakerUnreachable
            "CAST_NOT_ACTIVE" -> NotCasting
            "CAST_COMMAND_FAILED" -> CommandFailed
            else -> Other
        }
    }
}
