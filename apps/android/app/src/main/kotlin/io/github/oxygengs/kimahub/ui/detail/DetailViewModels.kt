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
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.offline.SavedGroupView
import io.github.oxygengs.kimahub.ui.offline.group
import io.github.oxygengs.kimahub.ui.offline.orSaved
import io.github.oxygengs.kimahub.ui.offline.savedAlbum
import io.github.oxygengs.kimahub.ui.offline.savedPlaylist
import io.github.oxygengs.kimahub.ui.offline.tellSaved
import io.github.oxygengs.kimahub.ui.offline.without
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.shell.AlbumRoute
import io.github.oxygengs.kimahub.ui.shell.ArtistRoute
import io.github.oxygengs.kimahub.ui.shell.PlaylistRoute
import javax.inject.Inject
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * An album, and its download. Without a connection and without a copy from earlier, the page is put
 * together from what was downloaded.
 */
@HiltViewModel
class AlbumViewModel @Inject constructor(library: Library, private val offline: Offline, private val notices: Notices, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<AlbumRoute>().id
    private val key = GroupKind.ALBUM.key(id)
    val album = LoadedSource<AlbumDetail>(viewModelScope) { force -> library.album(id, force).orSaved { offline.savedAlbum(id) } }.also { it.load() }

    /** The album as the downloads have it; null while it is not downloaded. */
    val download: StateFlow<SavedGroupView?> = offline.group(key).stateIn(viewModelScope, SharingStarted.Eagerly, null)

    fun download() {
        val detail = album.state.value.value ?: return
        viewModelScope.launch { notices.tellSaved(offline.saveAlbum(detail)) }
    }

    fun removeDownload() {
        viewModelScope.launch { offline.remove(key) }
    }
}

@HiltViewModel
class ArtistViewModel @Inject constructor(library: Library, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<ArtistRoute>().id
    val artist = LoadedSource<ArtistDetail>(viewModelScope) { force -> library.artist(id, force) }.also { it.load() }
}

/**
 * A playlist, its download, and the changes its owner makes to it. A change shows at once and is sent
 * to the server right after, one at a time; when the server refuses, the page shows the playlist as it
 * really is again.
 *
 * Without a connection a track can still be taken out: that is written down and sent later (see
 * [Outbox]). A new name, another order and deleting the playlist need the server, and say so.
 */
@HiltViewModel
class PlaylistViewModel @Inject constructor(
    private val library: Library,
    private val notices: Notices,
    private val offline: Offline,
    private val outbox: Outbox,
    private val connectivity: Connectivity,
    saved: SavedStateHandle,
) : ViewModel() {
    private val id = saved.toRoute<PlaylistRoute>().id
    private val key = GroupKind.PLAYLIST.key(id)
    val playlist = LoadedSource<PlaylistDetail>(viewModelScope) { force -> library.playlist(id, force).orSaved { offline.savedPlaylist(id) } }.also { it.load() }

    /** The playlist as the downloads have it; null while it is not downloaded. */
    val download: StateFlow<SavedGroupView?> = offline.group(key).stateIn(viewModelScope, SharingStarted.Eagerly, null)

    private val changes = Mutex()

    fun download() {
        val detail = playlist.state.value.value ?: return
        viewModelScope.launch { notices.tellSaved(offline.savePlaylist(detail)) }
    }

    fun removeDownload() {
        viewModelScope.launch { offline.remove(key) }
    }

    fun rename(name: String) {
        if (needsConnection()) return
        change({ it.copy(playlist = it.playlist.copy(name = name)) }) { library.renamePlaylist(id, name) }
    }

    /** Takes the entry at [index] out. */
    fun remove(index: Int) {
        val detail = playlist.state.value.value ?: return
        val track = detail.tracks.getOrNull(index) ?: return
        playlist.change { it.without(track.id) }
        viewModelScope.launch {
            // Null: not asked at all, because there is no connection to ask over.
            val answer = changes.withLock { if (connectivity.offline.value) null else library.removeFromPlaylist(id, track.id) }
            val failure = (answer as? Outcome.Failed)?.failure
            when {
                answer == null || failure is Failure.Unreachable -> {
                    outbox.playlistRemoveLater(id, track.id)
                    library.amendPlaylist(id, otherwise = detail) { it.without(track.id) }
                    notices.tell(R.string.offline_pending_changes)
                }
                failure != null -> {
                    notices.failed(failure)
                    playlist.load(force = true)
                }
            }
        }
    }

    /** True, and said, when there is no connection for a change that cannot wait for one. */
    private fun needsConnection(): Boolean {
        if (!connectivity.offline.value) return false
        notices.tell(R.string.offline_needs_connection)
        return true
    }

    /** Moves the entry at [index] one place up ([by] -1) or down (+1). */
    fun move(index: Int, by: Int) {
        if (needsConnection()) return
        val detail = playlist.state.value.value ?: return
        val to = index + by
        // A copy saved by an older version of the app does not name its entries: it cannot be rearranged until it is renewed.
        if (index !in detail.tracks.indices || to !in detail.tracks.indices || detail.itemIds.size != detail.tracks.size) return
        val item = detail.itemIds[index]
        val after = detail.itemIds.filterIndexed { place, _ -> place != index }.getOrNull(to - 1)
        change({ it.moved(index, to) }) { library.movePlaylistItem(id, item, after) }
    }

    fun delete(onDeleted: () -> Unit) {
        if (needsConnection()) return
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

    private fun PlaylistDetail.moved(from: Int, to: Int): PlaylistDetail =
        copy(tracks = tracks.toMutableList().apply { add(to, removeAt(from)) }, itemIds = itemIds.toMutableList().apply { add(to, removeAt(from)) })
}
