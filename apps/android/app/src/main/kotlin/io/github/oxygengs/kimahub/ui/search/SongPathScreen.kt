package io.github.oxygengs.kimahub.ui.search

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.data.Vibe
import io.github.oxygengs.kimahub.core.data.VibeProblem
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.ui.common.LibraryTrackRow
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.PrimaryButton
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.detail.anyPlaysNow
import io.github.oxygengs.kimahub.ui.library.failureText
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.shell.SongPathRoute
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** A path from one track to another: the end is chosen on the page, and the server finds the steps. */
@HiltViewModel
class SongPathViewModel @Inject constructor(private val vibe: Vibe, saved: SavedStateHandle) : ViewModel() {
    private val route = saved.toRoute<SongPathRoute>()
    val startTitle: String = route.title

    private val mutableEnd = MutableStateFlow<Track?>(null)

    /** The track the path ends on; null while it is being chosen. */
    val end: StateFlow<Track?> = mutableEnd.asStateFlow()

    private val mutablePath = MutableStateFlow(Loaded<List<Track>>())
    val path: StateFlow<Loaded<List<Track>>> = mutablePath.asStateFlow()

    private var job: Job? = null

    fun choose(end: Track) {
        mutableEnd.value = end
        job?.cancel()
        mutablePath.value = Loaded(refreshing = true)
        job = viewModelScope.launch {
            mutablePath.value = when (val answer = vibe.path(route.trackId, end.id)) {
                is Outcome.Ok -> Loaded(answer.value)
                is Outcome.Failed -> Loaded(failure = answer.failure)
            }
        }
    }

    fun tryAgain() {
        mutableEnd.value?.let(::choose)
    }

    /** Back to choosing the end. */
    fun chooseAgain() {
        job?.cancel()
        mutableEnd.value = null
        mutablePath.value = Loaded()
    }
}

/** First the track to end on, found by name; then the path to it, to play. */
@Composable
fun SongPathScreen(
    player: PlayerViewModel,
    onBack: () -> Unit,
    viewModel: SongPathViewModel = hiltViewModel(),
    search: SearchViewModel = hiltViewModel(),
) {
    val end by viewModel.end.collectAsStateWithLifecycle()
    val path by viewModel.path.collectAsStateWithLifecycle()
    val searchState by search.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.song_path_title), onBack = onBack)
        val chosen = end
        Text(
            if (chosen == null) stringResource(R.string.song_path_pick_end, viewModel.startTitle) else stringResource(R.string.song_path_from_to, viewModel.startTitle, chosen.title),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
        )
        if (chosen == null) {
            SearchField(searchState.query, stringResource(R.string.search_hint), searchState.searching, search::onQueryChange, search::searchNow)
            SearchResultsList(
                // Only tracks can be where a path ends.
                searchState.copy(results = searchState.results?.let { it.copy(artists = emptyList(), albums = emptyList()) }),
                SearchMode.Names,
                intro = stringResource(R.string.song_path_intro),
                currentId = null,
                onRetry = search::searchNow,
                onTrack = { _, track -> viewModel.choose(track) },
            )
            return@Column
        }
        val tracks = path.value
        val failure = path.failure
        when {
            failure != null -> {
                val problem = Vibe.explain(failure)
                MessageBox(
                    when (problem) {
                        is VibeProblem.NoJourney -> stringResource(R.string.song_path_none)
                        VibeProblem.AnalyserUnavailable -> stringResource(R.string.vibe_unavailable)
                        is VibeProblem.Other -> failureText(problem.failure)
                    },
                    modifier = Modifier.weight(1f),
                    onRetry = viewModel::tryAgain.takeIf { problem !is VibeProblem.NoJourney },
                )
                SecondaryButton(stringResource(R.string.song_path_other_end), onClick = viewModel::chooseAgain, modifier = Modifier.fillMaxWidth().padding(16.dp))
            }
            tracks == null -> LoadingBox()
            tracks.isEmpty() -> {
                MessageBox(stringResource(R.string.song_path_none), modifier = Modifier.weight(1f))
                SecondaryButton(stringResource(R.string.song_path_other_end), onClick = viewModel::chooseAgain, modifier = Modifier.fillMaxWidth().padding(16.dp))
            }
            else -> LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
                item {
                    // A path plays in its order: from the first track to the last.
                    PrimaryButton(
                        stringResource(R.string.action_play_all),
                        onClick = { player.play(tracks, shuffle = false) },
                        enabled = anyPlaysNow(tracks),
                        icon = KimaIcons.Play,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
                itemsIndexed(tracks, key = { index, track -> "$index/${track.id}" }) { _, track ->
                    LibraryTrackRow(
                        track = track,
                        subtitle = joined(track.artistName, track.albumTitle),
                        onClick = { player.play(tracks, start = track, shuffle = false) },
                        current = track.id == playerState.current?.id,
                    )
                }
                item {
                    SecondaryButton(stringResource(R.string.song_path_other_end), onClick = viewModel::chooseAgain, modifier = Modifier.fillMaxWidth().padding(16.dp))
                }
            }
        }
    }
}
