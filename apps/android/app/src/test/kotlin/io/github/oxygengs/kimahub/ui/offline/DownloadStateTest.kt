package io.github.oxygengs.kimahub.ui.offline

import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SavedGroupView
import org.junit.Assert.assertEquals
import org.junit.Test

/** What the download control shows, and the one reason given for downloads that wait. */
class DownloadStateTest {
    private fun group(tracks: Int, done: Int, failed: Int = 0, gone: Int = 0) =
        SavedGroupView("album/a", GroupKind.ALBUM, "a", "First Light", "Aurora Fields", null, tracks = tracks, done = done, failed = failed, gone = gone, bytes = 0)

    private val gb = 1024L * 1024 * 1024

    private fun snapshot(
        waiting: Int = 3,
        running: Boolean = false,
        lastResult: QueueResult? = null,
        offline: Boolean = false,
        wifiOnly: Boolean = true,
        unmetered: Boolean = true,
        usedBytes: Long = gb,
        limitBytes: Long? = 10 * gb,
        freeBytes: Long = 50 * gb,
    ) = DownloadSnapshot(waiting, running, lastResult, offline, wifiOnly, unmetered, usedBytes, limitBytes, freeBytes)

    @Test
    fun `something that is not saved offers the download`() {
        assertEquals(DownloadState.NotSaved, downloadState(mayKeep = true, group = null))
    }

    @Test
    fun `while tracks are on their way the control counts them`() {
        assertEquals(DownloadState.Progress(done = 3, tracks = 10), downloadState(true, group(tracks = 10, done = 3)))
        assertEquals("A track that failed does not stop the count of the others", DownloadState.Progress(3, 10), downloadState(true, group(10, 3, failed = 2)))
    }

    @Test
    fun `when every track has arrived it says downloaded`() {
        assertEquals(DownloadState.Downloaded, downloadState(true, group(tracks = 10, done = 10)))
    }

    @Test
    fun `when nothing is on its way any more and tracks are missing, it does not say downloaded`() {
        assertEquals(DownloadState.Incomplete(8, 10), downloadState(true, group(tracks = 10, done = 8, failed = 1, gone = 1)))
    }

    @Test
    fun `an account that may not keep music gets no control, whatever is saved`() {
        assertEquals(DownloadState.Hidden, downloadState(mayKeep = false, group = null))
        assertEquals(DownloadState.Hidden, downloadState(mayKeep = false, group = group(10, 10)))
    }

    @Test
    fun `nothing is said when nothing waits, or when a download is running`() {
        assertEquals(null, waitingReason(snapshot(waiting = 0, offline = true)))
        assertEquals(null, waitingReason(snapshot(running = true, wifiOnly = true, unmetered = false)))
    }

    @Test
    fun `on mobile data with Wi-Fi only chosen, the downloads wait for Wi-Fi`() {
        assertEquals(WaitingReason.Wifi, waitingReason(snapshot(wifiOnly = true, unmetered = false)))
        assertEquals("With any connection allowed they do not", WaitingReason.Soon, waitingReason(snapshot(wifiOnly = false, unmetered = false)))
    }

    @Test
    fun `without a connection, or when the server did not answer, they wait for a connection`() {
        assertEquals(WaitingReason.Connection, waitingReason(snapshot(offline = true, unmetered = false)))
        assertEquals(WaitingReason.Connection, waitingReason(snapshot(lastResult = QueueResult.Unreachable)))
    }

    @Test
    fun `when the person's own limit stopped them, that is the reason`() {
        assertEquals(WaitingReason.StorageLimit, waitingReason(snapshot(lastResult = QueueResult.StorageFull, usedBytes = 10 * gb - 1000, limitBytes = 10 * gb)))
    }

    @Test
    fun `when the device has less room than the limit leaves, the device is the reason`() {
        val nearlyFull = Downloader.MIN_FREE_BYTES + 1000
        assertEquals(WaitingReason.DeviceFull, waitingReason(snapshot(lastResult = QueueResult.StorageFull, usedBytes = gb, limitBytes = 10 * gb, freeBytes = nearlyFull)))
        assertEquals(WaitingReason.DeviceFull, waitingReason(snapshot(lastResult = QueueResult.StorageFull, limitBytes = null, freeBytes = nearlyFull)))
    }

    @Test
    fun `room comes before the connection, because only the person can do something about it`() {
        assertEquals(WaitingReason.StorageLimit, waitingReason(snapshot(lastResult = QueueResult.StorageFull, usedBytes = 10 * gb, offline = true)))
    }
}
