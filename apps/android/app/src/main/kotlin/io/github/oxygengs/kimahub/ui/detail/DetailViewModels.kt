package io.github.oxygengs.kimahub.ui.detail

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.ArtistDetail
import io.github.oxygengs.kimahub.core.model.PlaylistDetail
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.shell.AlbumRoute
import io.github.oxygengs.kimahub.ui.shell.ArtistRoute
import io.github.oxygengs.kimahub.ui.shell.PlaylistRoute
import javax.inject.Inject

@HiltViewModel
class AlbumViewModel @Inject constructor(library: Library, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<AlbumRoute>().id
    val album = LoadedSource<AlbumDetail>(viewModelScope) { force -> library.album(id, force) }.also { it.load() }
}

@HiltViewModel
class ArtistViewModel @Inject constructor(library: Library, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<ArtistRoute>().id
    val artist = LoadedSource<ArtistDetail>(viewModelScope) { force -> library.artist(id, force) }.also { it.load() }
}

@HiltViewModel
class PlaylistViewModel @Inject constructor(library: Library, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<PlaylistRoute>().id
    val playlist = LoadedSource<PlaylistDetail>(viewModelScope) { force -> library.playlist(id, force) }.also { it.load() }
}
