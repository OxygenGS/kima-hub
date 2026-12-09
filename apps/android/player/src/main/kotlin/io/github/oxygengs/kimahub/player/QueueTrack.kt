package io.github.oxygengs.kimahub.player

import android.net.Uri
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.AudiobookDetail
import io.github.oxygengs.kimahub.core.model.Chapter
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.model.Track
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer

/** What a queue entry is. Everything that is not music is "spoken": it is resumed, not counted as a play. */
@Serializable
enum class MediaKind { Music, Episode, BookFile }

/**
 * A track as the queue keeps it: enough to show it, play it and level it, and nothing about the server.
 *
 * The queue also holds what is listened to rather than played as music. A podcast episode is one entry.
 * An audiobook is one entry per audio file, in order, so the player runs from one file into the next by
 * itself; each entry knows where its file starts in the whole book ([startOffsetSeconds]) and how long the
 * whole book is, which is what places in a book are counted in. For these [id] is a name of its own
 * ([SpokenIds]) that no track has, and [artistName] and [albumTitle] carry the show or the author.
 */
@Serializable
data class QueueTrack(
    val id: String,
    val title: String,
    val artistName: String = "",
    val albumTitle: String = "",
    val albumId: String? = null,
    val artistId: String? = null,
    val coverArt: String? = null,
    val durationSeconds: Int = 0,
    val loudness: Double? = null,
    val kind: MediaKind = MediaKind.Music,
    /** An episode's show and its own id. */
    val podcastId: String? = null,
    val episodeId: String? = null,
    val bookId: String? = null,
    /** The number the server streams this file of the book by; null for a book it streams as one file. */
    val fileIndex: Int? = null,
    /** Where this file starts, counted from the start of the whole book. */
    val startOffsetSeconds: Double = 0.0,
    /** The length of the whole book or episode; 0 when not known. */
    val wholeDurationSeconds: Double = 0.0,
    /** The chapters that sound in this file, with their starts counted over the whole book. */
    val chapters: List<Chapter> = emptyList(),
) {
    val isSpoken: Boolean get() = kind != MediaKind.Music

    /** Where this file ends in the whole book, as far as its length is known. */
    val endOffsetSeconds: Double get() = startOffsetSeconds + durationSeconds
}

/** An episode as a queue of one. */
fun Episode.toQueueTrack() = QueueTrack(
    id = SpokenIds.episode(id), title = title, artistName = podcastTitle, albumTitle = podcastTitle, coverArt = cover,
    durationSeconds = durationSeconds, kind = MediaKind.Episode, podcastId = podcastId, episodeId = id,
    wholeDurationSeconds = durationSeconds.toDouble(),
)

/**
 * A book as a queue: one entry per audio file. A book whose files the server does not list is one entry
 * for the whole of it.
 */
fun AudiobookDetail.toQueue(): List<QueueTrack> {
    val whole = book.durationSeconds.takeIf { it > 0 } ?: files.sumOf { it.durationSeconds }
    fun entry(index: Int?, start: Double, seconds: Double, last: Boolean) = QueueTrack(
        id = SpokenIds.bookFile(book.id, index), title = book.title, artistName = book.author, albumTitle = book.series?.name.orEmpty(), coverArt = book.cover,
        durationSeconds = seconds.toInt(), kind = MediaKind.BookFile, bookId = book.id, fileIndex = index, startOffsetSeconds = start, wholeDurationSeconds = whole,
        // A chapter belongs to every file it sounds in: the one it starts in, and the ones it runs on into.
        chapters = chapters.filterIndexed { at, chapter ->
            val ends = chapters.getOrNull(at + 1)?.startSeconds ?: Double.MAX_VALUE
            ends > start && (last || chapter.startSeconds < start + seconds)
        },
    )
    if (files.isEmpty()) return listOf(entry(null, 0.0, whole, last = true))
    return files.mapIndexed { at, file -> entry(file.index, file.startOffsetSeconds, file.durationSeconds, last = at == files.lastIndex) }
}

fun Track.toQueueTrack() = QueueTrack(
    id = id, title = title, artistName = artistName, albumTitle = albumTitle, albumId = albumId, artistId = artistId,
    coverArt = coverArt, durationSeconds = durationSeconds, loudness = loudness,
)

