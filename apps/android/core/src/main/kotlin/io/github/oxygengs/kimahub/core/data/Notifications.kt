package io.github.oxygengs.kimahub.core.data

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import io.github.oxygengs.kimahub.core.contract.toNotice
import io.github.oxygengs.kimahub.core.model.NewNotice
import io.github.oxygengs.kimahub.core.model.Notice
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.ServerEvent
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.map
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import java.time.Instant
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * What the server wants the account to know: a download that finished or failed, a playlist that is
 * ready. The server keeps the list and does not push. While the app has the event stream open it hears
 * of changes there ([follow]); otherwise it asks ([refresh], [newSinceLastTold]).
 *
 * Reading and dismissing answer the finger at once and are told to the server right after; when the
 * server does not take the change, the list goes back to what it was.
 *
 * [marker] remembers, on this device, up to which notification the person has been told. It holds a
 * moment in time and nothing of the notifications themselves.
 */
class Notifications(
    private val api: () -> KimaApi?,
    private val marker: DataStore<Preferences>,
) : SessionCleanup {
    private val mutableList = MutableStateFlow<List<Notice>?>(null)
    private val mutableUnread = MutableStateFlow(0)
    private val changes = Mutex()

    /** Not dismissed, newest first, at most a hundred. Null until the server was asked once. */
    val list: StateFlow<List<Notice>?> = mutableList.asStateFlow()

    /** How many are unread, for a badge. 0 until known. */
    val unread: StateFlow<Int> = mutableUnread.asStateFlow()

    /**
     * Reads the list and the unread count. Because the app is asking with its screens open, everything
     * in the list counts as told: the background check will not announce it again.
     */
    suspend fun refresh(): Outcome<Unit> = changes.withLock {
        when (val answer = ask { it.notifications() }) {
            is Outcome.Ok -> {
                val notices = answer.value.map { it.toNotice() }
                mutableList.value = notices
                // The list holds a hundred at most; the count is of all of them, so the server is asked when it could differ.
                val counted = if (notices.size >= FULL_LIST) ask { it.unreadNotifications() }.valueOrNull()?.count else null
                mutableUnread.value = counted ?: notices.count { !it.read }
                tellUntil(notices.newestMillis())
                Outcome.Ok(Unit)
            }
            is Outcome.Failed -> answer
        }
    }

    /** Only the number, for a badge that is shown before the list was ever opened. */
    suspend fun refreshUnread(): Outcome<Int> = ask { it.unreadNotifications() }.map { it.count.coerceAtLeast(0) }.also { answer ->
        if (answer is Outcome.Ok) mutableUnread.value = answer.value
    }

    /**
     * Keeps the list in step with the server for as long as it is collected: once when the stream is
     * connected (again), and whenever the server says a notification arrived, was read or was dismissed.
     * An event says that something changed, not what, so the list is read again. Events of other kinds,
     * and kinds this app does not know, are passed over.
     */
    suspend fun follow(events: Flow<ServerEvent>) {
        events.collect { event ->
            if (event.type == ServerEvent.CONNECTED || event.type in ServerEvent.ABOUT_NOTIFICATIONS) refresh()
        }
    }

    suspend fun markRead(id: String): Outcome<Unit> =
        change({ all -> all.map { if (it.id == id) it.copy(read = true) else it } }) { it.readNotification(id) }

    suspend fun markAllRead(): Outcome<Unit> = change({ all -> all.map { it.copy(read = true) } }) { it.readAllNotifications() }

    /** Dismisses one: it leaves the list, on every device. */
    suspend fun clear(id: String): Outcome<Unit> = change({ all -> all.filterNot { it.id == id } }) { it.clearNotification(id) }

    suspend fun clearAll(): Outcome<Unit> = change({ emptyList() }) { it.clearAllNotifications() }

    /**
     * Shows [change] at once and asks the server for it. A server that refuses, or cannot be reached,
     * puts the list back. One change at a time, so that a list put back is the list as it was.
     */
    private suspend fun change(change: (List<Notice>) -> List<Notice>, call: suspend (KimaApi) -> Any): Outcome<Unit> = changes.withLock {
        val before = mutableList.value
        val unreadBefore = mutableUnread.value
        if (before != null) {
            val after = change(before)
            mutableList.value = after
            // What is not in the list (beyond the first hundred) keeps counting.
            mutableUnread.value = (unreadBefore - before.count { !it.read } + after.count { !it.read }).coerceAtLeast(0)
        }
        when (val answer = ask(call)) {
            is Outcome.Ok -> Outcome.Ok(Unit)
            is Outcome.Failed -> {
                mutableList.value = before
                mutableUnread.value = unreadBefore
                answer
            }
        }
    }

    /**
     * For a check in the background: the unread notifications that are newer than the last one the
     * person was told about, oldest first, with their titles and nothing else. Whatever is returned
     * counts as told from then on, so each is returned once.
     *
     * The very first check on a device tells nothing: what was already waiting when the device was
     * linked is in the list, and announcing all of it at once would only be noise.
     */
    suspend fun newSinceLastTold(): Outcome<List<NewNotice>> = when (val answer = ask { it.notifications() }) {
        is Outcome.Ok -> {
            val notices = answer.value.map { it.toNotice() }
            val told = marker.data.first()[TOLD_UNTIL]
            val fresh = if (told == null) {
                emptyList()
            } else {
                notices.filter { !it.read && (it.createdMillis() ?: Long.MIN_VALUE) > told }.sortedBy { it.createdMillis() }
            }
            // Also when there is nothing in the list: the first check has then been made.
            tellUntil(notices.newestMillis() ?: told ?: 0)
            Outcome.Ok(fresh.map { NewNotice(it.id, it.title) })
        }
        is Outcome.Failed -> answer
    }

    /** Moves the marker forward, never back: a notification that was dismissed must not make older ones new again. */
    private suspend fun tellUntil(millis: Long?) {
        millis ?: return
        marker.edit { stored -> if ((stored[TOLD_UNTIL] ?: Long.MIN_VALUE) < millis) stored[TOLD_UNTIL] = millis }
    }

    private fun Notice.createdMillis(): Long? = createdAt?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }

    private fun List<Notice>.newestMillis(): Long? = mapNotNull { it.createdMillis() }.maxOrNull()

    /** The device was unlinked: the list and the marker belong to the account that was signed in. */
    override suspend fun clear() {
        mutableList.value = null
        mutableUnread.value = 0
        marker.edit { it.clear() }
    }

    private suspend fun <T> ask(call: suspend (KimaApi) -> T): Outcome<T> {
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        return attempt { call(signedIn) }
    }

    private companion object {
        val TOLD_UNTIL = longPreferencesKey("toldUntil")

        /** The server lists at most this many. */
        const val FULL_LIST = 100
    }
}
