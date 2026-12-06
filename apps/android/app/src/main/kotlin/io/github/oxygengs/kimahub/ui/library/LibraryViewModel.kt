package io.github.oxygengs.kimahub.ui.library

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.paging.PagingData
import androidx.paging.cachedIn
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.model.Artist
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import javax.inject.Inject
import kotlinx.coroutines.flow.Flow

@HiltViewModel
class LibraryViewModel @Inject constructor(library: Library) : ViewModel() {
    val albums: Flow<PagingData<Album>> = library.albums().cachedIn(viewModelScope)
    val artists: Flow<PagingData<Artist>> = library.artists().cachedIn(viewModelScope)
    val tracks: Flow<PagingData<Track>> = library.tracks().cachedIn(viewModelScope)
    val playlists = LoadedSource<List<Playlist>>(viewModelScope) { force -> library.playlists(force) }.also { it.load() }
}
