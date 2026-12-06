package io.github.oxygengs.kimahub.core.model

import kotlinx.serialization.Serializable

/** What the app shows and plays: one class per thing, whatever endpoint it came from. */

@Serializable
data class Artist(
    val id: String,
    val name: String,
    val coverArt: String? = null,
    val albumCount: Int = 0,
    val trackCount: Int = 0,
)

@Serializable
data class Album(
    val id: String,
    val title: String,
    val artistId: String? = null,
    val artistName: String = "",
    val year: Int? = null,
    /** "Album", "EP", "Single" and whatever a server adds later; shown as it is. */
    val type: String = "",
    val coverArt: String? = null,
)

@Serializable
data class Track(
    val id: String,
    val title: String,
    val albumId: String? = null,
    val albumTitle: String = "",
    val artistId: String? = null,
    val artistName: String = "",
    val coverArt: String? = null,
    val trackNo: Int = 0,
    val discNumber: Int? = null,
    val discSubtitle: String? = null,
    val durationSeconds: Int = 0,
    /** Estimated loudness in LUFS, when the server has measured it. */
    val loudness: Double? = null,
    /** False when the server knows the track but its file is missing or damaged. */
    val playable: Boolean = true,
)

@Serializable
data class ArtistDetail(
    val artist: Artist,
    val bio: String? = null,
    val genres: List<String> = emptyList(),
    val albums: List<Album> = emptyList(),
)

@Serializable
data class AlbumDetail(val album: Album, val tracks: List<Track> = emptyList())

@Serializable
data class Playlist(
    val id: String,
    val name: String,
    val trackCount: Int = 0,
    val ownerName: String = "",
    val isOwner: Boolean = false,
    val isSmart: Boolean = false,
    /** Up to four covers for the tile. */
    val covers: List<String> = emptyList(),
)

@Serializable
data class PlaylistDetail(val playlist: Playlist, val tracks: List<Track> = emptyList())

enum class Quality(val wire: String) {
    Original("original"),
    High("high"),
    Medium("medium"),
    Low("low");

    companion object {
        /** A value this app does not know (a newer server) reads as the safe default. */
        fun fromWire(value: String?): Quality = entries.firstOrNull { it.wire == value } ?: Original
    }
}

@Serializable
data class Account(
    val userId: String,
    val username: String,
    val isAdmin: Boolean = false,
    val canRequestAlbums: Boolean = false,
    val canDownloadTracks: Boolean = false,
    val language: String? = null,
    val serverQuality: String = Quality.Original.wire,
    val capabilities: Set<String> = emptySet(),
    val maxQueueLength: Int = 10_000,
    val serverVersion: String = "",
    val apiLevel: Int = 0,
    val keyName: String? = null,
)
