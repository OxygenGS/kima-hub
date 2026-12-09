package io.github.oxygengs.kimahub.core.model

import kotlinx.serialization.Serializable

/** Notifications, Discover Weekly and Release Radar as the screens show them. */

/**
 * Something the server wants the account to know. [type] is the server's word ("download_complete",
 * "playlist_ready", "error", …) and grows over time: one the app does not know is shown as a plain
 * message. The ids are there when the notification is about one of them, to open it from the list.
 */
data class Notice(
    val id: String,
    val type: String,
    val title: String,
    val message: String? = null,
    val read: Boolean = false,
    /** An ISO-8601 moment, as the server gave it. */
    val createdAt: String? = null,
    val albumId: String? = null,
    val artistId: String? = null,
    val playlistId: String? = null,
)

/** A notification the person has not been told about yet: its title and nothing more. */
data class NewNotice(val id: String, val title: String)

/**
 * A suggestion of Discover Weekly that cannot be played: an album still on its way ([pending]) or one
 * the server could not get. For showing only; [id] names nothing in the library.
 */
@Serializable
data class DiscoverRow(
    val id: String,
    val title: String,
    val artist: String = "",
    val album: String = "",
    val pending: Boolean = false,
    /** "high", "medium", "explore", "wildcard", or null for no label (also for a word this app does not know). */
    val tier: String? = null,
    /** A short sample at an outside address, when the server found one. */
    val previewUrl: String? = null,
)

/**
 * The account's newest Discover Weekly. [tracks] are in the library and play like any other track;
 * [pending] and [unavailable] are shown and cannot be played. [stale]: the list is of an earlier week
 * and a new one has not been made yet. All three empty: the account never had one.
 */
@Serializable
data class DiscoverWeek(
    val weekStart: String? = null,
    val weekEnd: String? = null,
    val stale: Boolean = false,
    val tracks: List<Track> = emptyList(),
    val pending: List<DiscoverRow> = emptyList(),
    val unavailable: List<DiscoverRow> = emptyList(),
) {
    val isEmpty: Boolean get() = tracks.isEmpty() && pending.isEmpty() && unavailable.isEmpty()
}

/**
 * An album by an artist the server follows. [status] is "upcoming", "released" (out, not in the library)
 * or "available" (in the library). [canRequest] says the album is out and missing; whether this account
 * may ask for it is [Account.canRequestReleases].
 */
@Serializable
data class Release(
    val key: String,
    val title: String,
    val artistName: String = "",
    /** The MusicBrainz id the request is made with. */
    val albumMbid: String = "",
    /** A moment in time; only its day matters. */
    val releaseDate: String? = null,
    val cover: String? = null,
    val status: String = "",
    val inLibrary: Boolean = false,
    val canRequest: Boolean = false,
)

/** [upcoming] soonest first, [recent] newest first. */
@Serializable
data class ReleaseRadar(val upcoming: List<Release> = emptyList(), val recent: List<Release> = emptyList()) {
    val isEmpty: Boolean get() = upcoming.isEmpty() && recent.isEmpty()
}
