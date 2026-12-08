package io.github.oxygengs.kimahub.work

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Bundle
import androidx.core.content.edit
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.di.AppScope
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.offline.DownloadKicks
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import io.github.oxygengs.kimahub.ui.common.Notices
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Keeps offline listening going for as long as the app's process lives: it is what notices that there
 * is something to fetch or to send, that the connection is back, that a setting changed, or that the
 * account may no longer keep music, and asks for the work that follows from it.
 *
 * Nothing here does the work itself, and nothing here touches disk or network on the main thread.
 */
@Singleton
class OfflineKeeper @Inject constructor(
    @ApplicationContext private val context: Context,
    private val sessions: SessionRepository,
    private val offline: Offline,
    private val outbox: Outbox,
    private val settings: OfflineSettings,
    private val connectivity: Connectivity,
    private val kicks: DownloadKicks,
    private val work: OfflineWork,
    private val notices: Notices,
    @AppScope private val scope: CoroutineScope,
) {
    private val foreground = MutableStateFlow(false)
    private val io: CoroutineDispatcher = Dispatchers.IO

    /** To be called once, when the app starts. */
    fun start(app: Application) {
        kicks.onKick = { work.downloads() }
        app.registerActivityLifecycleCallbacks(Screens())
        scope.launch(io) { connectivity.watch(context) }
        scope.launch { followSession() }
        scope.launch { followOutbox() }
        scope.launch { followConnection() }
        scope.launch { followSettings() }
        scope.launch { followPermission() }
        scope.launch { lookWhileOffline() }
        scope.launch { tellWhatWasRemoved() }
    }

    /** Linked: whatever waits from before is taken up. Unlinked: there is nothing left to do. */
    private suspend fun followSession() {
        sessions.state.map { it is SessionState.SignedIn }.distinctUntilChanged().collect { linked ->
            if (linked) {
                work.sync()
                work.downloads()
            } else if (sessions.state.value is SessionState.SignedOut) {
                work.cancelAll()
            }
        }
    }

    /** Something new waits to be sent. Entries leaving the outbox are the work's own doing and ask for nothing. */
    private suspend fun followOutbox() {
        var before = 0
        outbox.size.distinctUntilChanged().collect { size ->
            if (size > before) work.sync()
            before = size
        }
    }

    /**
     * The connection is back: what waits goes now, also when the system had put the work to rest for a
     * long pause after earlier failures.
     */
    private suspend fun followConnection() {
        connectivity.offline.drop(1).collect { offlineNow ->
            if (!offlineNow && sessions.current != null) {
                work.sync(restart = true)
                work.downloads(restart = true)
            }
        }
    }

    private suspend fun followSettings() {
        // The kind of connection the downloads wait for is part of the work that was asked for: another
        // choice needs the work asked for anew. The first value is only what the work already assumed.
        scope.launch { settings.wifiOnly.drop(1).collect { work.downloads(restart = true) } }
        // A higher limit lets what waited for room go on.
        settings.limitBytes.drop(1).collect { work.downloads() }
    }

    /**
     * The server cannot take downloads back from a device, so the app does it as soon as it learns that
     * the account may not keep music. The person is told once, the next time they look at the app.
     */
    private suspend fun followPermission() {
        sessions.state
            .flatMapLatest { (it as? SessionState.SignedIn)?.session?.account ?: emptyFlow() }
            .map { it.canKeepOffline }
            .distinctUntilChanged()
            .collect { allowed ->
                if (allowed) return@collect
                val had = offline.groups.first().isNotEmpty()
                offline.enforcePermission()
                if (had) withContext(io) { memory().edit { putBoolean(REMOVED, true) } }
                if (had && foreground.value) tellRemoved()
            }
    }

    private suspend fun tellWhatWasRemoved() {
        foreground.collectLatest { visible -> if (visible) tellRemoved() }
    }

    private suspend fun tellRemoved() {
        val owed = withContext(io) { memory().getBoolean(REMOVED, false) }
        if (!owed) return
        notices.tellWhenShown(R.string.offline_removed_by_permission)
        withContext(io) { memory().edit { remove(REMOVED) } }
    }

    /**
     * While the app is looked at without a connection, the server is asked now and then who this is.
     * The first answer ends "offline" (see [Connectivity]) and with that sets everything else going.
     * Coming on screen also asks for what waits to be sent.
     */
    private suspend fun lookWhileOffline() {
        foreground.collectLatest { visible ->
            if (!visible) return@collectLatest
            if (sessions.current != null) work.sync()
            while (true) {
                delay(LOOK_EVERY_MILLIS)
                if (connectivity.offline.value && sessions.current != null) sessions.refreshAccount()
            }
        }
    }

    private fun memory() = context.getSharedPreferences("offline-notes", Context.MODE_PRIVATE)

    /** Whether any screen of the app is showing. */
    private inner class Screens : Application.ActivityLifecycleCallbacks {
        private var started = 0

        override fun onActivityStarted(activity: Activity) {
            started++
            foreground.value = true
        }

        override fun onActivityStopped(activity: Activity) {
            started = (started - 1).coerceAtLeast(0)
            foreground.value = started > 0
        }

        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit

        override fun onActivityResumed(activity: Activity) = Unit

        override fun onActivityPaused(activity: Activity) = Unit

        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit

        override fun onActivityDestroyed(activity: Activity) = Unit
    }

    private companion object {
        const val REMOVED = "removedByPermission"
        const val LOOK_EVERY_MILLIS = 20_000L
    }
}
