package io.github.oxygengs.kimahub.core.contract

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * The answers of contract level 4 for what is listened to rather than played as music: podcasts and
 * audiobooks. Every time and length is in seconds. As everywhere, only an id is ever required.
 */

/** Where the account stopped in an episode or a book. The whole object is null when it never started. */
@Serializable
data class ProgressWire(
    val currentTime: Double = 0.0,
    /** 0 to 100; 0 when the length is not known. */
    val progress: Double = 0.0,
    val isFinished: Boolean = false,
    val lastPlayedAt: String? = null,
)

/**
 * One class for a followed show in the list and for one show with a page of its episodes. [coverUrl] is
 * a path below `/api` (it starts with `/` and needs the key), a full address at the publisher, or null.
 */
@Serializable
data class PodcastWire(
    val id: String,
    val title: String = "",
    val author: String? = null,
    val description: String? = null,
    val coverUrl: String? = null,
    val feedUrl: String? = null,
    val episodeCount: Int = 0,
    val episodes: List<EpisodeWire> = emptyList(),
    /** Only on one show: how many episodes there are in all. */
    val episodeTotal: Int? = null,
    val episodeOffset: Int = 0,
    val episodeLimit: Int = 0,
)

/** In the list an episode's picture is [coverUrl] (path or address); in a show's pages it is [imageUrl] (address). */
@Serializable
data class EpisodeWire(
    val id: String,
    val title: String = "",
    val description: String? = null,
    @Serializable(with = WholeSeconds::class) val duration: Int = 0,
    val publishedAt: String? = null,
    val coverUrl: String? = null,
    val imageUrl: String? = null,
    val episodeNumber: Int? = null,
    val season: Int? = null,
    val isDownloaded: Boolean = false,
    val progress: ProgressWire? = null,
)

@Serializable
data class EpisodePageWire(val episodes: List<EpisodeWire> = emptyList(), val total: Int = 0, val offset: Int = 0, val limit: Int = 0)

/** One of the two is sent: the feed's address, or the number an outside catalogue knows the show by. */
@Serializable
data class SubscribeRequest(val feedUrl: String? = null, val itunesId: String? = null)

@Serializable
data class PodcastSubscribedWire(val success: Boolean = false, val podcast: PodcastRefWire? = null, val message: String? = null)

@Serializable
data class PodcastRefWire(val id: String, val title: String = "")

/** The answer of the small changes: unfollowing, clearing a place, reading or dismissing a notification. */
@Serializable
data class SuccessWire(val success: Boolean = false, val message: String? = null)

@Serializable
data class PodcastRefreshedWire(val success: Boolean = false, val newEpisodesCount: Int = 0, val totalEpisodes: Int = 0, val message: String? = null)

/** A show in an outside catalogue. [id] is what the preview takes, not the id of a followed show. */
@Serializable
data class PodcastTopWire(
    val id: String,
    val title: String = "",
    val author: String = "",
    val coverUrl: String? = null,
    val feedUrl: String? = null,
    val genres: List<String> = emptyList(),
    val episodeCount: Int = 0,
    val itunesId: String? = null,
)

@Serializable
data class PodcastPreviewWire(
    val itunesId: String? = null,
    val title: String = "",
    val author: String = "",
    val description: String = "",
    val coverUrl: String? = null,
    val feedUrl: String? = null,
    val genres: List<String> = emptyList(),
    val episodeCount: Int = 0,
    val previewEpisodes: List<PreviewEpisodeWire> = emptyList(),
    val isSubscribed: Boolean = false,
    val subscribedPodcastId: String? = null,
)

@Serializable
data class PreviewEpisodeWire(val title: String = "", val publishedAt: String? = null, @Serializable(with = WholeSeconds::class) val duration: Int = 0)

/**
 * Saving the place in an episode or a book. [isFinished] has no default on purpose: a value with a
 * default is left out of what is sent, and this one is always said.
 */
@Serializable
data class ProgressRequest(val currentTime: Double, val duration: Double? = null, val isFinished: Boolean)

/**
 * The answer to saving a place. For a book on a server without Audiobookshelf it is [success] false with
 * a [message] and status 200: nothing was saved.
 */
@Serializable
data class ProgressSavedWire(val success: Boolean = false, val progress: ProgressWire? = null, val message: String? = null)

/**
 * A book in the list, in a series, and by itself. The list has [series], [genres] and [sortName]; one
 * book has [tracks] (its audio files) and [sections] (its chapters) instead.
 */
@Serializable
data class AudiobookWire(
    val id: String,
    val title: String = "",
    val author: String = "",
    val narrator: String? = null,
    val description: String? = null,
    /** `/audiobooks/<id>/cover`, a path below `/api`, or null. */
    val coverUrl: String? = null,
    val duration: Double = 0.0,
    val progress: ProgressWire? = null,
    val series: BookSeriesWire? = null,
    val genres: List<String> = emptyList(),
    val trackCount: Int? = null,
    val sortName: String? = null,
    val tracks: List<BookFileWire> = emptyList(),
    val sections: List<BookSectionWire> = emptyList(),
)

/** [sequence] is text: "1", "2.5". */
@Serializable
data class BookSeriesWire(val name: String = "", val sortName: String = "", val sequence: String = "")

/** One audio file of a book. [index] is what the stream takes as `trackIndex`; it need not start at 1. */
@Serializable
data class BookFileWire(val index: Int = 0, val startOffset: Double = 0.0, val duration: Double = 0.0)

/** A chapter. [start] is seconds from the start of the whole book. */
@Serializable
data class BookSectionWire(val index: Int = 0, val title: String = "", val start: Double = 0.0)

/**
 * `GET /api/audiobooks`, which answers in two shapes: the books as a bare array when Audiobookshelf is
 * enabled, and an object (`configured`, `enabled`, an empty `audiobooks`) when it is not. Both are read
 * here, so neither can break the app; [enabled] says which one it was.
 */
@Serializable(with = AudiobookListSerializer::class)
data class AudiobookListWire(val enabled: Boolean, val books: List<AudiobookWire>)

object AudiobookListSerializer : KSerializer<AudiobookListWire> {
    private val books = ListSerializer(AudiobookWire.serializer())
    override val descriptor: SerialDescriptor = JsonElement.serializer().descriptor

    override fun deserialize(decoder: Decoder): AudiobookListWire {
        val json = (decoder as? JsonDecoder) ?: error("The audiobook list is only read from JSON")
        return when (val element = json.decodeJsonElement()) {
            is JsonArray -> AudiobookListWire(enabled = true, books = json.json.decodeFromJsonElement(books, element))
            is JsonObject -> {
                // "Not enabled" today. Should a later server put the books inside an object, they are still found.
                val inside = element["audiobooks"] as? JsonArray
                val off = runCatching { json.json.decodeFromJsonElement(AudiobooksOffWire.serializer(), element) }.getOrNull()
                AudiobookListWire(
                    enabled = off?.enabled ?: !inside.isNullOrEmpty(),
                    books = inside?.let { runCatching { json.json.decodeFromJsonElement(books, it) }.getOrNull() }.orEmpty(),
                )
            }
            else -> AudiobookListWire(enabled = false, books = emptyList())
        }
    }

    override fun serialize(encoder: Encoder, value: AudiobookListWire) = encoder.encodeSerializableValue(books, value.books)
}

@Serializable
data class AudiobooksOffWire(val configured: Boolean = false, val enabled: Boolean = false)
