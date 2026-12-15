package io.github.oxygengs.kimahub.core.contract

import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.core.model.CastStatus
import io.github.oxygengs.kimahub.core.model.CastTrack
import io.github.oxygengs.kimahub.core.model.Speaker
import kotlinx.serialization.Serializable

/*
 * Casting, contract level 5: the server plays on a speaker or a TV, and this app is the remote. Every
 * time is in seconds.
 */

@Serializable
data class CastDeviceWire(val id: String = "", val name: String = "", val source: String = "found", val model: String? = null)

@Serializable
data class CastDevicesWire(val devices: List<CastDeviceWire> = emptyList())

@Serializable
data class CastTargetWire(val id: String = "", val name: String = "")

@Serializable
data class CastTrackWire(
    val id: String = "",
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val duration: Double = 0.0,
    /** A cover reference as an album carries it, not an address. */
    val coverUrl: String? = null,
)

@Serializable
data class CastStatusWire(
    val active: Boolean = false,
    val device: CastTargetWire? = null,
    val state: String = "ENDED",
    val index: Int = 0,
    val queueLength: Int = 0,
    val track: CastTrackWire? = null,
    val position: Double = 0.0,
    val volume: Double? = null,
    val muted: Boolean = false,
    val error: String? = null,
)

/** A refusal by a cast route. [status] comes with a command the speaker did not carry out (`409`). */
@Serializable
data class CastRefusalWire(val error: String = "", val code: String? = null, val status: CastStatusWire? = null)

/** [repeat] is left out for a server below contract level 6, which refuses a field it does not know. */
@Serializable
data class CastPlayRequest(
    val deviceId: String,
    val trackIds: List<String>,
    val startIndex: Int,
    val position: Double,
    val mediaBase: String,
    val repeat: String? = null,
)

/** What follows the playing track, how the queue repeats, or both: what is left out stays as it is. */
@Serializable
data class CastQueueRequest(val trackIds: List<String>? = null, val repeat: String? = null)

/** [value] is left out for a command that has none: the server refuses a field it does not expect a value in. */
@Serializable
data class CastControlRequest(val action: String, val value: Double? = null)

fun CastDeviceWire.toSpeaker() = Speaker(id = id, name = name, added = source == "added", model = model?.takeIf { it.isNotBlank() })

fun CastStatusWire.toStatus(): CastStatus {
    // Without a speaker there is nothing to steer, whatever else the answer says.
    val on = active && device != null
    return CastStatus(
        active = on,
        speakerId = device?.id.takeIf { on },
        speakerName = device?.name.takeIf { on },
        state = if (on) CastState.fromWire(state) else CastState.Ended,
        index = index.coerceAtLeast(0),
        queueLength = queueLength.coerceAtLeast(0),
        track = track?.takeIf { it.id.isNotBlank() }?.let {
            CastTrack(id = it.id, title = it.title, artist = it.artist, album = it.album, durationSeconds = it.duration.coerceAtLeast(0.0), cover = it.coverUrl?.takeIf { cover -> cover.isNotBlank() })
        },
        positionSeconds = position.coerceAtLeast(0.0),
        volume = volume?.coerceIn(0.0, 1.0),
        muted = muted,
        endedBySpeaker = !on && !error.isNullOrBlank(),
    )
}
