package io.github.oxygengs.kimahub.core.contract

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/**
 * The rest of contract level 4: notifications, finding music by its sound, Discover Weekly and Release
 * Radar. As everywhere, only an id is ever required, and what a newer server adds is ignored.
 */

/** [type] grows over time: one this app does not know is shown as a plain message. */
@Serializable
data class NotificationWire(
    val id: String,
    val type: String = "",
    val title: String = "",
    val message: String? = null,
    val read: Boolean = false,
    val createdAt: String? = null,
    /** Extra facts by name, none of them promised; read as plain JSON so that nothing in it can fail. */
    val metadata: JsonElement? = null,
)

@Serializable
data class UnreadCountWire(val count: Int = 0)

@Serializable
data class VibeSearchRequest(val query: String, val limit: Int)

/** The tracks are nested like those of radio and "similar": [FlatTrackWire], cover in `album.coverUrl`. */
@Serializable
data class VibeSearchWire(val query: String = "", val tracks: List<FlatTrackWire> = emptyList())

/** [length] and [mode] are left out unless chosen: the server then decides. */
@Serializable
data class VibePathRequest(val startTrackId: String, val endTrackId: String, val length: Int? = null, val mode: String? = null)

/** A track of a journey: album and artist as plain fields, unlike everywhere else. */
@Serializable
data class JourneyTrackWire(
    val id: String,
    val title: String = "",
    @Serializable(with = WholeSeconds::class) val duration: Int = 0,
    val albumId: String? = null,
    val albumTitle: String = "",
    val albumCoverUrl: String? = null,
    val artistId: String? = null,
    val artistName: String = "",
)

/** Play [startTrack], then [path], then [endTrack]. */
@Serializable
data class VibePathWire(
    val startTrack: JourneyTrackWire? = null,
    val endTrack: JourneyTrackWire? = null,
    val path: List<JourneyTrackWire> = emptyList(),
)

/**
 * One entry of Discover Weekly, in any of its three kinds. Only with [available] is [id] a track of the
 * library; otherwise it names nothing that can be played. [albumId] is a MusicBrainz id, never a
 * library album.
 */
@Serializable
data class DiscoverEntryWire(
    val id: String,
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val albumId: String? = null,
    val similarity: Double? = null,
    val tier: String? = null,
    val isLiked: Boolean = false,
    val coverUrl: String? = null,
    val available: Boolean = false,
    val isPending: Boolean = false,
    @Serializable(with = WholeSeconds::class) val duration: Int = 0,
    val previewUrl: String? = null,
)

@Serializable
data class DiscoverWire(
    val weekStart: String? = null,
    val weekEnd: String? = null,
    val stale: Boolean = false,
    val tracks: List<DiscoverEntryWire> = emptyList(),
    val unavailable: List<DiscoverEntryWire> = emptyList(),
)

/** [id] is a number today and may be text: it is read as it comes and only used to tell entries apart. */
@Serializable
data class ReleaseWire(
    val id: JsonElement? = null,
    val title: String = "",
    val artistName: String = "",
    val albumMbid: String = "",
    val releaseDate: String? = null,
    val coverUrl: String? = null,
    val status: String = "",
    val inLibrary: Boolean = false,
    val canDownload: Boolean = false,
)

@Serializable
data class ReleaseRadarWire(val upcoming: List<ReleaseWire> = emptyList(), val recent: List<ReleaseWire> = emptyList())

@Serializable
data class ReleaseRequest(val artistName: String, val albumTitle: String)

@Serializable
data class ReleaseStartedWire(val success: Boolean = false, val jobId: String? = null, val message: String? = null)
