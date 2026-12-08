package io.github.oxygengs.kimahub.ui.offline

import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.model.PlaylistDetail
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.SaveResult
import io.github.oxygengs.kimahub.core.offline.SavedGroupView
import io.github.oxygengs.kimahub.ui.common.Notices
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

/** One saved album, playlist or track as it stands now; null while it is not saved. */
fun Offline.group(key: String): Flow<SavedGroupView?> = groups.map { all -> all.firstOrNull { it.key == key } }.distinctUntilChanged()

/**
 * A page that could not be loaded and has no copy from earlier shows what the downloads know about it
 * instead, when it is downloaded: enough to see and play it.
 */
fun <T> Flow<Loaded<T>>.orSaved(saved: suspend () -> T?): Flow<Loaded<T>> = map { loaded ->
    if (loaded.value == null && loaded.failure != null) loaded.copy(value = saved()) else loaded
}

/** A downloaded album put together from what was kept with its tracks; null when it is not downloaded. */
suspend fun Offline.savedAlbum(id: String): AlbumDetail? {
    val key = GroupKind.ALBUM.key(id)
    val group = groups.first().firstOrNull { it.key == key } ?: return null
    val tracks = tracksOf(key).ifEmpty { return null }
    val artistId = tracks.map { it.artistId }.distinct().singleOrNull()
    return AlbumDetail(Album(id = id, title = group.title, artistId = artistId, artistName = group.subtitle, coverArt = group.coverArt), tracks)
}

/**
 * A downloaded playlist, as far as the downloads know it. Whose it is was not kept, so it is shown as
 * one that cannot be changed here; the page that the server gives says more.
 */
suspend fun Offline.savedPlaylist(id: String): PlaylistDetail? {
    val key = GroupKind.PLAYLIST.key(id)
    val group = groups.first().firstOrNull { it.key == key } ?: return null
    val tracks = tracksOf(key)
    return PlaylistDetail(Playlist(id = id, name = group.title, trackCount = tracks.size, ownerName = group.subtitle, covers = listOfNotNull(group.coverArt)), tracks)
}

/** Says what asking for a download did, when it did not simply start. */
fun Notices.tellSaved(result: SaveResult) = when (result) {
    SaveResult.Saved -> Unit
    SaveResult.NotAllowed -> tell(R.string.offline_not_allowed)
    SaveResult.NothingToSave -> tell(R.string.track_unavailable)
}

/** The playlist without [trackId], as the page shows it before the server has confirmed. */
fun PlaylistDetail.without(trackId: String): PlaylistDetail {
    val kept = tracks.indices.filter { tracks[it].id != trackId }
    return copy(
        playlist = playlist.copy(trackCount = kept.size),
        tracks = kept.map { tracks[it] },
        itemIds = if (itemIds.size == tracks.size) kept.map { itemIds[it] } else itemIds,
    )
}

/**
 * The playlist with [added] at its end, leaving out what it already has. The new entries have no name
 * of their own yet (the server gives those), so the list cannot be rearranged until it is read again.
 */
fun PlaylistDetail.with(added: List<Track>): PlaylistDetail {
    val new = added.distinctBy { it.id }.filter { track -> tracks.none { it.id == track.id } }
    return copy(playlist = playlist.copy(trackCount = tracks.size + new.size), tracks = tracks + new)
}
