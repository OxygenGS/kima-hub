package io.github.oxygengs.kimahub.ui.common

import io.github.oxygengs.kimahub.core.data.Loaded
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * One page's data for a screen: what is shown now, whether the server is being asked, and whether that
 * went wrong. Asking again never takes away what is already on screen.
 */
class LoadedSource<T>(private val scope: CoroutineScope, private val source: (force: Boolean) -> Flow<Loaded<T>>) {
    private val mutable = MutableStateFlow(Loaded<T>(refreshing = true))
    val state: StateFlow<Loaded<T>> = mutable.asStateFlow()

    private var job: Job? = null

    /**
     * Shows a change the person just made, before the server has confirmed it. An answer that is still
     * on its way was asked for before the change and would undo it on screen: it is no longer waited for.
     */
    fun change(transform: (T) -> T) {
        job?.cancel()
        mutable.update { before -> before.copy(value = before.value?.let(transform), refreshing = false) }
    }

    fun load(force: Boolean = false) {
        job?.cancel()
        job = scope.launch {
            source(force).collect { next -> mutable.update { before -> next.copy(value = next.value ?: before.value) } }
        }
    }
}
