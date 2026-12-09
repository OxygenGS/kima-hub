package io.github.oxygengs.kimahub.core.contract

import io.github.oxygengs.kimahub.core.model.Audiobook
import io.github.oxygengs.kimahub.core.model.AudiobookDetail
import io.github.oxygengs.kimahub.core.model.BookFile
import io.github.oxygengs.kimahub.core.model.BookSeries
import io.github.oxygengs.kimahub.core.model.Bookshelf
import io.github.oxygengs.kimahub.core.model.Chapter
import io.github.oxygengs.kimahub.core.model.DiscoverRow
import io.github.oxygengs.kimahub.core.model.DiscoverWeek
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.EpisodePage
import io.github.oxygengs.kimahub.core.model.ListenProgress
import io.github.oxygengs.kimahub.core.model.Notice
import io.github.oxygengs.kimahub.core.model.Podcast
import io.github.oxygengs.kimahub.core.model.PodcastDetail
import io.github.oxygengs.kimahub.core.model.PodcastPreview
import io.github.oxygengs.kimahub.core.model.PodcastSuggestion
import io.github.oxygengs.kimahub.core.model.PreviewEpisode
import io.github.oxygengs.kimahub.core.model.Release
import io.github.oxygengs.kimahub.core.model.ReleaseRadar
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.CoverReferences
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** From the server's shapes of contract level 4 to the app's own. */

fun ProgressWire.toProgress() = ListenProgress(
    seconds = currentTime.finiteOrZero(),
    percent = progress.finiteOrZero().coerceIn(0.0, 100.0),
    finished = isFinished,
    lastPlayedAt = lastPlayedAt,
)

private fun Double.finiteOrZero(): Double = if (isFinite() && this > 0) this else 0.0

/** An episode has the show's name with it, and the show's picture when it has none of its own. */
fun EpisodeWire.toEpisode(podcast: PodcastWire): Episode = toEpisode(podcast.id, podcast.title, CoverReferences.of(podcast.coverUrl))

fun EpisodeWire.toEpisode(podcastId: String, podcastTitle: String, podcastCover: String?) = Episode(
    id = id,
    podcastId = podcastId,
    title = title,
    podcastTitle = podcastTitle,
    description = description?.takeIf { it.isNotBlank() },
    durationSeconds = duration,
    publishedAt = publishedAt,
    cover = CoverReferences.of(coverUrl) ?: CoverReferences.of(imageUrl) ?: podcastCover,
    episodeNumber = episodeNumber,
    season = season,
    heldByServer = isDownloaded,
    progress = progress?.toProgress(),
)

fun PodcastWire.toPodcast() = Podcast(
    id = id,
    title = title,
    author = author.orEmpty(),
    description = description?.takeIf { it.isNotBlank() },
    cover = CoverReferences.of(coverUrl),
    episodeCount = episodeCount,
    latest = episodes.map { it.toEpisode(this) },
)

/** One show: its episodes are a page of all of them, not "the newest five", so they are kept apart from the show. */
fun PodcastWire.toPodcastDetail(): PodcastDetail {
    val page = episodes.map { it.toEpisode(this) }
    val total = episodeTotal ?: maxOf(episodeCount, page.size)
    return PodcastDetail(
        podcast = toPodcast().copy(latest = emptyList(), episodeCount = maxOf(episodeCount, total)),
        feedUrl = feedUrl.orEmpty(),
        episodes = page,
        episodeTotal = total,
    )
}

/** A further page of the episodes of [of], the show as it is already known. */
fun EpisodePageWire.toEpisodePage(of: Podcast) = EpisodePage(
    episodes = episodes.map { it.toEpisode(of.id, of.title, of.cover) },
    total = total,
    offset = offset,
)

fun PodcastTopWire.toSuggestion() = PodcastSuggestion(
    id = id,
    title = title,
    author = author,
    cover = CoverReferences.of(coverUrl),
    feedUrl = feedUrl?.takeIf { it.isNotBlank() },
    genres = genres,
    episodeCount = episodeCount,
    itunesId = itunesId?.takeIf { it.isNotBlank() },
)

