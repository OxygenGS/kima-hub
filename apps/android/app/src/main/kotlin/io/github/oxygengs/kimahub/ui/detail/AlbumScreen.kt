package io.github.oxygengs.kimahub.ui.detail

import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.offline.DownloadControl
import io.github.oxygengs.kimahub.ui.offline.downloadState
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.Leading
import io.github.oxygengs.kimahub.ui.common.LibraryTrackRow
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel

@Composable
fun AlbumScreen(player: PlayerViewModel, onBack: () -> Unit, onArtist: (String) -> Unit, viewModel: AlbumViewModel = hiltViewModel()) {
    val loaded by viewModel.album.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val saved by viewModel.download.collectAsStateWithLifecycle()
    val download = downloadState(LocalCapabilities.current.keepOffline, saved)
    DetailPage(
        title = loaded.value?.album?.title.orEmpty(),
        loaded = loaded,
        onBack = onBack,
        onRefresh = { viewModel.album.load(force = true) },
    ) { detail ->
        AlbumContent(detail, playerState.current?.id, player, onArtist) {
            DownloadControl(download, name = detail.album.title, onDownload = viewModel::download, onRemove = viewModel::removeDownload)
        }
    }
}

@Composable
private fun AlbumContent(detail: AlbumDetail, currentId: String?, player: PlayerViewModel, onArtist: (String) -> Unit, download: @Composable () -> Unit) {
    val album = detail.album
    val tracks = detail.tracks
    // Disc titles are shown only when the album has more than one disc.
    val discs = tracks.groupBy { it.discNumber ?: 1 }.toSortedMap()
    val seconds = tracks.sumOf { it.durationSeconds }

    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
        item {
            PageHeader(
                picture = { Cover(album.coverArt, size = 240.dp, modifier = Modifier.size(220.dp), shape = MaterialTheme.shapes.medium) },
                title = album.title,
                lines = listOf(
                    joined(album.type, album.year?.toString()),
                    joined(pluralStringResource(R.plurals.track_count, tracks.size, tracks.size), duration(seconds).takeIf { seconds > 0 }),
                ),
            ) {
                val artistId = album.artistId
                val name = album.artistName.ifBlank { stringResource(R.string.unknown_artist) }
                if (artistId != null) {
                    TextButton(onClick = { onArtist(artistId) }, contentPadding = PaddingValues(horizontal = 12.dp)) { Text(name) }
                } else {
                    Text(name, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        item {
            PlayButtons(
                onPlay = { player.play(tracks, shuffle = false) },
                onShuffle = { player.shuffle(tracks) },
                enabled = anyPlaysNow(tracks),
            )
        }
        item { download() }
        discs.forEach { (number, discTracks) ->
            if (discs.size > 1) {
                item {
                    Text(
                        joined(stringResource(R.string.album_disc, number.toString()), discTracks.firstNotNullOfOrNull { it.discSubtitle }),
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 4.dp).semantics { heading() },
                    )
                }
            }
            items(discTracks) { track ->
                LibraryTrackRow(
                    track = track,
                    // An artist is named per track only where it differs from the album's (a compilation).
                    subtitle = track.artistName.takeIf { it.isNotBlank() && it != album.artistName }.orEmpty(),
                    onClick = { player.play(tracks, start = track) },
                    leading = Leading.Number(track.trackNo),
                    current = track.id == currentId,
                )
            }
        }
    }
}