/**
 * Addresses inside the app. A queue entry names its track, never the server or the key: the real address
 * is worked out at the moment of loading, from the device's current link and quality setting.
 */
object KimaUris {
    const val SCHEME = "kimahub"

    fun track(id: String): Uri = Uri.Builder().scheme(SCHEME).authority("track").appendPath(id).build()

    fun cover(reference: String): Uri = Uri.Builder().scheme(SCHEME).authority("cover").appendPath(reference).build()

    fun episode(podcastId: String, episodeId: String): Uri = Uri.Builder().scheme(SCHEME).authority("episode").appendPath(podcastId).appendPath(episodeId).build()

    /** [fileIndex] is null for a book the server streams as one file. */
    fun book(bookId: String, fileIndex: Int?): Uri =
        Uri.Builder().scheme(SCHEME).authority("book").appendPath(bookId).apply { fileIndex?.let { appendPath(it.toString()) } }.build()

    /** The address a queue entry is loaded from, by what it is. */
    fun of(entry: QueueTrack): Uri = when {
        entry.kind == MediaKind.Episode && entry.podcastId != null && entry.episodeId != null -> episode(entry.podcastId, entry.episodeId)
        entry.kind == MediaKind.BookFile && entry.bookId != null -> book(entry.bookId, entry.fileIndex)
        else -> track(entry.id)
    }

    /** The show and the episode an address names, or null when it is not an episode's. */
    fun episodeOf(uri: Uri): Pair<String, String>? {
        if (uri.scheme != SCHEME || uri.authority != "episode") return null
        val parts = uri.pathSegments
        return if (parts.size == 2) parts[0] to parts[1] else null
    }

    /** The book and the number of its file an address names, or null when it is not a book's. */
    fun bookOf(uri: Uri): Pair<String, Int?>? {
        if (uri.scheme != SCHEME || uri.authority != "book") return null
        val parts = uri.pathSegments
        return when (parts.size) {
            1 -> parts[0] to null
            2 -> parts[1].toIntOrNull()?.let { parts[0] to it }
            else -> null
        }
    }

    fun trackId(uri: Uri): String? = uri.takeIf { it.scheme == SCHEME && it.authority == "track" }?.lastPathSegment

    fun coverReference(uri: Uri): String? = uri.takeIf { it.scheme == SCHEME && it.authority == "cover" }?.lastPathSegment
}

private const val EXTRA_LOUDNESS = "kima.loudness"
private const val EXTRA_COVER = "kima.cover"
private const val EXTRA_ALBUM_ID = "kima.albumId"
private const val EXTRA_ARTIST_ID = "kima.artistId"
private const val EXTRA_DURATION = "kima.durationSeconds"
private const val EXTRA_KIND = "kima.kind"
private const val EXTRA_PODCAST_ID = "kima.podcastId"
private const val EXTRA_EPISODE_ID = "kima.episodeId"
private const val EXTRA_BOOK_ID = "kima.bookId"
private const val EXTRA_FILE_INDEX = "kima.fileIndex"
private const val EXTRA_START_OFFSET = "kima.startOffsetSeconds"
private const val EXTRA_WHOLE_DURATION = "kima.wholeDurationSeconds"
private const val EXTRA_CHAPTERS = "kima.chapters"

private val chapterList = ListSerializer(Chapter.serializer())

