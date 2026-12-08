package io.github.oxygengs.kimahub.ui.offline

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineCovers
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.common.TrackDownload
import java.io.File
import javax.inject.Inject
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * What every page needs to know about offline listening: which tracks are on the device, whether there
 * is a connection, and where the pictures of what is downloaded are kept. Also what the menu of a track
 * does about downloading that one track.
 */
@HiltViewModel
class OfflineViewModel @Inject constructor(
    private val offline: Offline,
    private val covers: OfflineCovers,
    connectivity: Connectivity,
    private val notices: Notices,
) : ViewModel() {
    val saved: StateFlow<Map<String, SavedState>> = offline.trackStates

    /** True while the server cannot be reached. */
    val noConnection: StateFlow<Boolean> = connectivity.offline

    /** Changes whenever a picture was saved or removed, so that pages draw their covers again. */
    val savedCovers: StateFlow<Set<String>> = covers.saved

    /** True while a download waits or runs: the moment to ask whether notifications may be shown. */
    val downloading: StateFlow<Boolean> = offline.trackStates
        .map { states -> states.values.any { it == SavedState.QUEUED || it == SavedState.RUNNING } }
        .stateIn(viewModelScope, SharingStarted.Eagerly, false)

    /** The tracks that were downloaded by themselves, not as part of an album or playlist. */
    private val singles: StateFlow<Set<String>> = offline.groups
        .map { groups -> groups.filter { it.kind == GroupKind.TRACK }.map { it.refId }.toSet() }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptySet())

    /** The picture on the device for a `coverArt` value, or null when it is not saved. Asks nothing of the disk. */
    fun cover(reference: String): File? = covers.file(reference)

    fun download(track: Track, mayKeep: Boolean): TrackDownload = when {
        !mayKeep -> TrackDownload.Hidden
        track.id in singles.value -> TrackDownload.Remove
        track.id in saved.value -> TrackDownload.WithOthers
        else -> TrackDownload.Offer
    }

    fun save(track: Track) {
        viewModelScope.launch { notices.tellSaved(offline.saveTrack(track)) }
    }

    fun remove(track: Track) {
        viewModelScope.launch { offline.remove(GroupKind.TRACK.key(track.id)) }
    }
}
