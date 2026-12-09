package io.github.oxygengs.kimahub.ui.library

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.paging.LoadState
import androidx.paging.compose.LazyPagingItems
import androidx.paging.compose.collectAsLazyPagingItems
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.LoadFailed
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.ui.common.AlbumTile
import io.github.oxygengs.kimahub.ui.common.ArtistTile
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.LibraryTrackRow
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.NoticeBar
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.notifications.NotificationBell
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

private enum class LibraryTab(val label: Int) {
    Albums(R.string.library_albums),
    Artists(R.string.library_artists),
    Tracks(R.string.library_tracks),
    Playlists(R.string.library_playlists),
}

/** The words for a failure, when there is nothing to show instead. */
@Composable
fun failureText(failure: Failure?): String = stringResource(
    when {
        failure !is Failure.Unreachable -> R.string.library_load_failed
        // Without a connection there is nothing to check: the page says what it needs.
        LocalOffline.current -> R.string.offline_needs_connection
        else -> R.string.error_unreachable
    },
)

@Composable
fun LibraryScreen(
    player: PlayerViewModel,
    onAlbum: (String) -> Unit,
    onArtist: (String) -> Unit,
    onPlaylist: (String) -> Unit,
    onSettings: () -> Unit,
    onLiked: () -> Unit = {},
    onNewPlaylist: () -> Unit = {},
    onDownloads: () -> Unit = {},
    onPodcasts: () -> Unit = {},
    onAudiobooks: () -> Unit = {},
    unread: Int = 0,
    onNotifications: () -> Unit = {},
    viewModel: LibraryViewModel = hiltViewModel(),
) {
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val albums = viewModel.albums.collectAsLazyPagingItems()
    val artists = viewModel.artists.collectAsLazyPagingItems()
    val tracks = viewModel.tracks.collectAsLazyPagingItems()
    val playlists by viewModel.playlists.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val currentId = playerState.current?.id

    // Each list keeps its place while another tab is looked at.
    val albumGrid = rememberLazyGridState()
    val artistGrid = rememberLazyGridState()
    val trackList = rememberLazyListState()
    val playlistList = rememberLazyListState()

    // A playlist made, renamed or deleted on another page is there when this one comes back.
    LifecycleResumeEffect(Unit) {
        viewModel.playlists.load()
        onPauseOrDispose {}
    }

    Column(Modifier.fillMaxSize()) {
        val capabilities = LocalCapabilities.current
        TopBar(stringResource(R.string.nav_library), onBack = null) {
            if (capabilities.notifications) NotificationBell(unread, onNotifications)
            IconButton(onClick = onSettings) { Icon(KimaIcons.Settings, contentDescription = stringResource(R.string.nav_settings)) }
        }
        // Listening that is not music has its own places, as on the web; each only where the server has it.
        if (capabilities.podcasts || capabilities.audiobooks) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (capabilities.podcasts) PlaceChip(KimaIcons.Podcast, stringResource(R.string.podcasts_title), onPodcasts)
                if (capabilities.audiobooks) PlaceChip(KimaIcons.Book, stringResource(R.string.audiobooks_title), onAudiobooks)
            }
        }
        Tabs(selected = tab, onSelect = { tab = it })
        when (LibraryTab.entries[tab]) {
            LibraryTab.Albums -> PagedPage(albums) {
                Grid(albumGrid, albums.itemCount) { index ->
                    albums[index]?.let { album -> AlbumTile(album.title, joined(album.artistName, album.year?.toString()), album.coverArt, onClick = { onAlbum(album.id) }) }
                }
            }
            LibraryTab.Artists -> PagedPage(artists) {
                Grid(artistGrid, artists.itemCount) { index ->
                    artists[index]?.let { artist ->
                        ArtistTile(artist.name, pluralStringResource(R.plurals.album_count, artist.albumCount, artist.albumCount), artist.coverArt, onClick = { onArtist(artist.id) })
                    }
                }
            }
            LibraryTab.Tracks -> PagedPage(tracks) {
                TrackList(trackList, tracks.itemCount) { index ->
                    tracks[index]?.let { track ->
                        LibraryTrackRow(
                            track = track,
                            subtitle = joined(track.artistName, track.albumTitle),
                            onClick = { player.playFromLibrary(track) },
                            current = track.id == currentId,
                        )
                    }
                }
            }
            LibraryTab.Playlists -> PlaylistsPage(playlists, playlistList, onPlaylist, onLiked, onNewPlaylist, onDownloads, onRefresh = { viewModel.playlists.load(force = true) })
        }
    }
}

@Composable
private fun Tabs(selected: Int, onSelect: (Int) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        LibraryTab.entries.forEachIndexed { index, tab ->
            val isSelected = index == selected
            Text(
                text = stringResource(tab.label),
                style = MaterialTheme.typography.labelLarge,
                color = if (isSelected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                modifier = Modifier
                    .clip(CircleShape)
                    .background(if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh)
                    .clickable(role = Role.Tab) { onSelect(index) }
                    .semantics { this.selected = isSelected }
                    .heightIn(min = 40.dp)
                    .padding(horizontal = 18.dp, vertical = 10.dp),
            )
        }
    }
}

