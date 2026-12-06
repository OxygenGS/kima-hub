package io.github.oxygengs.kimahub.core.contract

import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.Artist
import io.github.oxygengs.kimahub.core.model.ArtistDetail
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.model.PlaylistDetail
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
    val tracks = items
        .filter { it.type == "track" && it.track?.id != null }
        .sortedWith(compareBy({ it.rank == null }, { it.rank }))
        .map { it.track!!.toTrack() }
    return PlaylistDetail(playlist = toPlaylist().copy(covers = tracks.mapNotNull { it.coverArt }.distinct().take(4)), tracks = tracks)
}

private fun PlaylistTrackWire.toTrack() = Track(
    id = id!!,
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
    language = settings.language,
    serverQuality = settings.playbackQuality,
    capabilities = capabilities.filterValues { it is JsonPrimitive && !it.isString && it.content == "true" }.keys,
    maxQueueLength = limits.maxQueueLength,
    serverVersion = version,
    apiLevel = apiLevel,
    keyName = apiKey?.name,
)
