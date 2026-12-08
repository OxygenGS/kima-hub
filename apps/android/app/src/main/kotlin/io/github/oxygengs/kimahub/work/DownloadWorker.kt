package io.github.oxygengs.kimahub.work

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import dagger.hilt.android.EntryPointAccessors
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.offline.DownloadProgress
import io.github.oxygengs.kimahub.core.offline.QueueResult
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch

/**
 * Fetches what waits to be downloaded, in the background. The work itself is the downloader's; this is
 * the part that Android needs: when to run (see [OfflineWork]), a notification while it runs, and what
 * to do when it stops.
 *
 * When the system stops the work (the Wi-Fi is gone, the time it allows is up), the download in hand
 * stops at whatever byte it was, and the system starts the work again when the conditions are back.
 */
class DownloadWorker(context: Context, parameters: WorkerParameters, private val reach: WorkReach) : CoroutineWorker(context, parameters) {
    /** The constructor the system uses. */
    constructor(context: Context, parameters: WorkerParameters) :
        this(context, parameters, EntryPointAccessors.fromApplication(context.applicationContext, WorkReach::class.java))

    override suspend fun doWork(): Result {
        // First, so that whatever is queued from here on gets a run of its own behind this one.
        reach.work().downloadStarted()
        // The app may have been started for this work alone: the link is read before anything is asked.
        reach.sessions().start()
        val result = coroutineScope {
            val showing = launch { showProgress() }
            try {
                reach.downloader().runQueue()
            } finally {
                showing.cancel()
            }
        }
        reach.work().downloadEnded(result)
        // The pictures of what is saved, for the pages that show it without a connection.
        reach.covers().sync()
        return when (result) {
            QueueResult.Finished -> {
                // What was saved may have changed on the server while it was fetched; new tracks ask for a run themselves.
                reach.offlineSync().run()
                Result.success()
            }
            // The system tries again, after a pause that grows.
            QueueResult.Unreachable -> Result.retry()
            // Nothing a new attempt would change: the person makes room, or links the device again.
            QueueResult.StorageFull, QueueResult.NotLinked -> Result.success()
        }
    }

    /**
     * Shows a notification for as long as a track is being fetched, which also keeps the system from
     * stopping the work after a few minutes. Nothing is shown for a run that finds nothing to fetch.
     */
    private suspend fun showProgress() {
        var started = 0
        reach.downloader().progress.filterNotNull().distinctUntilChangedBy { it.trackId }.collect { progress ->
            started++
            foreground(progress, started)
        }
    }

    private suspend fun foreground(progress: DownloadProgress, started: Int) {
        val notification = notification(done = started, total = started + progress.remaining)
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIFICATION_ID, notification)
        }
        try {
            setForeground(info)
        } catch (_: IllegalStateException) {
            // From Android 12 on, an app that is not on screen may not start a foreground service; that is
            // the case when this work starts by itself because the Wi-Fi came back. The download goes on
            // all the same as ordinary background work: the system stops that after some minutes and
            // starts it again later, and the download continues from the byte it had reached.
        }
    }

    /** Says how far along it is, by number. Never a title: the lock screen shows this to whoever holds the phone. */
    private fun notification(done: Int, total: Int): Notification {
        val context = applicationContext
        context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(
            NotificationChannel(CHANNEL, context.getString(R.string.offline_notification_channel), NotificationManager.IMPORTANCE_LOW),
        )
        return NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_download)
            .setContentTitle(context.getString(R.string.offline_notification_title))
            .setContentText(context.getString(R.string.offline_progress, done.toString(), total.toString()))
            .setProgress(total, done - 1, false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .build()
    }

    private companion object {
        const val CHANNEL = "downloads"
        const val NOTIFICATION_ID = 4101
    }
}
