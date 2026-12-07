package io.github.oxygengs.kimahub.ui.detail

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.ui.common.AlbumTile
import io.github.oxygengs.kimahub.core.model.Station
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

@Composable
fun ArtistScreen(player: PlayerViewModel, onBack: () -> Unit, onAlbum: (String) -> Unit, viewModel: ArtistViewModel = hiltViewModel()) {
    val loaded by viewModel.artist.state.collectAsStateWithLifecycle()
    DetailPage(
        title = loaded.value?.artist?.name.orEmpty(),
        loaded = loaded,
        onBack = onBack,
        onRefresh = { viewModel.artist.load(force = true) },
    ) { detail ->
        val artist = detail.artist
        LazyVerticalGrid(
            columns = GridCells.Adaptive(minSize = 150.dp),
            contentPadding = PaddingValues(start = 10.dp, end = 10.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                PageHeader(
                    picture = { Cover(artist.coverArt, size = 240.dp, modifier = Modifier.size(180.dp), shape = CircleShape, fallback = KimaIcons.Person) },
                    title = artist.name,
                    lines = listOf(
                        pluralStringResource(R.plurals.album_count, detail.albums.size, detail.albums.size),
                        detail.genres.take(4).joinToString(" · "),
                    ),
                ) {
                    // Tracks of this artist and of artists like them, from the library, in a random order.
                    SecondaryButton(
                        stringResource(R.string.action_artist_radio),
                        onClick = { player.startStation(Station.OfArtist(artist.id)) },
                        icon = KimaIcons.Radio,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
            }
            items(detail.albums) { album ->
                AlbumTile(album.title, joined(album.type, album.year?.toString()), album.coverArt, onClick = { onAlbum(album.id) })
            }
            val bio = detail.bio?.trim().orEmpty()
            if (bio.isNotEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }) { Biography(bio) }
            }
        }
    }
}

@Composable
private fun Biography(text: String) {
    var open by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.artist_biography), style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = if (open) Int.MAX_VALUE else 5,
            overflow = TextOverflow.Ellipsis,
        )
        if (!open && text.length > 280) {
            TextButton(onClick = { open = true }, contentPadding = PaddingValues(0.dp)) { Text(stringResource(R.string.action_show_more)) }
        }
    }
}