fun QueueTrack.toMediaItem(): MediaItem = MediaItem.Builder()
    .setMediaId(id)
    .setUri(KimaUris.of(this))
    .setMediaMetadata(
        MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(artistName)
            .setAlbumTitle(albumTitle)
            .setArtworkUri(coverArt?.let(KimaUris::cover))
            .setIsPlayable(true)
            .setIsBrowsable(false)
            .setMediaType(
                when (kind) {
                    MediaKind.Music -> MediaMetadata.MEDIA_TYPE_MUSIC
                    MediaKind.Episode -> MediaMetadata.MEDIA_TYPE_PODCAST_EPISODE
                    MediaKind.BookFile -> MediaMetadata.MEDIA_TYPE_AUDIO_BOOK_CHAPTER
                },
            )
            .setDurationMs(if (durationSeconds > 0) durationSeconds * 1000L else null)
            .setExtras(
                Bundle().apply {
                    loudness?.let { putDouble(EXTRA_LOUDNESS, it) }
                    coverArt?.let { putString(EXTRA_COVER, it) }
                    albumId?.let { putString(EXTRA_ALBUM_ID, it) }
                    artistId?.let { putString(EXTRA_ARTIST_ID, it) }
                    putInt(EXTRA_DURATION, durationSeconds)
                    // Music entries stay exactly as they were: nothing more travels with them.
                    if (kind != MediaKind.Music) {
                        putString(EXTRA_KIND, kind.name)
                        podcastId?.let { putString(EXTRA_PODCAST_ID, it) }
                        episodeId?.let { putString(EXTRA_EPISODE_ID, it) }
                        bookId?.let { putString(EXTRA_BOOK_ID, it) }
                        fileIndex?.let { putInt(EXTRA_FILE_INDEX, it) }
                        putDouble(EXTRA_START_OFFSET, startOffsetSeconds)
                        putDouble(EXTRA_WHOLE_DURATION, wholeDurationSeconds)
                        if (chapters.isNotEmpty()) putString(EXTRA_CHAPTERS, KimaJson.encodeToString(chapterList, chapters))
                    }
                },
            )
            .build(),
    )
    .build()

fun MediaItem.toQueueTrack(): QueueTrack {
    val extras = mediaMetadata.extras
    return QueueTrack(
        id = mediaId,
        title = mediaMetadata.title?.toString().orEmpty(),
        artistName = mediaMetadata.artist?.toString().orEmpty(),
        albumTitle = mediaMetadata.albumTitle?.toString().orEmpty(),
        albumId = extras?.getString(EXTRA_ALBUM_ID),
        artistId = extras?.getString(EXTRA_ARTIST_ID),
        coverArt = extras?.getString(EXTRA_COVER),
        durationSeconds = extras?.getInt(EXTRA_DURATION) ?: 0,
        loudness = extras?.takeIf { it.containsKey(EXTRA_LOUDNESS) }?.getDouble(EXTRA_LOUDNESS),
        kind = kind,
        podcastId = extras?.getString(EXTRA_PODCAST_ID),
        episodeId = extras?.getString(EXTRA_EPISODE_ID),
        bookId = extras?.getString(EXTRA_BOOK_ID),
        fileIndex = extras?.takeIf { it.containsKey(EXTRA_FILE_INDEX) }?.getInt(EXTRA_FILE_INDEX),
        startOffsetSeconds = extras?.getDouble(EXTRA_START_OFFSET) ?: 0.0,
        wholeDurationSeconds = extras?.getDouble(EXTRA_WHOLE_DURATION) ?: 0.0,
        chapters = extras?.getString(EXTRA_CHAPTERS)?.let { runCatching { KimaJson.decodeFromString(chapterList, it) }.getOrNull() }.orEmpty(),
    )
}

/** What this entry is, without reading all of it. An entry that does not say is music. */
val MediaItem.kind: MediaKind
    get() = mediaMetadata.extras?.getString(EXTRA_KIND)?.let { name -> MediaKind.entries.firstOrNull { it.name == name } } ?: MediaKind.Music

val MediaItem.isSpoken: Boolean get() = kind != MediaKind.Music

val MediaItem.loudness: Double? get() = mediaMetadata.extras?.takeIf { it.containsKey(EXTRA_LOUDNESS) }?.getDouble(EXTRA_LOUDNESS)

/** Where this entry's file starts in its whole book; 0 for everything else. */
val MediaItem.startOffsetSeconds: Double get() = mediaMetadata.extras?.getDouble(EXTRA_START_OFFSET) ?: 0.0

/** The length of the whole book or episode this entry belongs to; 0 when not known or when it is music. */
val MediaItem.wholeDurationSeconds: Double get() = mediaMetadata.extras?.getDouble(EXTRA_WHOLE_DURATION) ?: 0.0

/** Names the book or the episode this entry belongs to: the files of one book give the same name. Null for music. */
val MediaItem.workKey: String?
    get() = mediaMetadata.extras?.let { extras -> extras.getString(EXTRA_BOOK_ID)?.let { "book/$it" } ?: extras.getString(EXTRA_EPISODE_ID)?.let { "episode/$it" } }
