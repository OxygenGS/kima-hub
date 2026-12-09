package io.github.oxygengs.kimahub.ui.search

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Vibe
import io.github.oxygengs.kimahub.core.data.VibeProblem
import io.github.oxygengs.kimahub.core.model.SearchResults
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.ui.common.AlbumTile
import io.github.oxygengs.kimahub.ui.common.ArtistTile
import io.github.oxygengs.kimahub.ui.common.LibraryTrackRow
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.SectionTitle
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.library.failureText
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Searching by names in the library, or by a description of how the music sounds. */
enum class SearchMode { Names, Sound }

/**
 * [results] belong to [answeredFor], which lags behind [query] while someone types: the last answer
 * stays on screen until the next one is there. In [SearchMode.Sound] only [results]' tracks are filled.
 */
data class SearchState(
    val query: String = "",
    val searching: Boolean = false,
    val results: SearchResults? = null,
    val answeredFor: String = "",
    val failure: Failure? = null,
    val mode: SearchMode = SearchMode.Names,
)

@HiltViewModel
class SearchViewModel @Inject constructor(private val listening: Listening, private val vibe: Vibe) : ViewModel() {
    private val mutable = MutableStateFlow(SearchState())
    val state: StateFlow<SearchState> = mutable.asStateFlow()

    private var job: Job? = null

    /**
     * Searches a moment after the last key, so that typing a word is one question to the server and not six.
     * A description of a sound waits a little longer: the server works harder to answer it.
     */
    fun onQueryChange(text: String, wait: Long? = null) {
        mutable.update { it.copy(query = text) }
        job?.cancel()
        val wanted = text.trim()
        val mode = mutable.value.mode
        if (wanted.isEmpty() || (mode == SearchMode.Sound && wanted.length < Vibe.MIN_QUERY)) {
            mutable.update { SearchState(query = text, mode = mode) }
            return
        }
        job = viewModelScope.launch {
            mutable.update { it.copy(searching = true, failure = null) }
            delay(wait ?: if (mode == SearchMode.Sound) SOUND_WAIT_MILLIS else WAIT_MILLIS)
            val answer = when (mode) {
                SearchMode.Names -> listening.search(wanted)
                SearchMode.Sound -> when (val found = vibe.search(wanted)) {
                    is Outcome.Ok -> Outcome.Ok(SearchResults(tracks = found.value))
                    is Outcome.Failed -> found
                }
            }
            when (answer) {
                is Outcome.Ok -> mutable.update { it.copy(searching = false, results = answer.value, answeredFor = wanted, failure = null) }
                is Outcome.Failed -> mutable.update { it.copy(searching = false, results = null, failure = answer.failure) }
            }
        }
    }

    fun searchNow() = onQueryChange(state.value.query, wait = 0)

    /** Switches between names and sound; what was typed is asked again the other way. */
    fun setMode(mode: SearchMode) {
        if (mode == mutable.value.mode) return
        mutable.update { SearchState(query = it.query, mode = mode) }
        onQueryChange(mutable.value.query)
    }

    private companion object {
        const val WAIT_MILLIS = 350L
        const val SOUND_WAIT_MILLIS = 700L
    }
}

/** What went wrong with a search by sound, in words that say what to do. */
@Composable
internal fun soundFailureText(failure: Failure?): String = when (val problem = failure?.let(Vibe::explain)) {
    VibeProblem.AnalyserUnavailable -> stringResource(R.string.vibe_unavailable)
    is VibeProblem.NoJourney -> stringResource(R.string.vibe_unavailable)
    is VibeProblem.Other -> failureText(problem.failure)
    null -> failureText(null)
}

@Composable
fun SearchScreen(player: PlayerViewModel, onAlbum: (String) -> Unit, onArtist: (String) -> Unit, viewModel: SearchViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val soundSearch = LocalCapabilities.current.soundSearch
    val mode = if (soundSearch) state.mode else SearchMode.Names
    Column(Modifier.fillMaxSize()) {
        SearchField(
            state.query,
            hint = stringResource(if (mode == SearchMode.Sound) R.string.vibe_hint else R.string.search_hint),
            searching = state.searching,
            onChange = viewModel::onQueryChange,
            onSearch = viewModel::searchNow,
        )
        if (soundSearch) ModeChoice(mode, viewModel::setMode)
        SearchResultsList(
            state,
            mode,
            intro = stringResource(if (mode == SearchMode.Sound) R.string.vibe_intro else R.string.search_intro),
            currentId = playerState.current?.id,
            onRetry = viewModel::searchNow,
            onTrack = { tracks, track -> player.play(tracks, start = track) },
            onAlbum = onAlbum,
            onArtist = onArtist,
        )
    }
}

