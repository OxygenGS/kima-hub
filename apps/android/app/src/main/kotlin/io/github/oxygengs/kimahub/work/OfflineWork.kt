package io.github.oxygengs.kimahub.work

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.ListenableWorker
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.WorkManager
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.QueueResult
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Asks the system to run the two pieces of background work: fetching what was saved ([DownloadWorker])
 * and sending what waits ([SyncWorker]). The system runs them when their conditions are met, also when
 * the app is closed, and again after the device restarts.
 *
 * Each is one named piece of work, asked for with "append": a new run is put behind the one that is
 * running or waiting. "Keep" would be simpler, but it drops the request when a run exists, and a run
 * that is in its last moment, having already found the queue empty, would then leave what was just
 * queued unfetched until something else asks. Appending never loses a request. To keep a hundred
 * requests from becoming a hundred runs, [waiting] remembers that a run is already behind the current
 * one; the worker lowers it when it starts, before it reads the queue, so every request made after
 * that moment gets a run of its own. The flag lives in memory only: after the process was stopped at
 * most one run too many is asked for, and a run with nothing to do ends at once.
 *
 * "Replace" is used where the run that exists is the wrong one: its conditions changed (Wi-Fi only was
 * switched), or it sits out a long pause after a failure while the connection is back.
 */
@Singleton
class OfflineWork @Inject constructor(@ApplicationContext private val context: Context, private val settings: OfflineSettings) {
    private val downloadWaiting = AtomicBoolean(false)
    private val syncWaiting = AtomicBoolean(false)
    private val mutableLastResult = MutableStateFlow<QueueResult?>(null)
    private val lock = Any()

    /** How the last run of the downloads ended, for the page that says why something waits. Null until one ended. */
    val lastResult: StateFlow<QueueResult?> = mutableLastResult.asStateFlow()

    /**
     * There is something to download, or there may be. [restart] puts a new run in the place of the one
     * that exists, which stops a download that is running; it goes on from the same byte.
     */
    fun downloads(restart: Boolean = false) {
        val network = if (settings.wifiOnly.value) NetworkType.UNMETERED else NetworkType.CONNECTED
        ask(DownloadWorker::class.java, DOWNLOADS, network, downloadWaiting, restart)
    }

    /** There is something to send, or the server may have news about what is saved. */
    fun sync(restart: Boolean = false) = ask(SyncWorker::class.java, SYNC, NetworkType.CONNECTED, syncWaiting, restart)

    /** The device was unlinked: nothing is left to fetch or to send. */
    fun cancelAll() = synchronized(lock) {
        manager()?.run {
            cancelUniqueWork(DOWNLOADS)
            cancelUniqueWork(SYNC)
        }
        downloadWaiting.set(false)
        syncWaiting.set(false)
        mutableLastResult.value = null
    }

    internal fun downloadStarted() = downloadWaiting.set(false)

    internal fun syncStarted() = syncWaiting.set(false)

    fun downloadEnded(result: QueueResult) {
        mutableLastResult.value = result
    }

    /**
     * Asking and cancelling take turns: a request that slips in between the two halves of [cancelAll]
     * would otherwise be cancelled and still be remembered as waiting.
     */
    private fun ask(worker: Class<out ListenableWorker>, name: String, network: NetworkType, waiting: AtomicBoolean, restart: Boolean) = synchronized(lock) {
        if (!restart && !waiting.compareAndSet(false, true)) return
        waiting.set(true)
        val request = OneTimeWorkRequest.Builder(worker)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(network).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, FIRST_PAUSE_SECONDS, TimeUnit.SECONDS)
            .build()
        val asked = manager()?.enqueueUniqueWork(name, if (restart) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.APPEND_OR_REPLACE, request)
        if (asked == null) waiting.set(false)
    }

    /** Null where the system's background work is not there to ask, which on a device does not happen. */
    private fun manager(): WorkManager? = try {
        WorkManager.getInstance(context)
    } catch (_: IllegalStateException) {
        null
    }

    companion object {
        const val DOWNLOADS = "downloads"
        const val SYNC = "sync"

        /** The pause before the first new attempt after the server could not be reached; it doubles from there. */
        private const val FIRST_PAUSE_SECONDS = 30L
    }
}
