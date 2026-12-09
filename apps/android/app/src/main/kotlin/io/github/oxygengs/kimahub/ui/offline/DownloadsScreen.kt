package io.github.oxygengs.kimahub.ui.offline

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.SavedGroupView
import io.github.oxygengs.kimahub.core.theme.KimaTokens
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/** Everything that is kept on the device, how far along it is, and what holds up the rest. */
@Composable
fun DownloadsScreen(
    player: PlayerViewModel,
    onBack: () -> Unit,
    onAlbum: (String) -> Unit,
    onPlaylist: (String) -> Unit,
    viewModel: DownloadsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    DownloadsContent(
        state = state,
        onBack = onBack,
        onOpen = { group ->
            when (group.kind) {
                GroupKind.ALBUM -> onAlbum(group.refId)
                GroupKind.PLAYLIST -> onPlaylist(group.refId)
                GroupKind.TRACK -> viewModel.tracks(group) { tracks -> player.play(tracks) }
                GroupKind.EPISODE -> viewModel.episode(group, player::playEpisode)
            }
        },
        onRemove = viewModel::remove,
        onTryAgain = viewModel::tryAgain,
    )
}

/** The page itself, drawn from [state] alone. */
@Composable
fun DownloadsContent(
    state: DownloadsState,
    onBack: () -> Unit,
    onOpen: (SavedGroupView) -> Unit,
    onRemove: (SavedGroupView) -> Unit,
    onTryAgain: () -> Unit,
) {
    var removing by remember { mutableStateOf<SavedGroupView?>(null) }
    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.offline_downloads), onBack = onBack)
        val groups = state.groups
        when {
            groups == null -> LoadingBox()
            else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.widthIn(max = 720.dp).fillMaxSize()) {
                    item { Summary(state) }
                    if (groups.isEmpty()) {
                        item { NothingYet(Modifier.fillParentMaxHeight(0.6f)) }
                    } else {
                        items(groups, key = { it.key }) { group ->
                            GroupRow(group, onClick = { onOpen(group) }, onRemove = { removing = group }, onTryAgain = onTryAgain)
                        }
                    }
                }
            }
        }
    }
    removing?.let { group ->
        RemoveDownloadDialog(
            name = group.title,
            episode = group.kind == GroupKind.EPISODE,
            onConfirm = {
                removing = null
                onRemove(group)
            },
            onDismiss = { removing = null },
        )
    }
}

/** The lines above the list: room used, what is going on, and what waits to be sent. */
@Composable
private fun Summary(state: DownloadsState) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (state.groups?.isNotEmpty() == true) {
            val used = readableBytes(state.usedBytes)
            Text(
                state.limitBytes?.let { stringResource(R.string.offline_used_of, used, readableLimit(it)) } ?: stringResource(R.string.offline_used, used),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (state.running) {
            Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(stringResource(R.string.offline_notification_title), style = MaterialTheme.typography.bodyMedium)
                val fraction = state.fraction
                if (fraction != null) {
                    LinearProgressIndicator(progress = { fraction }, modifier = Modifier.fillMaxWidth().height(3.dp), trackColor = MaterialTheme.colorScheme.outlineVariant)
                } else {
                    LinearProgressIndicator(Modifier.fillMaxWidth().height(3.dp), trackColor = MaterialTheme.colorScheme.outlineVariant)
                }
            }
        }
        state.reason?.let { reason ->
            val problem = reason == WaitingReason.DeviceFull || reason == WaitingReason.StorageLimit
            Line(
                icon = if (problem) KimaIcons.Warning else KimaIcons.Download,
                tint = if (problem) KimaTokens.Warning else MaterialTheme.colorScheme.onSurfaceVariant,
                text = stringResource(
                    when (reason) {
                        WaitingReason.Wifi -> R.string.offline_waiting_wifi
                        WaitingReason.Connection -> R.string.offline_waiting_connection
                        WaitingReason.StorageLimit -> R.string.offline_storage_full
                        WaitingReason.DeviceFull -> R.string.offline_device_full
                        WaitingReason.Soon -> R.string.offline_waiting
                    },
                ),
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        if (state.pending > 0) {
            Line(KimaIcons.Refresh, MaterialTheme.colorScheme.onSurfaceVariant, pluralStringResource(R.plurals.offline_pending_count, state.pending, state.pending))
        }
    }
}

@Composable
private fun Line(icon: ImageVector, tint: Color, text: String, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
    }
}

@Composable
private fun NothingYet(modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(KimaIcons.Download, contentDescription = null, tint = MaterialTheme.colorScheme.outline, modifier = Modifier.size(40.dp))
        Spacer(Modifier.height(16.dp))
        Text(stringResource(R.string.offline_empty_title), style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center, modifier = Modifier.semantics { heading() })
        Spacer(Modifier.height(8.dp))
        Text(
            stringResource(R.string.offline_empty_detail),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

/**
 * One saved album, playlist or track: what it is, how much of it is on the device and how much room it
 * takes, and in words what went wrong with the rest, with the way to try that again.
 */
@Composable
private fun GroupRow(group: SavedGroupView, onClick: () -> Unit, onRemove: () -> Unit, onTryAgain: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 72.dp).padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(
            group.coverArt,
            size = 56.dp,
            modifier = Modifier.size(56.dp),
            fallback = when (group.kind) {
                GroupKind.ALBUM -> KimaIcons.Album
                GroupKind.PLAYLIST -> KimaIcons.Playlist
                GroupKind.TRACK -> KimaIcons.Note
                GroupKind.EPISODE -> KimaIcons.Podcast
            },
        )
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(group.title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (group.subtitle.isNotBlank()) {
                Text(group.subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text(
                joined(
                    // An episode is one file: whether it is there says more than "1 of 1".
                    when {
                        group.kind != GroupKind.EPISODE -> tracksDownloaded(group.done, group.tracks)
                        group.complete -> stringResource(R.string.offline_downloaded)
                        group.failed > 0 || group.gone > 0 -> null
                        else -> stringResource(R.string.offline_waiting)
                    },
                    readableBytes(group.bytes).takeIf { group.bytes > 0 },
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (group.gone > 0) Trouble(stringResource(R.string.offline_gone))
            if (group.failed > 0) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Trouble(stringResource(R.string.offline_failed), Modifier.weight(1f, fill = false))
                    TextButton(onClick = onTryAgain, contentPadding = PaddingValues(horizontal = 12.dp)) { Text(stringResource(R.string.offline_try_again)) }
                }
            }
        }
        IconButton(onClick = onRemove) {
            Icon(KimaIcons.Delete, contentDescription = stringResource(R.string.offline_remove_download), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun Trouble(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = KimaTokens.Warning, modifier = modifier)
}