/** The field at the top, with the thin line under it that moves while the server is asked. */
@Composable
internal fun SearchField(query: String, hint: String, searching: Boolean, onChange: (String) -> Unit, onSearch: () -> Unit) {
    val keyboard = LocalSoftwareKeyboardController.current
    OutlinedTextField(
        value = query,
        onValueChange = onChange,
        placeholder = { Text(hint) },
        leadingIcon = { Icon(KimaIcons.Search, contentDescription = null) },
        trailingIcon = {
            if (query.isNotEmpty()) {
                IconButton(onClick = { onChange("") }) { Icon(KimaIcons.Close, contentDescription = stringResource(R.string.action_clear)) }
            }
        },
        singleLine = true,
        shape = CircleShape,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = {
            keyboard?.hide()
            onSearch()
        }),
        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
    )
    // Always there, so the page does not jump when a search starts.
    LinearProgressIndicator(Modifier.fillMaxWidth().padding(horizontal = 32.dp).height(2.dp).alpha(if (searching) 1f else 0f))
}

/** Names or sound, side by side under the field. */
@Composable
private fun ModeChoice(mode: SearchMode, onChoose: (SearchMode) -> Unit) {
    Row(Modifier.fillMaxWidth().selectableGroup().padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SearchMode.entries.forEach { choice ->
            val chosen = choice == mode
            Text(
                stringResource(if (choice == SearchMode.Names) R.string.search_by_name else R.string.search_by_sound),
                style = MaterialTheme.typography.labelLarge,
                color = if (chosen) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                modifier = Modifier
                    .clip(CircleShape)
                    .background(if (chosen) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh)
                    .selectable(selected = chosen, role = Role.RadioButton, onClick = { onChoose(choice) })
                    .heightIn(min = 40.dp)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
            )
        }
    }
}

/** What was found, or a word about why nothing is shown. [onTrack] gets all the tracks found and the one tapped. */
@Composable
internal fun SearchResultsList(
    state: SearchState,
    mode: SearchMode,
    intro: String,
    currentId: String?,
    onRetry: () -> Unit,
    onTrack: (List<Track>, Track) -> Unit,
    onAlbum: (String) -> Unit = {},
    onArtist: (String) -> Unit = {},
) {
    val results = state.results
    val tooShort = mode == SearchMode.Sound && state.query.trim().length < Vibe.MIN_QUERY
    when {
        state.query.isBlank() || tooShort -> MessageBox(intro)
        results == null && state.failure != null -> MessageBox(
            if (mode == SearchMode.Sound) soundFailureText(state.failure) else failureText(state.failure),
            onRetry = onRetry,
        )
        results == null -> Unit
        results.isEmpty -> MessageBox(stringResource(if (mode == SearchMode.Sound) R.string.vibe_nothing else R.string.search_nothing, state.answeredFor))
        else -> LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            if (results.artists.isNotEmpty()) {
                item { SectionTitle(stringResource(R.string.library_artists)) }
                item {
                    LazyRow(contentPadding = PaddingValues(horizontal = 10.dp)) {
                        items(results.artists, key = { it.id }) { artist ->
                            ArtistTile(artist.name, "", artist.coverArt, onClick = { onArtist(artist.id) }, modifier = Modifier.width(132.dp))
                        }
                    }
                }
            }
            if (results.albums.isNotEmpty()) {
                item { SectionTitle(stringResource(R.string.library_albums)) }
                item {
                    LazyRow(contentPadding = PaddingValues(horizontal = 10.dp)) {
                        items(results.albums, key = { it.id }) { album ->
                            AlbumTile(album.title, joined(album.artistName, album.year?.toString()), album.coverArt, onClick = { onAlbum(album.id) }, modifier = Modifier.width(156.dp))
                        }
                    }
                }
            }
            if (results.tracks.isNotEmpty()) {
                item { SectionTitle(stringResource(R.string.library_tracks)) }
                items(results.tracks, key = { it.id }) { track ->
                    LibraryTrackRow(
                        track = track,
                        subtitle = joined(track.artistName, track.albumTitle),
                        // The track that was found plays; the other finds follow it.
                        onClick = { onTrack(results.tracks, track) },
                        current = track.id == currentId,
                    )
                }
            }
        }
    }
}
