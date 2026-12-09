package io.github.oxygengs.kimahub.core.model

import kotlinx.serialization.Serializable

/**
 * Podcasts and audiobooks: what is listened to from a saved place rather than played as music. Every
 * time and length is in seconds.
 *
 * A `cover` here is a cover reference like a track's `coverArt`: it is handed to
 * [io.github.oxygengs.kimahub.core.net.ServerConnection.coverUrl] (or to the player) as it is.
 */

/**
 * Where the account stopped. [percent] is 0 to 100, and 0 when the length is not known. [lastPlayedAt]
 * is the server's time of the save, or null for a place this device still has to send.
 */
@Serializable
data class ListenProgress(
    val seconds: Double = 0.0,
    val percent: Double = 0.0,
    val finished: Boolean = false,
    val lastPlayedAt: String? = null,
) {
    /** Where playing starts: at the saved place, and from the beginning once it was heard to the end. */
    val resumeSeconds: Double get() = if (finished) 0.0 else seconds.coerceAtLeast(0.0)

    /** Started and not heard to the end. */
    val underway: Boolean get() = !finished && seconds > 0
}

/** [podcastTitle] and [cover] come from the show when the episode has none of its own, so an episode can be shown and played by itself. */
@Serializable
data class Episode(
    val id: String,
    val podcastId: String,
    val title: String,
    val podcastTitle: String = "",
    /** As the feed gives it: often HTML. */
    val description: String? = null,
    /** 0 when the feed does not say. */
    val durationSeconds: Int = 0,
    val publishedAt: String? = null,
    val cover: String? = null,
    val episodeNumber: Int? = null,
    val season: Int? = null,
    /** The server holds the audio itself: seeking is dependable. Otherwise it is passed through from the publisher. */
    val heldByServer: Boolean = false,
    val progress: ListenProgress? = null,
)

/** A show the account follows. [latest] are its newest episodes (five in the list of shows). */
@Serializable
data class Podcast(
    val id: String,
    val title: String,
    val author: String = "",
    val description: String? = null,
    val cover: String? = null,
    val episodeCount: Int = 0,
    val latest: List<Episode> = emptyList(),
)

/** One show with the first page of its episodes. [episodeTotal] says how many there are in all. */
@Serializable
data class PodcastDetail(
    val podcast: Podcast,
    val feedUrl: String = "",
    val episodes: List<Episode> = emptyList(),
    val episodeTotal: Int = 0,
)

/** A further page of a show's episodes. Paging is by [offset]; an episode may be seen twice when one arrived in between. */
data class EpisodePage(val episodes: List<Episode>, val total: Int, val offset: Int)

enum class EpisodeOrder(val wire: String) { Newest("newest"), Oldest("oldest") }

/**
 * A show from an outside catalogue, not followed yet. [id] is what the preview takes. It can be followed
 * at once when [feedUrl] is there; otherwise the preview is asked for it first.
 */
data class PodcastSuggestion(
    val id: String,
    val title: String,
    val author: String = "",
    val cover: String? = null,
    val feedUrl: String? = null,
    val genres: List<String> = emptyList(),
    val episodeCount: Int = 0,
    val itunesId: String? = null,
)

data class PreviewEpisode(val title: String, val publishedAt: String? = null, val durationSeconds: Int = 0)

/** A show before it is followed. Without [feedUrl] and [itunesId] it cannot be followed. */
data class PodcastPreview(
    val title: String,
    val author: String = "",
    val description: String = "",
    val cover: String? = null,
    val feedUrl: String? = null,
    val itunesId: String? = null,
    val genres: List<String> = emptyList(),
    val episodeCount: Int = 0,
    val episodes: List<PreviewEpisode> = emptyList(),
    val isSubscribed: Boolean = false,
    /** The followed show's id when [isSubscribed]. */
    val subscribedPodcastId: String? = null,
) {
    val canSubscribe: Boolean get() = !isSubscribed && (!feedUrl.isNullOrBlank() || !itunesId.isNullOrBlank())
}

/** [sequence] is the server's text ("1", "2.5"); [sequenceNumber] is the same as a number, when it is one. */
@Serializable
data class BookSeries(val name: String, val sequence: String = "") {
    val sequenceNumber: Double? get() = sequence.trim().toDoubleOrNull()
}

