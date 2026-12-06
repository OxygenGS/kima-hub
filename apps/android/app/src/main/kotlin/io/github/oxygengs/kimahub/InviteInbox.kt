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
