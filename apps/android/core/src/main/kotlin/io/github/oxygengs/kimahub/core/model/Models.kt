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

/**
 * [itemIds] names each entry of [tracks], in the same order: moving an entry is asked by entry, not by
 * track. Empty when the copy was saved before the app could edit playlists.
 */
@Serializable
data class PlaylistDetail(val playlist: Playlist, val tracks: List<Track> = emptyList(), val itemIds: List<String> = emptyList()) {
    /** Whether the signed-in account may add, remove and move tracks here. */
    val editable: Boolean get() = playlist.isOwner && !playlist.isSmart
}

@Serializable
data class SearchResults(
    val artists: List<Artist> = emptyList(),
    val albums: List<Album> = emptyList(),
    val tracks: List<Track> = emptyList(),
) {
    val isEmpty: Boolean get() = artists.isEmpty() && albums.isEmpty() && tracks.isEmpty()
}

/** A mix the server made for the account. [id] names it only until the mixes are made anew. */
@Serializable
data class Mix(
    val id: String,
    val name: String,
    val description: String = "",
    val trackCount: Int = 0,
    val covers: List<String> = emptyList(),
)

@Serializable
data class MixDetail(val mix: Mix, val tracks: List<Track> = emptyList())

/** A mood a mix can be asked for. A mix needs at least [MIN_TRACKS] tracks. */
@Serializable
data class Mood(val id: String, val name: String, val trackCount: Int = 0) {
    val available: Boolean get() = trackCount >= MIN_TRACKS

    companion object {
        const val MIN_TRACKS = 8
    }
}

@Serializable
data class Genre(val name: String, val trackCount: Int = 0)

@Serializable
data class Decade(val firstYear: Int, val trackCount: Int = 0)

/** What a radio station plays from. */
sealed interface Station {
    val type: String
    val value: String? get() = null

    data object Everything : Station { override val type = "all" }
    data object Discovery : Station { override val type = "discovery" }
    data object Favorites : Station { override val type = "favorites" }
    data class OfGenre(val name: String) : Station {
        override val type = "genre"
        override val value get() = name
    }
    data class OfDecade(val firstYear: Int) : Station {
        override val type = "decade"
        override val value get() = firstYear.toString()
    }
    data class OfArtist(val artistId: String) : Station {
        override val type = "artist"
        override val value get() = artistId
    }
}

/** The stations a library offers besides the fixed ones. */
@Serializable
data class StationChoices(val genres: List<Genre> = emptyList(), val decades: List<Decade> = emptyList())

/** A batch of Flow: tracks that follow one another well. [feedback] holds what the account said per track. */
data class FlowBatch(val seedTrackId: String?, val tracks: List<Track>, val feedback: Map<String, FlowChoice> = emptyMap())

enum class FlowChoice(val wire: String) {
    More("more"),
    Less("less");

    companion object {
        fun fromWire(value: String?): FlowChoice? = entries.firstOrNull { it.wire == value }
    }
}

@Serializable
data class LyricLine(val atMillis: Long, val text: String)

/** [lines] is filled when the lyrics carry times; [plain] is the text without them. Both empty: no lyrics. */
@Serializable
data class Lyrics(val plain: String? = null, val lines: List<LyricLine> = emptyList()) {
    val isEmpty: Boolean get() = plain.isNullOrBlank() && lines.isEmpty()
    val synced: Boolean get() = lines.isNotEmpty()
}

/** What the home screen shows. Each part can be empty. */
@Serializable
data class Home(
    val recentArtists: List<Artist> = emptyList(),
    val newArtists: List<Artist> = emptyList(),
    val mixes: List<Mix> = emptyList(),
    val moods: List<Mood> = emptyList(),
)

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
    /** May keep music on the device. A rule the app follows; a server from before the permission allows it. */
    val canKeepOffline: Boolean = true,
    val language: String? = null,
    val serverQuality: String = Quality.Original.wire,
    val capabilities: Set<String> = emptySet(),
    val maxQueueLength: Int = 10_000,
    val serverVersion: String = "",
    val apiLevel: Int = 0,
    val keyName: String? = null,
) {
    /*
     * What the listening features of contract level 4 need: a server of that level, and its flag for the
     * feature. A server below the level simply does not have them, whatever flags it names (`podcasts`,
     * `audiobooks` and `vibe` existed as flags before the routes were under contract).
     */

    /** The server's answers for podcasts, audiobooks, notifications and the rest are under contract. */
    private val hasLevel4: Boolean get() = apiLevel >= LEVEL_OF_SPOKEN

    val supportsPodcasts: Boolean get() = hasLevel4 && "podcasts" in capabilities

    val supportsAudiobooks: Boolean get() = hasLevel4 && "audiobooks" in capabilities

    /** Either of the two: whether the app has anything to listen to besides music. */
    val supportsSpoken: Boolean get() = supportsPodcasts || supportsAudiobooks

    val supportsNotifications: Boolean get() = hasLevel4 && "notifications" in capabilities

    /** Search by a description in words, and journeys between two tracks. */
    val supportsVibeSearch: Boolean get() = hasLevel4 && "vibe" in capabilities

    val supportsDiscover: Boolean get() = hasLevel4 && "discover" in capabilities

    val supportsReleaseRadar: Boolean get() = hasLevel4 && "releaseRadar" in capabilities

    /** Release Radar is there and this account may ask the server to get an album. */
    val canRequestReleases: Boolean get() = supportsReleaseRadar && canRequestAlbums

    /** Podcasts are there and this account may keep audio on the device. */
    val canKeepEpisodes: Boolean get() = supportsPodcasts && canKeepOffline

    /**
     * Playing on a speaker or a TV through the server: a server of contract level 5 that names the
     * feature. Whether a speaker is found is another matter, and no setting.
     */
    val supportsCast: Boolean get() = apiLevel >= LEVEL_OF_CAST && "cast" in capabilities

    /** A speaker that plays can be given another order, more tracks and a way to repeat: contract level 6. */
    val castFollowsQueue: Boolean get() = supportsCast && apiLevel >= LEVEL_OF_CAST_QUEUE

    companion object {
        /** The contract level that brought podcasts, audiobooks, notifications, vibe search, Discover Weekly and Release Radar. */
        const val LEVEL_OF_SPOKEN = 4

        /** The contract level that put casting under contract. */
        const val LEVEL_OF_CAST = 5

        /** The contract level that lets a cast follow shuffle, repeat and changes to the queue. */
        const val LEVEL_OF_CAST_QUEUE = 6
    }
}
