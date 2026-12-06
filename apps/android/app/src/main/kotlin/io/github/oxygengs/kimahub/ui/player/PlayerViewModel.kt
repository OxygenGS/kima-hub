package io.github.oxygengs.kimahub.ui.player

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.toQueueTrack
import javax.inject.Inject
import kotlin.random.Random
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch

/** What the screens ask of the player. Playback itself lives in the service; this only passes things on. */
@HiltViewModel
class PlayerViewModel @Inject constructor(
    private val connection: PlayerConnection,
    private val library: Library,
) : ViewModel() {
    val state: StateFlow<PlayerState> = connection.state

    private val mutableNotices = MutableSharedFlow<Int>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    /** Short messages about something that could not be played, as string resources. */
    val notices: SharedFlow<Int> = mutableNotices.asSharedFlow()

    fun connect() = connection.connect()

    fun disconnect() = connection.disconnect()

    /**
     * Plays [tracks] in their order, beginning at [start] (or at the first). Tracks whose file is missing
     * on the server are left out of the queue; tapping one of those says so instead of playing another.
     */
    fun play(tracks: List<Track>, start: Track? = null, shuffle: Boolean? = null) {
        if (start != null && !start.playable) return notify(R.string.track_unavailable)
        val playable = tracks.filter { it.playable }
        if (playable.isEmpty()) return notify(R.string.track_unavailable)
        val index = start?.let { wanted -> playable.indexOfFirst { it.id == wanted.id } }?.coerceAtLeast(0) ?: 0
        connection.play(playable.map { it.toQueueTrack() }, index, shuffle)
    }

    /** Everything in [tracks], once, in a random order. */
    fun shuffle(tracks: List<Track>) {
        val playable = tracks.filter { it.playable }
        if (playable.isEmpty()) return notify(R.string.track_unavailable)
        connection.play(playable.map { it.toQueueTrack() }, Random.nextInt(playable.size), shuffle = true)
    }

    /** A track tapped in the list of all tracks: it plays, and the list goes on after it. */
    fun playFromLibrary(track: Track) {
        viewModelScope.launch {
            val following = library.tracksFrom(trackId = track.id, limit = PlayerConnection.MAX_QUEUE)
            play(following.ifEmpty { listOf(track) }, track)
        }
    }

    fun togglePlay() = connection.togglePlay()

    fun next() = connection.next()

    fun previous() = connection.previous()

    fun seekTo(positionMillis: Long) = connection.seekTo(positionMillis)

    fun jumpTo(index: Int) = connection.jumpTo(index)

    fun toggleShuffle() = connection.toggleShuffle()

    fun cycleRepeat() = connection.cycleRepeat()

    fun positionMillis(): Long = connection.positionMillis()

    private fun notify(@StringRes message: Int) {
        mutableNotices.tryEmit(message)
    }
}
