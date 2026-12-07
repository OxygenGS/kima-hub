package io.github.oxygengs.kimahub.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Stops what is still running in this scope and waits until it has stopped. A test that replaces
 * `Dispatchers.Main` must not leave work behind that still uses it: the next test would trip over it.
 */
fun CoroutineScope.finish() {
    val job = coroutineContext.job
    job.cancel()
    runBlocking { withTimeoutOrNull(5_000) { job.join() } }
}

fun ViewModel.finish() = viewModelScope.finish()
