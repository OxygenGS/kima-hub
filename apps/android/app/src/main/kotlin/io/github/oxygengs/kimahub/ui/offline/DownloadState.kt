package io.github.oxygengs.kimahub.ui.offline

import android.content.Context
import android.text.format.Formatter
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SavedGroupView

/** What the download control of an album or playlist shows. */
sealed interface DownloadState {
    /** The account may not keep music: there is no control at all. */
    data object Hidden : DownloadState

    data object NotSaved : DownloadState

    /** Saved, and tracks are still on their way. */
    data class Progress(val done: Int, val tracks: Int) : DownloadState

    /** Saved, nothing is on its way any more, and yet not every track arrived. */
    data class Incomplete(val done: Int, val tracks: Int) : DownloadState

    data object Downloaded : DownloadState
}

/** [group] is the saved album or playlist, or null when it is not saved. */
fun downloadState(mayKeep: Boolean, group: SavedGroupView?): DownloadState = when {
    !mayKeep -> DownloadState.Hidden
    group == null -> DownloadState.NotSaved
    group.complete -> DownloadState.Downloaded
    group.done + group.failed + group.gone < group.tracks -> DownloadState.Progress(group.done, group.tracks)
    else -> DownloadState.Incomplete(group.done, group.tracks)
}

/** Why downloads that wait are not moving. */
enum class WaitingReason { Wifi, Connection, StorageLimit, DeviceFull, Soon }

/** What is known about the downloads at one moment; see [waitingReason]. */
data class DownloadSnapshot(
    /** How many tracks wait to be fetched. */
    val waiting: Int,
    /** A track is being fetched right now. */
    val running: Boolean,
    /** How the last run ended; null when none ended since the app started. */
    val lastResult: QueueResult?,
    /** The server cannot be reached. */
    val offline: Boolean,
    val wifiOnly: Boolean,
    /** The connection in use is not paid by use. */
    val unmetered: Boolean,
    val usedBytes: Long,
    /** Null for no limit. */
    val limitBytes: Long?,
    val freeBytes: Long,
)

/**
 * The one reason to tell the person, or null when nothing waits or a download is running. What only
 * they can change comes first (room on the device, their own limit), then what passes by itself.
 */
fun waitingReason(snapshot: DownloadSnapshot): WaitingReason? = when {
    snapshot.waiting <= 0 || snapshot.running -> null
    snapshot.lastResult == QueueResult.StorageFull -> {
        // The downloader stops for either; the one with less room left is the one that stopped it.
        val deviceRoom = snapshot.freeBytes - Downloader.MIN_FREE_BYTES
        val limitRoom = snapshot.limitBytes?.minus(snapshot.usedBytes)
        if (limitRoom == null || deviceRoom < limitRoom) WaitingReason.DeviceFull else WaitingReason.StorageLimit
    }
    snapshot.offline -> WaitingReason.Connection
    snapshot.wifiOnly && !snapshot.unmetered -> WaitingReason.Wifi
    snapshot.lastResult == QueueResult.Unreachable -> WaitingReason.Connection
    else -> WaitingReason.Soon
}

/**
 * A size as people read it, "1.2 GB". The limits are counted in units of 1024, as storage is sold, but
 * Android writes sizes in units of 1000: the number is carried over, so that a limit of 10 GB reads
 * "10 GB" and not "11 GB".
 */
fun readableBytes(context: Context, bytes: Long): String {
    var value = bytes.coerceAtLeast(0).toDouble()
    var unit = 1.0
    while (value >= BINARY) {
        value /= BINARY
        unit *= DECIMAL
    }
    return Formatter.formatShortFileSize(context, Math.round(value * unit))
}

private const val BINARY = 1024.0
private const val DECIMAL = 1000.0