@Serializable
data class Audiobook(
    val id: String,
    val title: String,
    val author: String = "",
    val narrator: String? = null,
    val description: String? = null,
    val cover: String? = null,
    /** 0 when not known. */
    val durationSeconds: Double = 0.0,
    val progress: ListenProgress? = null,
    val series: BookSeries? = null,
    val genres: List<String> = emptyList(),
)

/** One audio file of a book. [index] is the number the server takes to stream it. */
@Serializable
data class BookFile(val index: Int, val startOffsetSeconds: Double = 0.0, val durationSeconds: Double = 0.0)

/** [startSeconds] counts from the start of the whole book. */
@Serializable
data class Chapter(val index: Int, val title: String, val startSeconds: Double)

/**
 * One book with what is needed to play it: its audio [files] in order and its [chapters]. Both may be
 * empty: a book without known files is streamed as one file, and a book without chapters has none.
 */
@Serializable
data class AudiobookDetail(
    val book: Audiobook,
    val files: List<BookFile> = emptyList(),
    val chapters: List<Chapter> = emptyList(),
)

/** A row of the audiobook page: a book by itself, or a series with its books in reading order. */
sealed interface BookShelf {
    data class Single(val book: Audiobook) : BookShelf
    data class Series(val name: String, val books: List<Audiobook>) : BookShelf
}

/** Every audiobook of the server. [enabled] is false when the server has no Audiobookshelf behind it. */
@Serializable
data class Bookshelf(val books: List<Audiobook> = emptyList(), val enabled: Boolean = true) {
    /**
     * The books as the page lists them, in the server's order: a book without a series stands alone, and
     * a series stands where its first book would, with its books sorted by their number in the series.
     */
    val shelves: List<BookShelf>
        get() {
            val bySeries = books.filter { it.series != null }.groupBy { it.series!!.name }
            val placed = HashSet<String>()
            return books.mapNotNull { book ->
                val series = book.series ?: return@mapNotNull BookShelf.Single(book)
                if (!placed.add(series.name)) return@mapNotNull null
                BookShelf.Series(
                    series.name,
                    // A book without a usable number comes after the numbered ones, by title.
                    bySeries.getValue(series.name).sortedWith(compareBy({ it.series?.sequenceNumber == null }, { it.series?.sequenceNumber }, { it.title })),
                )
            }
        }

    /** Books that were started and not finished, the one listened to last first. */
    val continueListening: List<Audiobook>
        get() = books.filter { it.progress?.underway == true }.sortedByDescending { it.progress?.lastPlayedAt.orEmpty() }
}

/** What kind of thing a saved place belongs to. */
enum class SpokenKind { Episode, Book }

/**
 * A place in an episode or a book, as the player hands it over to be saved. [id] is the episode's or
 * the book's id; [podcastId] is set for an episode. [seconds] counts over the whole book. [atMillis] is
 * when it was heard, on this device's clock.
 */
data class SpokenPlace(
    val kind: SpokenKind,
    val id: String,
    val podcastId: String? = null,
    val seconds: Double,
    val durationSeconds: Double,
    val finished: Boolean = false,
    val atMillis: Long,
) {
    val key: String get() = key(kind, id)

    fun toProgress() = ListenProgress(
        seconds = seconds,
        percent = if (durationSeconds > 0) (seconds / durationSeconds * 100).coerceIn(0.0, 100.0) else 0.0,
        finished = finished,
    )

    companion object {
        fun key(kind: SpokenKind, id: String): String = "${kind.name}/$id"
    }
}

/**
 * Names for episodes where tracks are named by their id: in the player's queue and in the offline
 * store. A track id is made of letters and digits; the colon keeps these apart from every one of them.
 */
object SpokenIds {
    private const val EPISODE = "episode:"
    private const val BOOK = "book:"

    fun episode(episodeId: String): String = EPISODE + episodeId

    /** [fileIndex] is null for a book whose files the server does not know. */
    fun bookFile(bookId: String, fileIndex: Int?): String = "$BOOK$bookId:${fileIndex ?: "-"}"

    fun isEpisode(id: String): Boolean = id.startsWith(EPISODE)

    fun isSpoken(id: String): Boolean = id.startsWith(EPISODE) || id.startsWith(BOOK)

    /** The episode's own id, or null when [id] does not name an episode. */
    fun episodeId(id: String): String? = if (isEpisode(id)) id.removePrefix(EPISODE) else null
}
