package io.github.oxygengs.kimahub.work

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.MainActivity
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Notifications
import io.github.oxygengs.kimahub.core.model.NewNotice
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import io.github.oxygengs.kimahub.core.session.SessionRepository
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The check for new notifications in the background, which the person turns on in the settings. Off
 * until then: it is one more thing that wakes the phone, and the bell shows the same while the app is
 * open. When on, the system runs [NotificationWorker] about every half hour, only with a connection.
 */
@Singleton
class NotificationCheck @Inject constructor(@ApplicationContext private val context: Context) : SessionCleanup {
    private val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    private val mutableOn = MutableStateFlow(preferences.getBoolean(ON, false))
    val on: StateFlow<Boolean> = mutableOn.asStateFlow()

    fun set(on: Boolean) {
        preferences.edit { putBoolean(ON, on) }
        mutableOn.value = on
        if (on) schedule() else manager()?.cancelUniqueWork(WORK)
    }

    /** The device was unlinked: there is no account to check for. */
    override suspend fun clear() = set(false)

    private fun schedule() {
        val request = PeriodicWorkRequest.Builder(NotificationWorker::class.java, EVERY_MINUTES, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        manager()?.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    /** Null where the system's background work is not there to ask, which on a device does not happen. */
    private fun manager(): WorkManager? = try {
        WorkManager.getInstance(context)
    } catch (_: IllegalStateException) {
        null
    }

    companion object {
        const val WORK = "notifications"
        private const val PREFERENCES = "notification-check"
        private const val ON = "on"
        private const val EVERY_MINUTES = 30L
    }
}

/** What the check in the background needs of the app; see [WorkReach]. */
@EntryPoint
@InstallIn(SingletonComponent::class)
interface NotificationReach {
    fun sessions(): SessionRepository

    fun notifications(): Notifications
}

/**
 * Asks the server whether there are notifications the person was not told about yet, and says so in
 * one notification of the system: the title of one, or how many there are. Tapping it opens the list.
 */
class NotificationWorker(context: Context, parameters: WorkerParameters, private val reach: NotificationReach) : CoroutineWorker(context, parameters) {
    /** The constructor the system uses. */
    constructor(context: Context, parameters: WorkerParameters) :
        this(context, parameters, EntryPointAccessors.fromApplication(context.applicationContext, NotificationReach::class.java))

    override suspend fun doWork(): Result {
        val sessions = reach.sessions()
        sessions.start()
        val account = sessions.current?.account?.value ?: return Result.success()
        if (!account.supportsNotifications) return Result.success()
        return when (val answer = reach.notifications().newSinceLastTold()) {
            is Outcome.Ok -> {
                if (answer.value.isNotEmpty()) tell(applicationContext, answer.value)
                Result.success()
            }
            // The next run comes by itself; a server that could not be reached is not worth a faster one.
            is Outcome.Failed -> if (answer.failure is Failure.Unreachable) Result.retry() else Result.success()
        }
    }

    companion object {
        const val CHANNEL = "notifications"
        const val NOTIFICATION_ID = 4201

        /** Opens the app on the list of notifications. */
        const val ACTION_OPEN = "io.github.oxygengs.kimahub.OPEN_NOTIFICATIONS"

        /** Puts the news in one notification of the system, in the place of the one before it. */
        fun tell(context: Context, fresh: List<NewNotice>) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) {
                return
            }
            context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(
                NotificationChannel(CHANNEL, context.getString(R.string.notifications_channel), NotificationManager.IMPORTANCE_DEFAULT),
            )
            val open = PendingIntent.getActivity(
                context,
                0,
                Intent(context, MainActivity::class.java).setAction(ACTION_OPEN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val title = if (fresh.size == 1) fresh.single().title else context.resources.getQuantityString(R.plurals.notifications_new, fresh.size, fresh.size)
            val builder = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentIntent(open)
                .setAutoCancel(true)
                .setCategory(NotificationCompat.CATEGORY_SOCIAL)
            if (fresh.size > 1) {
                builder.setContentText(fresh.last().title)
                builder.setStyle(NotificationCompat.InboxStyle().also { style -> fresh.takeLast(MAX_LINES).reversed().forEach { style.addLine(it.title) } })
            } else {
                builder.setContentText(context.getString(R.string.notifications_title))
            }
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
        }

        private const val MAX_LINES = 5
    }
}
