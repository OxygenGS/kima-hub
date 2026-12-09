package io.github.oxygengs.kimahub.ui.common

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/** Something a page adds to a track's menu: taking it out of the playlist that is shown, for one. */
data class MenuExtra(val label: String, val icon: ImageVector, val onClick: () -> Unit)

/** The menu of one track, opened from wherever that track is shown. */
@Stable
class TrackMenuState {
    var track by mutableStateOf<Track?>(null)
        private set
    var extras by mutableStateOf<List<MenuExtra>>(emptyList())
        private set

    fun open(track: Track, extras: List<MenuExtra> = emptyList()) {
        this.extras = extras
        this.track = track
    }

    fun close() {
        track = null
    }
}

val LocalTrackMenu = staticCompositionLocalOf { TrackMenuState() }

/** What the menu of a track offers about keeping that track on the device. */
enum class TrackDownload {
    /** Nothing: the account may not keep music. */
    Hidden,

    /** The track can be downloaded. */
    Offer,

    /** The track was downloaded by itself and can be removed. */
    Remove,

    /** The track is on the device because an album or playlist it is in was downloaded. */
    WithOthers,
}

/** What the menu of a track can do. Each closes the menu first. */
class TrackMenuActions(
    val liked: (Track) -> Boolean,
    val onLike: (Track) -> Unit,
    val onPlayNext: (Track) -> Unit,
    val onAddToQueue: (Track) -> Unit,
    val onAddToPlaylist: (Track) -> Unit,
    val onAlbum: (String) -> Unit,
    val onArtist: (String) -> Unit,
    val onSimilar: (Track) -> Unit,
    val onFlow: (Track) -> Unit,
    val download: (Track) -> TrackDownload = { TrackDownload.Hidden },
    val onDownload: (Track) -> Unit = {},
    val onRemoveDownload: (Track) -> Unit = {},
    /** A path that starts at the track and ends on one chosen next. Offered where the server can search by sound. */
    val onSongPath: (Track) -> Unit = {},
)

/** The sheet that comes up from the bottom with everything that can be done with one track. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TrackMenuSheet(state: TrackMenuState, actions: TrackMenuActions) {
    val track = state.track ?: return
    val capabilities = LocalCapabilities.current
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    fun then(action: () -> Unit): () -> Unit = {
        state.close()
        action()
    }
    ModalBottomSheet(
        onDismissRequest = state::close,
        sheetState = sheet,
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Cover(track.coverArt, size = 48.dp, modifier = Modifier.size(48.dp), fallback = KimaIcons.Note)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(track.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        joined(track.artistName.ifBlank { stringResource(R.string.unknown_artist) }, track.albumTitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            HorizontalDivider(Modifier.padding(vertical = 8.dp), color = MaterialTheme.colorScheme.outlineVariant)
            if (capabilities.likes) {
                val liked = actions.liked(track)
                MenuRow(
                    if (liked) KimaIcons.Heart else KimaIcons.HeartOutline,
                    stringResource(if (liked) R.string.action_unlike else R.string.action_like),
                    then { actions.onLike(track) },
                )
            }
            MenuRow(KimaIcons.PlayNext, stringResource(R.string.action_play_next), then { actions.onPlayNext(track) }, enabled = track.playable)
            MenuRow(KimaIcons.Queue, stringResource(R.string.action_add_to_queue), then { actions.onAddToQueue(track) }, enabled = track.playable)
            MenuRow(KimaIcons.PlaylistAdd, stringResource(R.string.action_add_to_playlist), then { actions.onAddToPlaylist(track) })
            when (actions.download(track)) {
                TrackDownload.Hidden -> Unit
                TrackDownload.Offer -> MenuRow(KimaIcons.Download, stringResource(R.string.offline_download), then { actions.onDownload(track) }, enabled = track.playable)
                TrackDownload.Remove -> MenuRow(KimaIcons.Delete, stringResource(R.string.offline_remove_download), then { actions.onRemoveDownload(track) })
                TrackDownload.WithOthers -> MenuRow(KimaIcons.Downloaded, stringResource(R.string.offline_downloaded), onClick = {}, enabled = false)
            }
            track.albumId?.let { id -> MenuRow(KimaIcons.Album, stringResource(R.string.action_go_to_album), then { actions.onAlbum(id) }) }
            track.artistId?.let { id -> MenuRow(KimaIcons.Person, stringResource(R.string.action_go_to_artist), then { actions.onArtist(id) }) }
            if (capabilities.vibe) {
                MenuRow(KimaIcons.Similar, stringResource(R.string.action_similar_tracks), then { actions.onSimilar(track) })
                MenuRow(KimaIcons.Flow, stringResource(R.string.action_flow_from_here), then { actions.onFlow(track) }, enabled = track.playable)
            }
            if (capabilities.soundSearch) {
                MenuRow(KimaIcons.Path, stringResource(R.string.song_path_from_here), then { actions.onSongPath(track) })
            }
            state.extras.forEach { extra -> MenuRow(extra.icon, extra.label, then(extra.onClick)) }
        }
    }
}

@Composable
fun MenuRow(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val tint = if (enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.38f)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .heightIn(min = 52.dp)
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = if (enabled) MaterialTheme.colorScheme.onSurfaceVariant else tint, modifier = Modifier.size(22.dp))
        Spacer(Modifier.width(18.dp))
        Text(label, style = MaterialTheme.typography.bodyLarge, color = tint)
    }
}
