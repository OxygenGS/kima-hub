package io.github.oxygengs.kimahub

import io.github.oxygengs.kimahub.core.net.LinkInvite
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Where a `kimahub://link` address waits, between the tap that opened the app and the screen that uses it. */
@Singleton
class InviteInbox @Inject constructor() {
    private val waiting = MutableStateFlow<LinkInvite?>(null)
    val invite: StateFlow<LinkInvite?> = waiting.asStateFlow()

    fun offer(invite: LinkInvite) {
        waiting.value = invite
    }

    /** Hands out the invite once. */
    fun take(): LinkInvite? = waiting.value.also { waiting.value = null }
}

/** A tap on the notification about news from the server, waiting for the screens to open the list. */
@Singleton
class NotificationTaps @Inject constructor() {
    private val waiting = MutableStateFlow(false)
    val tapped: StateFlow<Boolean> = waiting.asStateFlow()

    fun offer() {
        waiting.value = true
    }

    /** True once for each tap. */
    fun take(): Boolean = waiting.value.also { waiting.value = false }
}

/** What a long press on the app's icon offers. */
enum class AppShortcut(val action: String) {
    Resume("io.github.oxygengs.kimahub.shortcut.RESUME"),
    Search("io.github.oxygengs.kimahub.shortcut.SEARCH"),
    Downloads("io.github.oxygengs.kimahub.shortcut.DOWNLOADS");

    companion object {
        fun of(action: String?): AppShortcut? = entries.firstOrNull { it.action == action }
    }
}

/** A shortcut that opened the app, waiting for the screens to carry it out. Only the last one counts. */
@Singleton
class ShortcutInbox @Inject constructor() {
    private val waiting = MutableStateFlow<AppShortcut?>(null)
    val shortcut: StateFlow<AppShortcut?> = waiting.asStateFlow()

    fun offer(shortcut: AppShortcut) {
        waiting.value = shortcut
    }

    /** Hands out the shortcut once. */
    fun take(): AppShortcut? = waiting.value.also { waiting.value = null }
}
