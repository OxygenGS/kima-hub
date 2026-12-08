package io.github.oxygengs.kimahub.ui.detail

import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.offline.DownloadControl
import io.github.oxygengs.kimahub.ui.offline.downloadState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.EditButtons
import io.github.oxygengs.kimahub.ui.common.LibraryTrackRow
import io.github.oxygengs.kimahub.ui.common.MenuExtra
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.playlists.PlaylistNameDialog
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

@Composable
fun PlaylistScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: PlaylistViewModel = hiltViewModel()) {
    val loaded by viewModel.playlist.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val currentId = playerState.current?.id
    val detail = loaded.value
    val owner = detail?.playlist?.isOwner == true
    val editable = detail?.editable == true

    var editing by rememberSaveable { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var renaming by rememberSaveable { mutableStateOf(false) }
    var deleting by rememberSaveable { mutableStateOf(false) }
    val removeLabel = stringResource(R.string.action_remove_from_playlist)
    val saved by viewModel.download.collectAsStateWithLifecycle()
    val download = downloadState(LocalCapabilities.current.keepOffline, saved)

    DetailPage(
        title = detail?.playlist?.name.orEmpty(),
        loaded = loaded,
        onBack = onBack,
        onRefresh = { viewModel.playlist.load(force = true) },
        actions = {
            if (editable && detail?.tracks?.isNotEmpty() == true) {
                IconButton(onClick = {
                    // Rearranging is asked per entry, so the page first makes sure it has the entries as they are now.
                    if (!editing) viewModel.playlist.load(force = true)
                    editing = !editing
                }) {
                    if (editing) {
                        Icon(KimaIcons.Check, contentDescription = stringResource(R.string.action_done), tint = MaterialTheme.colorScheme.primary)
                    } else {
                        Icon(KimaIcons.Edit, contentDescription = stringResource(R.string.action_edit))
                    }
                }
            }
            if (owner) {
                Box {
                    IconButton(onClick = { menuOpen = true }) { Icon(KimaIcons.More, contentDescription = stringResource(R.string.action_menu)) }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                        DropdownMenuItem(
                            text = { Text(stringResource(R.string.action_rename)) },
                            leadingIcon = { Icon(KimaIcons.Edit, contentDescription = null) },
                            onClick = {
                                menuOpen = false
                                renaming = true
                            },
                        )
                        DropdownMenuItem(
                            text = { Text(stringResource(R.string.action_delete)) },
                            leadingIcon = { Icon(KimaIcons.Delete, contentDescription = null) },
                            onClick = {
                                menuOpen = false
                                deleting = true
                            },
                        )
                    }
                }
            }
        },
    ) { shown ->
        val playlist = shown.playlist
        val tracks = shown.tracks
        val seconds = tracks.sumOf { it.durationSeconds }
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            item {
                PageHeader(
                    picture = {
                        Cover(
                            playlist.covers.firstOrNull() ?: tracks.firstNotNullOfOrNull { it.coverArt },
                            size = 240.dp,
                            modifier = Modifier.size(200.dp),
                            shape = MaterialTheme.shapes.medium,
                            fallback = KimaIcons.Playlist,
                        )
                    },
                    title = playlist.name,
                    lines = listOf(
                        playlist.ownerName.takeIf { !playlist.isOwner && it.isNotBlank() }?.let { stringResource(R.string.playlist_by, it) }.orEmpty(),
                        joined(pluralStringResource(R.plurals.track_count, tracks.size, tracks.size), duration(seconds).takeIf { seconds > 0 }),
                    ),
                )
            }
            if (tracks.isEmpty()) {
                item { MessageBox(stringResource(R.string.library_empty), Modifier.fillParentMaxHeight(0.4f)) }
            } else {
                item {
                    PlayButtons(
                        onPlay = { player.play(tracks, shuffle = false) },
                        onShuffle = { player.shuffle(tracks) },
                        enabled = anyPlaysNow(tracks),
                    )
                }
                item { DownloadControl(download, name = playlist.name, onDownload = viewModel::download, onRemove = viewModel::removeDownload) }
                // By place, not by track: a playlist made elsewhere may hold the same track twice.
                itemsIndexed(tracks) { index, track ->
                    LibraryTrackRow(
                        track = track,
                        subtitle = joined(track.artistName, track.albumTitle),
                        onClick = { if (!editing) player.play(tracks, start = track) },
                        current = track.id == currentId,
                        extras = if (shown.editable) listOf(MenuExtra(removeLabel, KimaIcons.Delete) { viewModel.remove(index) }) else emptyList(),
                        trailing = if (editing && shown.editable) {
                            {
                                EditButtons(
                                    onUp = if (index > 0) ({ viewModel.move(index, -1) }) else null,
                                    onDown = if (index < tracks.lastIndex) ({ viewModel.move(index, 1) }) else null,
                                    onRemove = { viewModel.remove(index) },
                                )
                            }
                        } else {
                            null
                        },
                    )
                }
            }
        }
    }

    val name = detail?.playlist?.name.orEmpty()
    if (renaming) {
        PlaylistNameDialog(
            title = stringResource(R.string.action_rename),
            confirm = stringResource(R.string.action_save),
            initial = name,
            onConfirm = {
                renaming = false
                viewModel.rename(it)
            },
            onDismiss = { renaming = false },
        )
    }
    if (deleting) {
        AlertDialog(
            onDismissRequest = { deleting = false },
            title = { Text(stringResource(R.string.playlist_delete_title)) },
            text = { Text(stringResource(R.string.playlist_delete_body, name)) },
            confirmButton = {
                TextButton(onClick = {
                    deleting = false
                    viewModel.delete(onDeleted = onBack)
                }) { Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { deleting = false }) { Text(stringResource(R.string.action_cancel)) } },
        )
    }
}
