package io.github.oxygengs.kimahub.ui.common

import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import io.github.oxygengs.kimahub.core.model.Account

/**
 * What the linked server offers this account. A server without sound analysis has no Flow and no
 * "similar tracks": the app leaves those out instead of offering what cannot work.
 */
data class Capabilities(val likes: Boolean = true, val lyrics: Boolean = true, val vibe: Boolean = true, val sharedQueue: Boolean = true) {
    companion object {
        fun of(account: Account) = Capabilities(
            likes = "likes" in account.capabilities,
            lyrics = "lyrics" in account.capabilities,
            vibe = "vibe" in account.capabilities,
            sharedQueue = "playbackPosition" in account.capabilities,
        )
    }
}

val LocalCapabilities = staticCompositionLocalOf { Capabilities() }

/** The ids of the tracks the account likes, for the hearts in lists. */
val LocalLikedIds = compositionLocalOf<Set<String>> { emptySet() }
