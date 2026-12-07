package io.github.oxygengs.kimahub.core.contract

import kotlin.math.roundToInt
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * The answers of contract level 2: search, likes, changing playlists, and everything that picks music
 * for the listener. As in [ClientInfoWire] and its neighbours, only an id is ever required.
 */

@Serializable
data class SearchWire(
    val artists: List<SearchArtistWire> = emptyList(),
    val albums: List<AlbumWire> = emptyList(),
    val tracks: List<TrackWire> = emptyList(),
)

@Serializable
data class SearchArtistWire(val id: String, val name: String = "", val heroUrl: String? = null)

@Serializable
data class LikeWire(val trackId: String = "", val liked: Boolean = false, val likedAt: String? = null)

@Serializable
data class LikedIdsWire(val ids: List<String> = emptyList(), val total: Int = 0)

@Serializable
data class CreatePlaylistRequest(val name: String, val isPublic: Boolean = false)

/** Only what is given changes. */
@Serializable
data class UpdatePlaylistRequest(val name: String? = null, val isPublic: Boolean? = null)

@Serializable
data class PlaylistSavedWire(val id: String, val name: String = "", val isPublic: Boolean = false)

@Serializable
data class AddTracksRequest(val trackIds: List<String>)

@Serializable
data class TracksAddedWire(
    val added: Int = 0,
    val duplicated: Boolean = false,
    val duplicates: Int = 0,
    val rejected: List<String> = emptyList(),
)

@Serializable
data class TrackRemovedWire(val success: Boolean = false, val removed: Int = 0)

/**
 * Bodies in which a null means something ("first", "no choice") and so has to be written out, which the
 * app's JSON settings do not do for a class.
 */
object Bodies {
    /** [afterItemId] null puts the entry first. */
    fun moveItem(afterItemId: String?) = JsonObject(mapOf("afterItemId" to (afterItemId?.let(::JsonPrimitive) ?: JsonNull)))

    /** [language] null means "no choice of my own". */
    fun language(language: String?) = JsonObject(mapOf("language" to (language?.let(::JsonPrimitive) ?: JsonNull)))
}

@Serializable
data class ItemMovedWire(val success: Boolean = false, val rank: String? = null)

@Serializable
data class MessageWire(val message: String? = null)

/**
 * A track as radio, Flow and "similar" describe it: its artist and album side by side, not nested.
 * The cover is `coverArt` in two of them and `coverUrl` in the third.
 */
@Serializable
data class FlatTrackWire(
    val id: String,
    val title: String = "",
    val duration: Int = 0,
    val trackNo: Int = 0,
    val artist: ArtistRefWire? = null,
    val album: FlatAlbumWire? = null,
    /** Flow: why the track is in the batch. */
    val reason: String? = null,
    /** Flow: "more", "less", or nothing. */
    val feedback: String? = null,
    /** Similar tracks: 0 to 1. */
    val similarity: Double? = null,
)

@Serializable
data class FlatAlbumWire(val id: String? = null, val title: String = "", val coverArt: String? = null, val coverUrl: String? = null)

@Serializable
data class RadioWire(val tracks: List<FlatTrackWire> = emptyList())

@Serializable
data class GenresWire(val genres: List<GenreWire> = emptyList())

@Serializable
data class GenreWire(val genre: String = "", val count: Int = 0)

@Serializable
data class DecadesWire(val decades: List<DecadeWire> = emptyList())

@Serializable
data class DecadeWire(val decade: Int = 0, val count: Int = 0)

/** One class for a mix in the list, one mix with its tracks, and a mood mix. */
@Serializable
data class MixWire(
    val id: String,
    val type: String = "",
    val mood: String? = null,
    val name: String = "",
    val description: String = "",
    val trackIds: List<String> = emptyList(),
    val coverUrls: List<String> = emptyList(),
    val trackCount: Int = 0,
    val tracks: List<PlaylistTrackWire> = emptyList(),
)

@Serializable
data class MoodWire(val id: String, val name: String = "", val trackCount: Int = 0)

@Serializable
data class FlowRequest(
    val seedTrackId: String? = null,
    val limit: Int,
    val excludeTrackIds: List<String> = emptyList(),
)

@Serializable
data class FlowWire(val seedTrackId: String? = null, val tracks: List<FlatTrackWire> = emptyList())

@Serializable
data class FlowFeedbackRequest(val trackId: String, val choice: String)

@Serializable
data class FlowFeedbackWire(val trackId: String = "", val feedback: String? = null)

@Serializable
data class SimilarWire(val sourceTrackId: String = "", val tracks: List<FlatTrackWire> = emptyList())

@Serializable
data class LyricsWire(val plainLyrics: String? = null, val syncedLyrics: String? = null, val source: String = "")

@Serializable
data class RecentlyListenedWire(val items: List<RecentItemWire> = emptyList())

@Serializable
data class RecentItemWire(val id: String, val type: String = "", val name: String = "", val coverArt: String? = null)

@Serializable
data class RecentlyAddedWire(val artists: List<ArtistWire> = emptyList())

@Serializable
data class LanguageWire(val language: String? = null)

/** One entry of the queue an account shares between its devices, as the client that saved it described it. */
@Serializable
data class QueueEntryWire(
    val id: String,
    val title: String = "",
    @Serializable(with = WholeSeconds::class) val duration: Int = 0,
    val artist: ArtistRefWire? = null,
    val album: FlatAlbumWire? = null,
)

/**
 * `GET /api/playback-state`. With `since`, an unchanged state answers with [unchanged] and [updatedAt]
 * only. The whole answer is `null` when nothing is saved, which is read before this class is.
 */
@Serializable
data class PlaybackStateWire(
    val unchanged: Boolean = false,
    val playbackType: String = "track",
    val trackId: String? = null,
    val currentIndex: Int = 0,
    val isShuffle: Boolean = false,
    val position: Long = 0,
    val changedBy: String? = null,
    val updatedAt: String? = null,
    val queue: List<QueueEntryWire>? = null,
)

/**
 * A save. What is left out is left alone on the server: without [queue] it is a small update of where
 * playback is. [baseUpdatedAt] makes it land only on the state this device last saw.
 */
@Serializable
data class SavePlaybackStateRequest(
    val playbackType: String,
    val trackId: String? = null,
    val queue: List<QueueEntryWire>? = null,
    val currentIndex: Int? = null,
    val isShuffle: Boolean? = null,
    val position: Long? = null,
    val changedBy: String? = null,
    val baseUpdatedAt: String? = null,
)

@Serializable
data class EventTicketWire(val ticket: String = "")

/** Whole seconds, in a field any client may have written: a number with a fraction is read and rounded. */
object WholeSeconds : KSerializer<Int> {
    override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("WholeSeconds", PrimitiveKind.DOUBLE)

    override fun deserialize(decoder: Decoder): Int = decoder.decodeDouble().let { if (it.isFinite()) it.roundToInt().coerceAtLeast(0) else 0 }

    override fun serialize(encoder: Encoder, value: Int) = encoder.encodeInt(value)
}
