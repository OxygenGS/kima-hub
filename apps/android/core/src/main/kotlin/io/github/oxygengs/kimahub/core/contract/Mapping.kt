package io.github.oxygengs.kimahub.core.contract

import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.Artist
import io.github.oxygengs.kimahub.core.model.ArtistDetail
import io.github.oxygengs.kimahub.core.model.Decade
import io.github.oxygengs.kimahub.core.model.FlowBatch
import io.github.oxygengs.kimahub.core.model.FlowChoice
import io.github.oxygengs.kimahub.core.model.Genre
import io.github.oxygengs.kimahub.core.model.LyricLine
import io.github.oxygengs.kimahub.core.model.Lyrics
import io.github.oxygengs.kimahub.core.model.Mix
import io.github.oxygengs.kimahub.core.model.MixDetail
import io.github.oxygengs.kimahub.core.model.Mood
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.model.PlaylistDetail
import io.github.oxygengs.kimahub.core.model.SearchResults
import io.github.oxygengs.kimahub.core.model.Track
import kotlinx.serialization.json.JsonPrimitive

/** From the server's shapes to the app's own. A title or year the owner corrected wins, as in the web app. */

fun ArtistWire.toArtist() = Artist(id = id, name = name, coverArt = coverArt, albumCount = albumCount, trackCount = trackCount)

fun AlbumWire.toAlbum(artistFallback: ArtistRefWire? = null): Album {
    val by = artist ?: artistFallback
    return Album(
        id = id,
        title = displayTitle ?: title,
        artistId = artistId ?: by?.id,
        artistName = by?.name.orEmpty(),
        year = displayYear ?: year,
        type = primaryType,
        coverArt = coverArt,
    )
}

fun TrackWire.toTrack(albumFallback: AlbumWire? = null): Track {
    val from = album ?: albumFallback
    return Track(
        id = id,
        title = displayTitle ?: title,
        albumId = albumId ?: from?.id,
        albumTitle = from?.let { it.displayTitle ?: it.title }.orEmpty(),
        artistId = from?.artistId ?: from?.artist?.id,
        artistName = from?.artist?.name.orEmpty(),
        coverArt = from?.coverArt,
        trackNo = displayTrackNo ?: trackNo,
        discNumber = discNumber,
        discSubtitle = discSubtitle,
        durationSeconds = duration,
        loudness = loudness,
        playable = !corrupt && missingSince == null && isAvailable != false,
    )
}

fun ArtistWire.toArtistDetail(): ArtistDetail {
    val self = ArtistRefWire(id = id, name = name)
    return ArtistDetail(
        artist = toArtist().let { if (it.albumCount == 0) it.copy(albumCount = albums.size) else it },
        bio = bio?.takeIf { it.isNotBlank() },
        genres = canonicalGenres,
        // The overview also lists albums the library does not hold; the app shows what can be played.
        albums = albums.filter { it.owned != false }.map { it.toAlbum(artistFallback = self) },
    )
}

fun AlbumWire.toAlbumDetail() = AlbumDetail(album = toAlbum(), tracks = tracks.map { it.toTrack(albumFallback = this) })

fun PlaylistWire.toPlaylist() = Playlist(
    id = id,
    name = name,
    trackCount = trackCount,
    ownerName = user?.username.orEmpty(),
    isOwner = isOwner,
    isSmart = isSmart,
    covers = items.mapNotNull { it.track?.album?.let { album -> album.coverArt ?: album.coverUrl } }.distinct().take(4),
)

fun PlaylistWire.toPlaylistDetail(): PlaylistDetail {
    val entries = items
        .filter { it.type == "track" }
        .sortedWith(compareBy({ it.rank == null }, { it.rank }))
        .mapNotNull { item -> item.track?.toTrackOrNull()?.let { item.id to it } }
    val tracks = entries.map { it.second }
    return PlaylistDetail(
        playlist = toPlaylist().copy(covers = tracks.mapNotNull { it.coverArt }.distinct().take(4)),
        tracks = tracks,
        itemIds = entries.map { it.first },
    )
}

fun PlaylistTrackWire.toTrackOrNull(): Track? = if (id == null) null else Track(
    id = id,
    title = displayTitle ?: title,
    albumId = albumId ?: album?.id,
    albumTitle = album?.let { it.displayTitle ?: it.title }.orEmpty(),
    artistId = album?.artistId ?: album?.artist?.id,
    artistName = album?.artist?.name.orEmpty(),
    coverArt = album?.coverArt ?: album?.coverUrl,
    trackNo = displayTrackNo ?: trackNo,
    discNumber = discNumber,
    discSubtitle = discSubtitle,
    durationSeconds = duration,
    loudness = loudness,
    playable = !corrupt && missingSince == null,
)

