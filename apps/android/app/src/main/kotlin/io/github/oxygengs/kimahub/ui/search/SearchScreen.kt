package io.github.oxygengs.kimahub.ui.search

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.model.SearchResults
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.ui.common.AlbumTile
import io.github.oxygengs.kimahub.ui.common.ArtistTile
import io.github.oxygengs.kimahub.ui.common.LibraryTrackRow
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

/**
 * [results] belong to [answeredFor], which lags behind [query] while someone types: the last answer
 * stays on screen until the next one is there.
 */
data class SearchState(
    val query: String = "",
    val searching: Boolean = false,
    val results: SearchResults? = null,
    val answeredFor: String = "",
    val failure: Failure? = null,
)

@HiltViewModel
class SearchViewModel @Inject constructor(private val listening: Listening) : ViewModel() {
    private val mutable = MutableStateFlow(SearchState())
    val state: StateFlow<SearchState> = mutable.asStateFlow()

    private var job: Job? = null

    /** Searches a moment after the last key, so that typing a word is one question to the server and not six. */
    fun onQueryChange(text: String, wait: Long = WAIT_MILLIS) {
        mutable.update { it.copy(query = text) }
        job?.cancel()
        val wanted = text.trim()
        if (wanted.isEmpty()) {
            mutable.update { SearchState(query = text) }
            return
        }
        job = viewModelScope.launch {
            mutable.update { it.copy(searching = true, failure = null) }
            delay(wait)
            when (val answer = listening.search(wanted)) {
                is Outcome.Ok -> mutable.update { it.copy(searching = false, results = answer.value, answeredFor = wanted, failure = null) }
                is Outcome.Failed -> mutable.update { it.copy(searching = false, failure = answer.failure) }
            }
        }
    }

    fun searchNow() = onQueryChange(state.value.query, wait = 0)

    private companion object {
        const val WAIT_MILLIS = 350L
    }
}

@Composable
fun SearchScreen(player: PlayerViewModel, onAlbum: (String) -> Unit, onArtist: (String) -> Unit, viewModel: SearchViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val keyboard = LocalSoftwareKeyboardController.current
    val results = state.results

    Column(Modifier.fillMaxSize()) {
        OutlinedTextField(
            value = state.query,
            onValueChange = viewModel::onQueryChange,
            placeholder = { Text(stringResource(R.string.search_hint)) },
            leadingIcon = { Icon(KimaIcons.Search, contentDescription = null) },
            trailingIcon = {
                if (state.query.isNotEmpty()) {
                    IconButton(onClick = { viewModel.onQueryChange("") }) { Icon(KimaIcons.Close, contentDescription = stringResource(R.string.action_clear)) }
                }
            },
            singleLine = true,
            shape = CircleShape,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = {
                keyboard?.hide()
                viewModel.searchNow()
            }),
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
        )
        // Always there, so the page does not jump when a search starts.
        LinearProgressIndicator(Modifier.fillMaxWidth().padding(horizontal = 32.dp).height(2.dp).alpha(if (state.searching) 1f else 0f))
        when {
            state.query.isBlank() -> MessageBox(stringResource(R.string.search_intro))
            results == null && state.failure != null -> MessageBox(failureText(state.failure), onRetry = viewModel::searchNow)
            results == null -> Unit
            results.isEmpty -> MessageBox(stringResource(R.string.search_nothing, state.answeredFor))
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
                            onClick = { player.play(results.tracks, start = track) },
                            current = track.id == playerState.current?.id,
                        )
                    }
                }
            }
        }
    }
}
