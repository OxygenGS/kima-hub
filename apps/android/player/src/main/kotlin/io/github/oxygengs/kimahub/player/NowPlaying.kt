package io.github.oxygengs.kimahub.player

import androidx.media3.common.Player
import androidx.media3.common.util.Util
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** What plays, as little as a widget or a tile shows of it. [entry] is null when nothing is queued. */
data class Playing(val entry: QueueTrack? = null, val isPlaying: Boolean = false)

/**
 * What the player is doing, for the parts of the app that show it without holding on to the playback
 * service: the widget on the home screen and the tile in the quick settings. The service tells it; before
 * the service has run in this process, it is what was kept of the queue ([recall]).
 *
 * Holding a link to the service instead would keep the service alive for as long as the widget exists.
 */
class NowPlaying(private val store: QueueStore) : SessionCleanup, Player.Listener {
    private val mutableState = MutableStateFlow(Playing())
    val state: StateFlow<Playing> = mutableState.asStateFlow()

    @Volatile
    private var told = false

    /** Reads what was kept of the queue, unless the service has spoken already. Reads a file: not for the main thread. */
    fun recall() {
        if (told) return
        val saved = store.read()
        if (!told) mutableState.value = Playing(saved.tracks.getOrNull(saved.index))
    }

    /** The service says what its player does now. */
    fun tell(player: Player) {
        told = true
        // "Playing" is what the button shows: also while a track that was asked for is still loading.
        val entry = player.currentMediaItem?.toQueueTrack()
        mutableState.value = Playing(entry, isPlaying = entry != null && !Util.shouldShowPlayButton(player))
    }

    /** The service is going: what it held stays queued, and nothing plays. */
    fun stopped() {
        mutableState.value = mutableState.value.copy(isPlaying = false)
    }

    override fun onEvents(player: Player, events: Player.Events) {
        if (events.containsAny(
                Player.EVENT_MEDIA_ITEM_TRANSITION, Player.EVENT_TIMELINE_CHANGED, Player.EVENT_PLAY_WHEN_READY_CHANGED,
                Player.EVENT_PLAYBACK_STATE_CHANGED, Player.EVENT_PLAYBACK_SUPPRESSION_REASON_CHANGED,
            )
        ) {
            tell(player)
        }
    }

    /** The device was unlinked: the queue is gone with the account. */
    override suspend fun clear() {
        told = true
        mutableState.value = Playing()
    }
}