fun BootstrapWire.toAccount() = Account(
    userId = user.id,
    username = user.username,
    isAdmin = permissions.admin,
    canRequestAlbums = permissions.requestAlbums,
    canDownloadTracks = permissions.downloadTracks,
    canKeepOffline = permissions.keepOffline,
    language = settings.language,
    serverQuality = settings.playbackQuality,
    capabilities = capabilities.filterValues { it is JsonPrimitive && !it.isString && it.content == "true" }.keys,
    maxQueueLength = limits.maxQueueLength,
    serverVersion = version,
    apiLevel = apiLevel,
    keyName = apiKey?.name,
)

fun SearchArtistWire.toArtist() = Artist(id = id, name = name, coverArt = heroUrl)

fun SearchWire.toSearchResults() = SearchResults(
    artists = artists.map { it.toArtist() },
    albums = albums.map { it.toAlbum() },
    tracks = tracks.map { it.toTrack() },
)

/** Radio, Flow and "similar" do not say whether a file is missing; they only pick tracks that can be played. */
fun FlatTrackWire.toTrack() = Track(
    id = id,
    title = title,
    albumId = album?.id,
    albumTitle = album?.title.orEmpty(),
    artistId = artist?.id,
    artistName = artist?.name.orEmpty(),
    coverArt = album?.let { it.coverArt ?: it.coverUrl },
    trackNo = trackNo,
    durationSeconds = duration,
)

fun FlowWire.toFlowBatch() = FlowBatch(
    seedTrackId = seedTrackId,
    tracks = tracks.map { it.toTrack() },
    feedback = tracks.mapNotNull { track -> FlowChoice.fromWire(track.feedback)?.let { track.id to it } }.toMap(),
)

fun MixWire.toMix() = Mix(id = id, name = name, description = description, trackCount = trackCount, covers = coverUrls.take(4))

fun MixWire.toMixDetail(): MixDetail {
    val listed = tracks.mapNotNull { it.toTrackOrNull() }
    return MixDetail(mix = toMix().copy(covers = coverUrls.ifEmpty { listed.mapNotNull { it.coverArt }.distinct() }.take(4)), tracks = listed)
}

fun MoodWire.toMood() = Mood(id = id, name = name, trackCount = trackCount)

fun GenresWire.toGenres() = genres.filter { it.genre.isNotBlank() }.map { Genre(it.genre, it.count) }

fun DecadesWire.toDecades() = decades.filter { it.decade > 0 }.map { Decade(it.decade, it.count) }

/** The home screen is about music: audiobooks and podcasts in the list, and kinds added later, are left out. */
fun RecentlyListenedWire.toArtists() = items.filter { it.type == "artist" }.map { Artist(id = it.id, name = it.name, coverArt = it.coverArt) }

fun LyricsWire.toLyrics(): Lyrics = Lyrics(plain = plainLyrics?.takeIf { it.isNotBlank() }, lines = Lrc.parse(syncedLyrics))

/** Lyrics with times, as files carry them: `[mm:ss.xx] words`, one or more times in front of a line. */
object Lrc {
    private val stamp = Regex("""\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?]""")

    fun parse(text: String?): List<LyricLine> {
        if (text.isNullOrBlank()) return emptyList()
        val lines = mutableListOf<LyricLine>()
        for (raw in text.lineSequence()) {
            val stamps = mutableListOf<Long>()
            var rest = raw.trimStart()
            while (true) {
                val match = stamp.matchAt(rest, 0) ?: break
                val (minutes, seconds, fraction) = match.destructured
                // The part after the point is a fraction of a second: ".5", ".50" and ".500" are the same moment.
                val millis = if (fraction.isEmpty()) 0 else (fraction.padEnd(3, '0').take(3)).toLong()
                stamps += minutes.toLong() * 60_000 + seconds.toLong() * 1000 + millis
                rest = rest.substring(match.range.last + 1).trimStart()
            }
            // A line without a time is a header such as [ar: Artist], or not lyrics at all.
            stamps.forEach { lines += LyricLine(it, rest.trim()) }
        }
        return lines.sortedBy { it.atMillis }
    }

    /** The line that is being sung at [positionMillis], or -1 before the first. */
    fun lineAt(lines: List<LyricLine>, positionMillis: Long): Int {
        var low = 0
        var high = lines.size - 1
        var found = -1
        while (low <= high) {
            val middle = (low + high) ushr 1
            if (lines[middle].atMillis <= positionMillis) {
                found = middle
                low = middle + 1
            } else {
                high = middle - 1
            }
        }
        return found
    }
}
