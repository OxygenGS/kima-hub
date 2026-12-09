package io.github.oxygengs.kimahub.ui.offline

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.offline.DownloadProgress
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineFiles
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SavedGroupView
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.ui.podcasts.EpisodePlaces
import io.github.oxygengs.kimahub.work.OfflineWork
import javax.inject.Inject
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Everything the Downloads page shows. [groups] is null until the first look at what is saved. */
data class DownloadsState(
    val groups: List<SavedGroupView>? = null,
    val usedBytes: Long = 0,
    /** Null for no limit. */
    val limitBytes: Long? = null,
    /** Why what waits is not moving; null when nothing waits or a download runs. */
    val reason: WaitingReason? = null,
    /** A track is being fetched. */
    val running: Boolean = false,
    /** How much of that track has arrived, 0 to 1; null while its size is not known. */
    val fraction: Float? = null,
    /** Likes, plays and playlist changes that wait for a connection. */
    val pending: Int = 0,
)

/** What is saved on the device, how far along it is, and what holds it up. */
@HiltViewModel
class DownloadsViewModel @Inject constructor(
    private val offline: Offline,
    settings: OfflineSettings,
    downloader: Downloader,
    private val files: OfflineFiles,
    private val work: OfflineWork,
    connectivity: Connectivity,
    outbox: Outbox,
    private val places: EpisodePlaces,
) : ViewModel() {
    private val io: CoroutineDispatcher = Dispatchers.IO

    private data class Storage(val used: Long, val limit: Long?, val lastResult: QueueResult?, val free: Long)

    private data class Network(val offline: Boolean, val unmetered: Boolean, val wifiOnly: Boolean)

    private data class Queue(val waiting: Int, val progress: DownloadProgress?, val pending: Int)

    private val storage = combine(offline.bytesUsed, settings.limitBytes, work.lastResult) { used, limit, last ->
        // How much room the device has is asked of the system only when room is what stopped the downloads.
        val free = if (last == QueueResult.StorageFull) withContext(io) { files.freeBytes() } else Long.MAX_VALUE
        Storage(used, limit, last, free)
    }

    private val network = combine(connectivity.offline, connectivity.unmetered, settings.wifiOnly, ::Network)

    private val queue = combine(offline.trackStates, downloader.progress, outbox.size) { states, progress, pending ->
        Queue(states.values.count { it == SavedState.QUEUED || it == SavedState.RUNNING }, progress, pending)
    }

    val state: StateFlow<DownloadsState> = combine(offline.groups, storage, network, queue) { groups, storage, network, queue ->
        val running = queue.progress != null
        DownloadsState(
            groups = groups,
            usedBytes = storage.used,
            limitBytes = storage.limit,
            reason = waitingReason(
                DownloadSnapshot(
                    waiting = queue.waiting,
                    running = running,
                    lastResult = storage.lastResult,
                    offline = network.offline,
                    wifiOnly = network.wifiOnly,
                    unmetered = network.unmetered,
                    usedBytes = storage.used,
                    limitBytes = storage.limit,
                    freeBytes = storage.free,
                ),
            ),
            running = running,
            fraction = queue.progress?.let { progress -> progress.bytesTotal?.takeIf { it > 0 }?.let { (progress.bytesDone.toFloat() / it).coerceIn(0f, 1f) } },
            pending = queue.pending,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), DownloadsState())

    fun remove(group: SavedGroupView) {
        viewModelScope.launch { offline.remove(group.key) }
    }

    /** Puts what was given up on back in the queue, and asks for it to be fetched now. */
    fun tryAgain() {
        viewModelScope.launch {
            offline.retryFailed()
            work.downloads()
        }
    }

    /** The episode of a saved group, with the place it was listened to, for playing it from here. */
    fun episode(group: SavedGroupView, then: (Episode) -> Unit) {
        viewModelScope.launch { offline.episodeOf(group.key)?.let { then(places.withProgress(it)) } }
    }

    /** The tracks of a saved group, for playing a track that was downloaded by itself. */
    fun tracks(group: SavedGroupView, then: (List<Track>) -> Unit) {
        viewModelScope.launch { then(offline.tracksOf(group.key)) }
    }
}
