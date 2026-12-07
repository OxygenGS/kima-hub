package io.github.oxygengs.kimahub.player

import io.github.oxygengs.kimahub.core.session.SessionCleanup
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/** How the rest of the app reaches a playback service that may or may not be running. */
class PlayerSignals(private val store: QueueStore) : SessionCleanup {
    private val stopRequests = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val stop: SharedFlow<Unit> = stopRequests.asSharedFlow()

    /** The device was unlinked: nothing of the old account may keep playing or come back later. */
    override suspend fun clear() {
        store.forget()
        stopRequests.tryEmit(Unit)
    }
}
