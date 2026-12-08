package io.github.oxygengs.kimahub.core.contract

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

/**
 * The server's answers as the app reads them: one class per shape in the client contract
 * (apps/shared/contract). Only an id is ever required. Every other field has a default, so an answer
 * from an older or a newer server still parses, and unknown fields are ignored.
 */
val KimaJson: Json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    coerceInputValues = true
    isLenient = false
}

@Serializable
data class ClientInfoWire(
    val product: String = "",
    val version: String = "",
    val apiLevel: Int = 0,
    val minClientApiLevel: Int = 0,
    val instanceName: String = "",
    val signIn: SignInWire = SignInWire(),
)

@Serializable
data class SignInWire(val deviceLink: Boolean = true, val password: Boolean = true)

/** `GET /api/health`: the only place an older server tells its version. */
@Serializable
data class HealthWire(val version: String? = null)

@Serializable
data class UserWire(val id: String, val username: String = "", val role: String = "user")

@Serializable
data class BootstrapWire(
    val product: String = "",
    val version: String = "",
    val apiLevel: Int = 0,
    val minClientApiLevel: Int = 0,
    val user: UserWire,
    val permissions: PermissionsWire = PermissionsWire(),
    val apiKey: ApiKeyWire? = null,
    val settings: AccountSettingsWire = AccountSettingsWire(),
    /** Named features. Only a plain `true` switches one on; anything a newer server puts here is ignored. */
    val capabilities: Map<String, JsonElement> = emptyMap(),
    val limits: LimitsWire = LimitsWire(),
)

@Serializable
data class PermissionsWire(
    val admin: Boolean = false,
    val requestAlbums: Boolean = false,
    val downloadTracks: Boolean = false,
    /** Absent on a server from before the permission existed, where keeping music was simply allowed. */
    val keepOffline: Boolean = true,
)

@Serializable
data class ApiKeyWire(val id: String, val name: String = "", val lastUsed: String? = null, val createdAt: String? = null)

@Serializable
data class AccountSettingsWire(val language: String? = null, val playbackQuality: String = "original")

@Serializable
data class LimitsWire(val maxQueueLength: Int = 10_000)

@Serializable
data class LoginRequest(val username: String, val password: String, val token: String? = null)

/** One class for both answers of a sign-in: a token, or the request for a second factor. */
@Serializable
data class LoginWire(val token: String? = null, val requires2FA: Boolean = false, val user: UserWire? = null)

@Serializable
data class LinkRequest(val code: String, val deviceName: String, val pairingNumber: String)

@Serializable
data class DeviceLinkedWire(
    val success: Boolean = false,
    val apiKey: String,
    val apiKeyId: String? = null,
    val userId: String = "",
    val username: String = "",
)

@Serializable
data class CreateKeyRequest(val deviceName: String)

@Serializable
data class ApiKeyCreatedWire(val id: String, val apiKey: String, val name: String = "")

@Serializable
data class ErrorWire(val error: String? = null, val code: String? = null)

@Serializable
data class ArtistRefWire(val id: String, val name: String = "")

@Serializable
data class AlbumWire(
    val id: String,
    val artistId: String? = null,
    val title: String = "",
    val displayTitle: String? = null,
    val year: Int? = null,
    val displayYear: Int? = null,
    val originalYear: Int? = null,
    val primaryType: String = "",
    val coverArt: String? = null,
    val artist: ArtistRefWire? = null,
    val owned: Boolean? = null,
    val tracks: List<TrackWire> = emptyList(),
)

@Serializable
data class TrackWire(
    val id: String,
    val albumId: String? = null,
    val title: String = "",
    val displayTitle: String? = null,
    val trackNo: Int = 0,
    val displayTrackNo: Int? = null,
    val discNumber: Int? = null,
    val discSubtitle: String? = null,
    val duration: Int = 0,
    val mime: String? = null,
    val corrupt: Boolean = false,
    val missingSince: String? = null,
    val loudness: Double? = null,
    val isAvailable: Boolean? = null,
    val album: AlbumWire? = null,
)

@Serializable
data class ArtistWire(
    val id: String,
    val name: String = "",
    val coverArt: String? = null,
    val albumCount: Int = 0,
    val trackCount: Int = 0,
    val bio: String? = null,
    val canonicalGenres: List<String> = emptyList(),
    val albums: List<AlbumWire> = emptyList(),
)

@Serializable
data class ArtistPageWire(val artists: List<ArtistWire> = emptyList(), val total: Int = 0, val offset: Int = 0, val limit: Int = 0)

@Serializable
data class AlbumPageWire(val albums: List<AlbumWire> = emptyList(), val total: Int = 0, val offset: Int = 0, val limit: Int = 0)

@Serializable
data class TrackPageWire(val tracks: List<TrackWire> = emptyList(), val total: Int = 0, val offset: Int = 0, val limit: Int = 0)

@Serializable
data class LoudnessWire(val tracks: List<TrackLoudnessWire> = emptyList())

@Serializable
data class TrackLoudnessWire(val id: String, val loudness: Double? = null)

@Serializable
data class PlaylistWire(
    val id: String,
    val name: String = "",
    val isPublic: Boolean = false,
    val user: PlaylistOwnerWire? = null,
    val updatedAt: String? = null,
    val trackCount: Int = 0,
    val isOwner: Boolean = false,
    val isHidden: Boolean = false,
    val isSmart: Boolean = false,
    val items: List<PlaylistItemWire> = emptyList(),
)

@Serializable
data class PlaylistOwnerWire(val username: String = "")

/** In the list of playlists an item carries only a cover candidate; in one playlist, the whole track. */
@Serializable
data class PlaylistItemWire(
    val id: String,
    val trackId: String? = null,
    val rank: String? = null,
    val type: String = "track",
    val track: PlaylistTrackWire? = null,
)

@Serializable
data class PlaylistTrackWire(
    val id: String? = null,
    val albumId: String? = null,
    val title: String = "",
    val displayTitle: String? = null,
    val trackNo: Int = 0,
    val displayTrackNo: Int? = null,
    val discNumber: Int? = null,
    val discSubtitle: String? = null,
    val duration: Int = 0,
    val corrupt: Boolean = false,
    val missingSince: String? = null,
    val loudness: Double? = null,
    val album: PlaylistAlbumWire? = null,
)

@Serializable
data class PlaylistAlbumWire(
    val id: String? = null,
    val artistId: String? = null,
    val title: String = "",
    val displayTitle: String? = null,
    val coverArt: String? = null,
    val coverUrl: String? = null,
    val artist: ArtistRefWire? = null,
)

/** [playedAt] is an ISO-8601 instant, sent only for a play that is reported later than it happened. */
@Serializable
data class PlayRequest(val trackId: String, val secondsListened: Int, val playedAt: String? = null)

/** An opaque token: the same one as last time means the library's lists have not changed. */
@Serializable
data class LibraryRevisionWire(val revision: String = "")

@Serializable
data class PlayReportWire(val recorded: Boolean = false, val playId: String? = null, val reason: String? = null)

@Serializable
data class PrewarmWire(val ok: Boolean = false)

@Serializable
data class RemovedWire(val success: Boolean = false)
