package io.github.oxygengs.kimahub.ui.detail

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.Leading
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.TrackRow
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

@Composable
fun PlaylistScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: PlaylistViewModel = hiltViewModel()) {
    val loaded by viewModel.playlist.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val currentId = playerState.current?.id
    DetailPage(
        title = loaded.value?.playlist?.name.orEmpty(),
        loaded = loaded,
        onBack = onBack,
        onRefresh = { viewModel.playlist.load(force = true) },
    ) { detail ->
        val playlist = detail.playlist
        val tracks = detail.tracks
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
                        enabled = tracks.any { it.playable },
                    )
                }
                // By place, not by track: the same track may be in a playlist twice.
                itemsIndexed(tracks) { _, track ->
                    TrackRow(
                        title = track.title,
                        subtitle = joined(track.artistName, track.albumTitle),
                        durationSeconds = track.durationSeconds,
                        onClick = { player.play(tracks, start = track) },
                        leading = Leading.Picture(track.coverArt),
                        playable = track.playable,
                        current = track.id == currentId,
                    )
                }
            }
        }
    }
}
