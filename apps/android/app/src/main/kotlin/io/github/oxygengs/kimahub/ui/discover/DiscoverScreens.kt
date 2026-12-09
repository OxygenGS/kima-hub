package io.github.oxygengs.kimahub.ui.discover

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Discovery
import io.github.oxygengs.kimahub.core.model.DiscoverWeek
import io.github.oxygengs.kimahub.core.model.Release
import io.github.oxygengs.kimahub.core.model.ReleaseRadar
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.LibraryTrackRow
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.NoticeBar
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.common.SectionTitle
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.detail.DetailPage
import io.github.oxygengs.kimahub.ui.detail.PlayButtons
import io.github.oxygengs.kimahub.ui.detail.anyPlaysNow
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.spoken.dateText
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

@HiltViewModel
class DiscoverViewModel @Inject constructor(discovery: Discovery) : ViewModel() {
    val week = LoadedSource<DiscoverWeek>(viewModelScope) { force -> discovery.week(force) }.also { it.load() }
}

/** This week's Discover Weekly, to listen to. Liking and making a new one are done on the web. */
@Composable
fun DiscoverScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: DiscoverViewModel = hiltViewModel()) {
    val loaded by viewModel.week.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    DetailPage(title = stringResource(R.string.discover_title), loaded = loaded, onBack = onBack, onRefresh = { viewModel.week.load(force = true) }) { week ->
        if (week.isEmpty) {
            MessageBox(stringResource(R.string.discover_empty))
            return@DetailPage
        }
        val tracks = week.tracks
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            if (week.stale) item { NoticeBar(stringResource(R.string.discover_stale)) }
            item {
                val days = listOfNotNull(dateText(week.weekStart), dateText(week.weekEnd)).distinct().joinToString(" – ")
                Text(
                    joined(days.ifBlank { null }, pluralStringResource(R.plurals.track_count, tracks.size, tracks.size)),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }
            if (tracks.isNotEmpty()) {
                item { PlayButtons(onPlay = { player.play(tracks) }, onShuffle = { player.shuffle(tracks) }, enabled = anyPlaysNow(tracks)) }
            }
            items(tracks, key = { it.id }) { track ->
                LibraryTrackRow(
                    track = track,
                    subtitle = joined(track.artistName, track.albumTitle),
                    onClick = { player.play(tracks, start = track) },
                    current = track.id == playerState.current?.id,
                )
            }
            val waiting = week.pending.size + week.unavailable.size
            if (waiting > 0) {
                item {
                    Text(
                        pluralStringResource(R.plurals.discover_waiting, waiting, waiting),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                    )
                }
            }
        }
    }
}

@HiltViewModel
class ReleaseRadarViewModel @Inject constructor(private val discovery: Discovery, private val notices: Notices) : ViewModel() {
    val radar = LoadedSource<ReleaseRadar>(viewModelScope) { force -> discovery.radar(force) }.also { it.load() }

    private val mutableRequested = MutableStateFlow<Set<String>>(emptySet())

    /** The releases asked for from here, which show as asked for until the radar says more. */
    val requested: StateFlow<Set<String>> = mutableRequested.asStateFlow()

    fun request(release: Release) {
        if (release.key in mutableRequested.value) return
        mutableRequested.update { it + release.key }
        viewModelScope.launch {
            when (val answer = discovery.request(release)) {
                is Outcome.Ok -> notices.tell(R.string.radar_requested_notice)
                is Outcome.Failed -> {
                    mutableRequested.update { it - release.key }
                    if (Discovery.isRefusal(answer.failure)) notices.tell(R.string.radar_refused) else notices.failed(answer.failure)
                }
            }
        }
    }
}

/** The albums of the artists the server follows: those that are coming, and those that just came out. */
@Composable
fun ReleaseRadarScreen(onBack: () -> Unit, viewModel: ReleaseRadarViewModel = hiltViewModel()) {
    val loaded by viewModel.radar.state.collectAsStateWithLifecycle()
    val requested by viewModel.requested.collectAsStateWithLifecycle()
    val mayRequest = LocalCapabilities.current.requestReleases && !LocalOffline.current
    DetailPage(title = stringResource(R.string.radar_title), loaded = loaded, onBack = onBack, onRefresh = { viewModel.radar.load(force = true) }) { radar ->
        if (radar.isEmpty) {
            MessageBox(stringResource(R.string.radar_empty))
            return@DetailPage
        }
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            if (radar.upcoming.isNotEmpty()) {
                item { SectionTitle(stringResource(R.string.radar_upcoming)) }
                items(radar.upcoming, key = { "up-${it.key}" }) { release -> ReleaseRow(release, asked = release.key in requested, mayRequest = mayRequest, onRequest = viewModel::request) }
            }
            if (radar.recent.isNotEmpty()) {
                item { SectionTitle(stringResource(R.string.radar_recent)) }
                items(radar.recent, key = { "recent-${it.key}" }) { release ->
                    ReleaseRow(release, asked = release.key in requested, mayRequest = mayRequest, onRequest = viewModel::request)
                }
            }
        }
    }
}

@Composable
private fun ReleaseRow(release: Release, asked: Boolean, mayRequest: Boolean, onRequest: (Release) -> Unit) {
    val inLibrary = stringResource(R.string.radar_in_library)
    val askedText = stringResource(R.string.radar_requested)
    Row(
        Modifier
            .fillMaxWidth()
            .semantics(mergeDescendants = true) {
                when {
                    release.inLibrary -> stateDescription = inLibrary
                    asked -> stateDescription = askedText
                }
            }
            .heightIn(min = 72.dp)
            .padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(release.cover, size = 56.dp, modifier = Modifier.size(56.dp), fallback = KimaIcons.Album)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(release.title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val line = joined(release.artistName, dateText(release.releaseDate))
            if (line.isNotEmpty()) Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (release.inLibrary) Text(inLibrary, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
        when {
            asked -> Text(askedText, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 12.dp))
            mayRequest && release.canRequest && !release.inLibrary -> TextButton(onClick = { onRequest(release) }) { Text(stringResource(R.string.radar_request)) }
        }
    }
}