fun PodcastPreviewWire.toPreview() = PodcastPreview(
    title = title,
    author = author,
    description = description,
    cover = CoverReferences.of(coverUrl),
    feedUrl = feedUrl?.takeIf { it.isNotBlank() },
    itunesId = itunesId?.takeIf { it.isNotBlank() },
    genres = genres,
    episodeCount = episodeCount,
    episodes = previewEpisodes.map { PreviewEpisode(it.title, it.publishedAt, it.duration) },
    isSubscribed = isSubscribed,
    subscribedPodcastId = subscribedPodcastId,
)

fun AudiobookWire.toAudiobook() = Audiobook(
    id = id,
    title = title,
    author = author,
    narrator = narrator?.takeIf { it.isNotBlank() },
    description = description?.takeIf { it.isNotBlank() },
    cover = CoverReferences.of(coverUrl),
    durationSeconds = duration.finiteOrZero(),
    progress = progress?.toProgress(),
    series = series?.takeIf { it.name.isNotBlank() }?.let { BookSeries(it.name, it.sequence) },
    genres = genres,
)

fun AudiobookListWire.toBookshelf() = Bookshelf(books = books.map { it.toAudiobook() }, enabled = enabled)

/** The files in the order they are played, and the chapters in the order they are heard. */
fun AudiobookWire.toAudiobookDetail() = AudiobookDetail(
    book = toAudiobook(),
    files = tracks.map { BookFile(it.index, it.startOffset.finiteOrZero(), it.duration.finiteOrZero()) }.sortedBy { it.startOffsetSeconds },
    chapters = sections.map { Chapter(it.index, it.title, it.start.finiteOrZero()) }.sortedBy { it.startSeconds },
)

fun NotificationWire.toNotice(): Notice {
    val facts = metadata as? JsonObject
    return Notice(
        id = id,
        type = type,
        title = title,
        message = message?.takeIf { it.isNotBlank() },
        read = read,
        createdAt = createdAt,
        albumId = facts.text("albumId"),
        artistId = facts.text("artistId"),
        playlistId = facts.text("playlistId"),
    )
}

private fun JsonObject?.text(name: String): String? = (this?.get(name) as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf { it.isNotBlank() }

/** A journey's track: flat, with its cover under its own name. */
fun JourneyTrackWire.toTrack() = Track(
    id = id,
    title = title,
    albumId = albumId,
    albumTitle = albumTitle,
    artistId = artistId,
    artistName = artistName,
    coverArt = albumCoverUrl,
    durationSeconds = duration,
)

/** The whole journey in the order it is played: the first track, the ones in between, the last. */
fun VibePathWire.toTracks(): List<Track> = (listOfNotNull(startTrack) + path + listOfNotNull(endTrack)).map { it.toTrack() }.distinctBy { it.id }

private val KNOWN_TIERS = setOf("high", "medium", "explore", "wildcard")

private fun DiscoverEntryWire.toRow(pending: Boolean) = DiscoverRow(
    id = id,
    title = title,
    artist = artist,
    album = album,
    pending = pending,
    tier = tier?.takeIf { it in KNOWN_TIERS },
    previewUrl = previewUrl?.takeIf { it.startsWith("https://") },
)

/**
 * Only an entry the server calls available is a track: its id is a library id. The album id of an entry
 * is a MusicBrainz id and is not passed on as a library album, so nothing opens an album page with it.
 */
fun DiscoverWire.toDiscoverWeek() = DiscoverWeek(
    weekStart = weekStart,
    weekEnd = weekEnd,
    stale = stale,
    tracks = tracks.filter { it.available }.map {
        Track(id = it.id, title = it.title, albumTitle = it.album, artistName = it.artist, coverArt = it.coverUrl, durationSeconds = it.duration)
    },
    pending = tracks.filter { !it.available }.map { it.toRow(pending = true) },
    unavailable = unavailable.map { it.toRow(pending = false) },
)

private fun JsonElement?.asKey(): String? = (this as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() && it != "null" }

fun ReleaseWire.toRelease() = Release(
    key = id.asKey() ?: albumMbid,
    title = title,
    artistName = artistName,
    albumMbid = albumMbid,
    releaseDate = releaseDate,
    cover = CoverReferences.of(coverUrl),
    status = status,
    inLibrary = inLibrary,
    canRequest = canDownload && !inLibrary && albumMbid.isNotBlank(),
)

fun ReleaseRadarWire.toReleaseRadar() = ReleaseRadar(upcoming = upcoming.map { it.toRelease() }, recent = recent.map { it.toRelease() })
