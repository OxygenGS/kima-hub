package io.github.oxygengs.kimahub.ui.listen

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Station
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.ui.common.Chip
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.LibraryTrackRow
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.SectionTitle
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.detail.DetailPage
import io.github.oxygengs.kimahub.ui.detail.PageHeader
import io.github.oxygengs.kimahub.ui.detail.PlayButtons
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import java.text.NumberFormat

/** A mood in the person's language. The server names moods in English; one it adds later is shown as it comes. */
@Composable
fun moodName(id: String, fallback: String): String = when (id) {
    "happy" -> stringResource(R.string.mood_happy)
    "sad" -> stringResource(R.string.mood_sad)
    "chill" -> stringResource(R.string.mood_chill)
    "aggressive" -> stringResource(R.string.mood_aggressive)
    "party" -> stringResource(R.string.mood_party)
    else -> fallback
}

/** A picture for a list that has none of its own: an icon on a quiet square. */
@Composable
private fun IconTile(icon: ImageVector, modifier: Modifier = Modifier) {
    Box(modifier.clip(MaterialTheme.shapes.medium).background(MaterialTheme.colorScheme.surfaceContainerHigh), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.fillMaxSize(0.4f))
    }
}

/** The rows of a list of tracks that plays as one: a header, the two play buttons, and the tracks. */
private fun LazyListScope.trackList(
    tracks: List<Track>,
    currentId: String?,
    player: PlayerViewModel,
    emptyText: @Composable () -> String,
    header: @Composable () -> Unit,
) {
    item { header() }
    if (tracks.isEmpty()) {
        item { MessageBox(emptyText(), Modifier.fillParentMaxHeight(0.4f)) }
        return
    }
    item {
        PlayButtons(
            onPlay = { player.play(tracks, shuffle = false) },
            onShuffle = { player.shuffle(tracks) },
            enabled = tracks.any { it.playable },
        )
    }
    // By place, not by track: a list the server made may name a track twice.
    itemsIndexed(tracks) { _, track ->
        LibraryTrackRow(
            track = track,
            subtitle = joined(track.artistName, track.albumTitle),
            onClick = { player.play(tracks, start = track) },
            current = track.id == currentId,
        )
    }
}

@Composable
private fun summary(tracks: List<Track>): String {
    val seconds = tracks.sumOf { it.durationSeconds }
    return joined(pluralStringResource(R.plurals.track_count, tracks.size, tracks.size), duration(seconds).takeIf { seconds > 0 })
}

/** The tracks the account likes, newest like first. */
@Composable
fun LikedScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: LikedViewModel = hiltViewModel()) {
    val loaded by viewModel.tracks.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    // A heart given or taken elsewhere in the app shows here when the page comes back.
    LifecycleResumeEffect(Unit) {
        viewModel.tracks.load()
        onPauseOrDispose {}
    }
    DetailPage(title = stringResource(R.string.liked_title), loaded = loaded, onBack = onBack, onRefresh = { viewModel.tracks.load(force = true) }) { tracks ->
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            trackList(tracks, playerState.current?.id, player, emptyText = { stringResource(R.string.liked_empty) }) {
                PageHeader(
                    picture = { IconTile(KimaIcons.Heart, Modifier.size(160.dp)) },
                    title = stringResource(R.string.liked_title),
                    lines = listOf(if (tracks.isEmpty()) "" else summary(tracks)),
                )
            }
        }
    }
}

/** A mix the server made: one of the day's, or a fresh one for a mood. */
@Composable
fun MixScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: MixViewModel = hiltViewModel()) {
    val loaded by viewModel.mix.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val name = loaded.value?.mix?.name.orEmpty()
    val title = viewModel.moodId?.let { moodName(it, name) } ?: name
    DetailPage(title = title, loaded = loaded, onBack = onBack, onRefresh = { viewModel.mix.load(force = true) }) { detail ->
        val tracks = detail.tracks
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            trackList(tracks, playerState.current?.id, player, emptyText = { stringResource(R.string.library_empty) }) {
                PageHeader(
                    picture = {
                        Cover(
                            detail.mix.covers.firstOrNull() ?: tracks.firstNotNullOfOrNull { it.coverArt },
                            size = 240.dp,
                            modifier = Modifier.size(200.dp),
                            shape = MaterialTheme.shapes.medium,
                            fallback = KimaIcons.Playlist,
                        )
                    },
                    title = title,
                    lines = listOf(detail.mix.description, if (tracks.isEmpty()) "" else summary(tracks)),
                )
            }
        }
    }
}

/** The tracks that sound most like one track, nearest first. */
@Composable
fun SimilarScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: SimilarViewModel = hiltViewModel()) {
    val loaded by viewModel.tracks.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val title = stringResource(R.string.similar_title, viewModel.title)
    DetailPage(title = title, loaded = loaded, onBack = onBack, onRefresh = { viewModel.tracks.load(force = true) }) { tracks ->
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            trackList(tracks, playerState.current?.id, player, emptyText = { stringResource(R.string.similar_none) }) {
                PageHeader(
                    picture = { IconTile(KimaIcons.Similar, Modifier.size(140.dp)) },
                    title = title,
                    lines = listOf(if (tracks.isEmpty()) "" else summary(tracks)),
                )
            }
        }
    }
}

/** Stations: the library in a random order, all of it or one part. A tap starts one. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RadioScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: RadioViewModel = hiltViewModel()) {
    val loaded by viewModel.choices.state.collectAsStateWithLifecycle()
    val numbers = NumberFormat.getIntegerInstance()
    // The three stations every library has are there at once; genres and decades follow when the server has answered.
    DetailPage(
        title = stringResource(R.string.radio_title),
        loaded = loaded.copy(value = loaded.value ?: io.github.oxygengs.kimahub.core.model.StationChoices()),
        onBack = onBack,
        onRefresh = { viewModel.choices.load(force = true) },
    ) { choices ->
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            item {
                Text(
                    stringResource(R.string.radio_hint),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }
            item { StationRow(KimaIcons.Shuffle, stringResource(R.string.station_all), stringResource(R.string.station_all_hint)) { player.startStation(Station.Everything) } }
            item { StationRow(KimaIcons.Search, stringResource(R.string.station_discovery), stringResource(R.string.station_discovery_hint)) { player.startStation(Station.Discovery) } }
            item { StationRow(KimaIcons.Repeat, stringResource(R.string.station_favorites), stringResource(R.string.station_favorites_hint)) { player.startStation(Station.Favorites) } }
            if (choices.genres.isNotEmpty()) {
                item { SectionTitle(stringResource(R.string.radio_genres)) }
                item {
                    Chips {
                        choices.genres.forEach { genre ->
                            Chip(genre.name, detail = numbers.format(genre.trackCount), onClick = { player.startStation(Station.OfGenre(genre.name)) })
                        }
                    }
                }
            }
            if (choices.decades.isNotEmpty()) {
                item { SectionTitle(stringResource(R.string.radio_decades)) }
                item {
                    Chips {
                        choices.decades.forEach { decade ->
                            Chip(
                                stringResource(R.string.radio_decade, decade.firstYear.toString()),
                                detail = numbers.format(decade.trackCount),
                                onClick = { player.startStation(Station.OfDecade(decade.firstYear)) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Chips(content: @Composable () -> Unit) {
    FlowRow(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) { content() }
}

@Composable
private fun StationRow(icon: ImageVector, name: String, hint: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 64.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconTile(icon, Modifier.size(48.dp))
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(name, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(KimaIcons.Play, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
