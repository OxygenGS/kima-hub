package io.github.oxygengs.kimahub.ui.common

import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.offline.SavedState

/**
 * What the linked server offers this account. A server without sound analysis has no Flow and no
 * "similar tracks": the app leaves those out instead of offering what cannot work.
 */
data class Capabilities(
    val likes: Boolean = true,
    val lyrics: Boolean = true,
    val vibe: Boolean = true,
    val sharedQueue: Boolean = true,
    /** Whether the account may keep music on the device. Without it nothing about downloads is offered. */
    val keepOffline: Boolean = true,
) {
    companion object {
        fun of(account: Account) = Capabilities(
            likes = "likes" in account.capabilities,
            lyrics = "lyrics" in account.capabilities,
            vibe = "vibe" in account.capabilities,
            sharedQueue = "playbackPosition" in account.capabilities,
            keepOffline = account.canKeepOffline,
        )
    }
}

val LocalCapabilities = staticCompositionLocalOf { Capabilities() }

/** The ids of the tracks the account likes, for the hearts in lists. */
val LocalLikedIds = compositionLocalOf<Set<String>> { emptySet() }

/** Every track that is saved on the device or on its way there, for the small marks in lists. */
val LocalSavedTracks = compositionLocalOf<Map<String, SavedState>> { emptyMap() }

/** True while the server cannot be reached: only what is on the device plays. */
val LocalOffline = compositionLocalOf { false }

/** Whether [track] can be played right now: its file exists, and without a connection it is on the device. */
fun Track.playsNow(offline: Boolean, saved: Map<String, SavedState>): Boolean = playable && (!offline || saved[id] == SavedState.DONE)
