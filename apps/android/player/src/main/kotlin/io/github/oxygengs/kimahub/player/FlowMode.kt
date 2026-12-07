package io.github.oxygengs.kimahub.player

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

/**
 * A queue that Flow made and keeps extending.
 *
 * [trackIds] is that queue, in order. [recent] are tracks this session dropped from the front of a long
 * queue: they are not chosen again soon. [armed] is true once the player has taken the queue.
 */
@Serializable
data class FlowSession(val trackIds: List<String> = emptyList(), val recent: List<String> = emptyList(), val armed: Boolean = false) {
    /** What the server is asked to leave out of the next batch. */
    fun known(): List<String> = (recent + trackIds).distinct()
}

/**
 * Whether the queue is Flow's. The screens start a session, the playback service keeps it going: when
 * few tracks are left it asks the server for the ones that follow, also with the screen off.
 *
 * As in the web app, a session lasts while the queue is exactly the one Flow made, played in order.
 * Adding, removing or moving a track, shuffle, another queue, or another device taking over ends it:
 * the music goes on, the queue is just no longer extended.
 */
class FlowMode(
    private val store: QueueStore? = null,
    private val scope: CoroutineScope? = null,
    private val io: CoroutineDispatcher = Dispatchers.IO,
) {
    private val mutable = MutableStateFlow(store?.readFlow())
    val session: StateFlow<FlowSession?> = mutable.asStateFlow()

    /** Call right before the queue Flow made is handed to the player. */
    fun start(trackIds: List<String>) = set(if (trackIds.isEmpty()) null else FlowSession(trackIds))

    fun stop() = set(null)

    /** The player's queue as it now is. Told by the playback service whenever it changes. */
    fun seen(queueIds: List<String>, shuffle: Boolean) {
        val now = mutable.value ?: return
        val own = !shuffle && queueIds == now.trackIds
        if (own && !now.armed) set(now.copy(armed = true))
        if (!own && now.armed) set(null)
    }

    /** The playback service put [added] at the end, after taking [dropped] played tracks from the front. */
    fun extended(added: List<String>, dropped: Int = 0) {
        val now = mutable.value ?: return
        val gone = now.trackIds.take(dropped.coerceAtLeast(0))
        set(now.copy(trackIds = now.trackIds.drop(gone.size) + added, recent = (now.recent + gone).takeLast(RECENT)))
    }

    private fun set(next: FlowSession?) {
        if (mutable.value == next) return
        mutable.value = next
        val files = store ?: return
        scope?.launch(io) { files.writeFlow(mutable.value) }
    }

    companion object {
        /** How many dropped tracks a session remembers. */
        const val RECENT = 180
    }
}
