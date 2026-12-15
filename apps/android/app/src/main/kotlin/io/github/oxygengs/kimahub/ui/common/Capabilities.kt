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
    /*
     * What contract level 4 brought. Each is off unless the linked server says it has it: on an older
     * server none of these is shown anywhere.
     */
    val podcasts: Boolean = false,
    val audiobooks: Boolean = false,
    val notifications: Boolean = false,
    /** Search by a description of the sound, and a path from one track to another. */
    val soundSearch: Boolean = false,
    val discover: Boolean = false,
    val releaseRadar: Boolean = false,
    /** Release Radar is there and this account may ask the server for an album. */
    val requestReleases: Boolean = false,
    /** Podcasts are there and this account may keep an episode on the device. */
    val keepEpisodes: Boolean = false,
    /** What contract level 5 brought: playing on a speaker or a TV through the server. */
    val cast: Boolean = false,
    /** What contract level 6 brought: a speaker that plays follows shuffle, repeat and the queue. */
    val castQueue: Boolean = false,
) {
    companion object {
        fun of(account: Account) = Capabilities(
            likes = "likes" in account.capabilities,
            lyrics = "lyrics" in account.capabilities,
            vibe = "vibe" in account.capabilities,
            sharedQueue = "playbackPosition" in account.capabilities,
            keepOffline = account.canKeepOffline,
            podcasts = account.supportsPodcasts,
            audiobooks = account.supportsAudiobooks,
            notifications = account.supportsNotifications,
            soundSearch = account.supportsVibeSearch,
            discover = account.supportsDiscover,
            releaseRadar = account.supportsReleaseRadar,
            requestReleases = account.canRequestReleases,
            keepEpisodes = account.canKeepEpisodes,
            cast = account.supportsCast,
            castQueue = account.castFollowsQueue,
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