/**
 * A long list from the cache, with the server behind it: a spinner only when there is nothing yet, the
 * saved list with a line above it when the server cannot be reached, and pulling down to ask again.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <T : Any> PagedPage(items: LazyPagingItems<T>, content: @Composable () -> Unit) {
    val refresh = items.loadState.refresh
    var pulled by remember { mutableStateOf(false) }
    LaunchedEffect(refresh) { if (refresh !is LoadState.Loading) pulled = false }

    PullToRefreshBox(
        isRefreshing = pulled && refresh is LoadState.Loading,
        onRefresh = {
            pulled = true
            items.refresh()
        },
        modifier = Modifier.fillMaxSize(),
    ) {
        val failure = ((refresh as? LoadState.Error)?.error as? LoadFailed)?.failure
        when {
            items.itemCount > 0 -> Column(Modifier.fillMaxSize()) {
                if (refresh is LoadState.Error && !LocalOffline.current) NoticeBar(stringResource(R.string.library_offline))
                content()
            }
            refresh is LoadState.Loading -> LoadingBox()
            refresh is LoadState.Error -> MessageBox(failureText(failure), onRetry = { items.retry() })
            else -> MessageBox(stringResource(R.string.library_empty))
        }
    }
}

@Composable
private fun Grid(state: LazyGridState, count: Int, item: @Composable (Int) -> Unit) {
    LazyVerticalGrid(
        columns = GridCells.Adaptive(minSize = 150.dp),
        state = state,
        contentPadding = PaddingValues(start = 10.dp, end = 10.dp, top = 4.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        items(count) { index -> item(index) }
    }
}

@Composable
private fun TrackList(state: LazyListState, count: Int, item: @Composable (Int) -> Unit) {
    LazyColumn(state = state, contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
        items(count) { index -> item(index) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PlaylistsPage(
    loaded: Loaded<List<Playlist>>,
    state: LazyListState,
    onPlaylist: (String) -> Unit,
    onLiked: () -> Unit,
    onNewPlaylist: () -> Unit,
    onDownloads: () -> Unit,
    onRefresh: () -> Unit,
) {
    var pulled by remember { mutableStateOf(false) }
    LaunchedEffect(loaded.refreshing) { if (!loaded.refreshing) pulled = false }
    val likes = LocalCapabilities.current.likes
    val downloads = LocalCapabilities.current.keepOffline
    PullToRefreshBox(
        isRefreshing = pulled && loaded.refreshing,
        onRefresh = {
            pulled = true
            onRefresh()
        },
        modifier = Modifier.fillMaxSize(),
    ) {
        val playlists = loaded.value
        Column(Modifier.fillMaxSize()) {
            if (playlists != null && loaded.failure != null && !LocalOffline.current) NoticeBar(stringResource(R.string.library_offline))
            LazyColumn(state = state, contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
                // Always there, whatever the server says: the two lists every account has a use for.
                item { FixedRow(KimaIcons.Add, stringResource(R.string.playlist_new), onNewPlaylist) }
                if (likes) item { FixedRow(KimaIcons.Heart, stringResource(R.string.liked_title), onLiked) }
                if (downloads) item { FixedRow(KimaIcons.Download, stringResource(R.string.offline_downloads), onDownloads) }
                when {
                    playlists == null && loaded.failure != null -> item { MessageBox(failureText(loaded.failure), Modifier.fillParentMaxHeight(0.6f), onRetry = onRefresh) }
                    playlists == null -> item { LoadingBox(Modifier.fillParentMaxHeight(0.6f)) }
                    playlists.isEmpty() -> item { MessageBox(stringResource(R.string.playlists_empty), Modifier.fillParentMaxHeight(0.6f)) }
                    else -> items(playlists, key = { it.id }) { playlist -> PlaylistRow(playlist, onClick = { onPlaylist(playlist.id) }) }
                }
            }
        }
    }
}

/** A way to another place of the library: podcasts, audiobooks. */
@Composable
internal fun PlaceChip(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .clip(androidx.compose.foundation.shape.CircleShape)
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 40.dp)
            .padding(start = 12.dp, end = 16.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(label, style = MaterialTheme.typography.labelLarge, maxLines = 1)
    }
}

@Composable
private fun FixedRow(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(56.dp).clip(MaterialTheme.shapes.extraSmall).background(MaterialTheme.colorScheme.surfaceContainerHigh), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
        }
        Spacer(Modifier.width(12.dp))
        Text(label, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        Icon(KimaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
    }
}

@Composable
private fun PlaylistRow(playlist: Playlist, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(playlist.covers.firstOrNull(), size = 56.dp, modifier = Modifier.size(56.dp), fallback = KimaIcons.Playlist)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(playlist.name, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                joined(
                    pluralStringResource(R.plurals.track_count, playlist.trackCount, playlist.trackCount),
                    playlist.ownerName.takeIf { !playlist.isOwner && it.isNotBlank() }?.let { stringResource(R.string.playlist_by, it) },
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Icon(KimaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
    }
}
