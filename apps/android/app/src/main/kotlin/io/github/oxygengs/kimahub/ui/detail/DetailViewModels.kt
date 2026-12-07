package io.github.oxygengs.kimahub.ui.detail

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.ArtistDetail
import io.github.oxygengs.kimahub.core.model.PlaylistDetail
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.shell.AlbumRoute
import io.github.oxygengs.kimahub.ui.shell.ArtistRoute
import io.github.oxygengs.kimahub.ui.shell.PlaylistRoute
import javax.inject.Inject
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

@HiltViewModel
class AlbumViewModel @Inject constructor(library: Library, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<AlbumRoute>().id
    val album = LoadedSource<AlbumDetail>(viewModelScope) { force -> library.album(id, force) }.also { it.load() }
}

@HiltViewModel
class ArtistViewModel @Inject constructor(library: Library, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<ArtistRoute>().id
    val artist = LoadedSource<ArtistDetail>(viewModelScope) { force -> library.artist(id, force) }.also { it.load() }
}

/**
 * A playlist, and the changes its owner makes to it. A change shows at once and is sent to the server
 * right after, one at a time; when the server refuses, the page shows the playlist as it really is again.
 */
@HiltViewModel
class PlaylistViewModel @Inject constructor(private val library: Library, private val notices: Notices, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<PlaylistRoute>().id
    val playlist = LoadedSource<PlaylistDetail>(viewModelScope) { force -> library.playlist(id, force) }.also { it.load() }

    private val changes = Mutex()

    fun rename(name: String) = change({ it.copy(playlist = it.playlist.copy(name = name)) }) { library.renamePlaylist(id, name) }

    /** Takes the entry at [index] out. */
    fun remove(index: Int) {
        val detail = playlist.state.value.value ?: return
        val track = detail.tracks.getOrNull(index) ?: return
        change({ it.without(track.id) }) { library.removeFromPlaylist(id, track.id) }
    }

    /** Moves the entry at [index] one place up ([by] -1) or down (+1). */
    fun move(index: Int, by: Int) {
        val detail = playlist.state.value.value ?: return
        val to = index + by
        // A copy saved by an older version of the app does not name its entries: it cannot be rearranged until it is renewed.
        if (index !in detail.tracks.indices || to !in detail.tracks.indices || detail.itemIds.size != detail.tracks.size) return
        val item = detail.itemIds[index]
        val after = detail.itemIds.filterIndexed { place, _ -> place != index }.getOrNull(to - 1)
        change({ it.moved(index, to) }) { library.movePlaylistItem(id, item, after) }
    }

    fun delete(onDeleted: () -> Unit) {
        viewModelScope.launch {
            when (val answer = changes.withLock { library.deletePlaylist(id) }) {
                is Outcome.Ok -> onDeleted()
                is Outcome.Failed -> notices.failed(answer.failure)
            }
        }
    }

    private fun change(here: (PlaylistDetail) -> PlaylistDetail, onServer: suspend () -> Outcome<Unit>) {
        playlist.change(here)
        viewModelScope.launch {
            val answer = changes.withLock { onServer() }
            if (answer is Outcome.Failed) {
                notices.failed(answer.failure)
                playlist.load(force = true)
            }
        }
    }

    private fun PlaylistDetail.without(trackId: String): PlaylistDetail {
        val kept = tracks.indices.filter { tracks[it].id != trackId }
        return copy(
            playlist = playlist.copy(trackCount = kept.size),
            tracks = kept.map { tracks[it] },
            itemIds = if (itemIds.size == tracks.size) kept.map { itemIds[it] } else itemIds,
        )
    }

    private fun PlaylistDetail.moved(from: Int, to: Int): PlaylistDetail =
        copy(tracks = tracks.toMutableList().apply { add(to, removeAt(from)) }, itemIds = itemIds.toMutableList().apply { add(to, removeAt(from)) })
}
