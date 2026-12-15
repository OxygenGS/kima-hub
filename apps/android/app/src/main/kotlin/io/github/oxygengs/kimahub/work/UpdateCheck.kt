package io.github.oxygengs.kimahub.work

import android.content.Context
import androidx.core.content.edit
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.updates.AvailableUpdate
import io.github.oxygengs.kimahub.core.updates.ReleaseAnswer
import io.github.oxygengs.kimahub.core.updates.ReleaseFeed
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Looks whether a newer version of the app exists, and remembers the answer. On until the person turns
 * it off in the settings. It only ever tells: nothing is downloaded and nothing is installed.
 *
 * When the app comes into view and the last look is a day or more ago, the system is asked to run
 * [UpdateWorker] once, as soon as there is a connection. Nothing is planned ahead and nothing repeats
 * by itself: the answer is only shown inside the app, so an app that is not opened has no reason to
 * wake the phone or to ask GitHub anything. The system's background work is used for the one request
 * because it waits for a connection by itself and can be cancelled by name.
 *
 * At most one request a day is made, whatever comes of it: the moment is written down before the
 * request goes out, so one that fails is tried again the next day and not sooner. With the switch off
 * no request is made and the work that waits is cancelled. It does not matter whether the device is
 * linked, and unlinking changes nothing here: none of this belongs to an account.
 *
 * The person can also ask at once ([lookNow]), as often as they press: that request is made whatever
 * the switch says and however short ago the last one was, and what it finds is shown.
 */
@Singleton
class UpdateCheck(
    private val context: Context,
    private val feed: ReleaseFeed,
    private val currentVersion: String,
    private val clock: () -> Long,
) {
    @Inject
    constructor(@ApplicationContext context: Context, feed: ReleaseFeed, identity: ClientIdentity) :
        this(context, feed, identity.appVersion, System::currentTimeMillis)

    private val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    private val asking = Mutex()
    private val lock = Any()

    /** The person asked by hand since the switch was last touched: what was found is shown with the switch off too. */
    @Volatile
    private var byHand = false

    private val mutableOn = MutableStateFlow(preferences.getBoolean(ON, true))
    private val mutableAvailable = MutableStateFlow<AvailableUpdate?>(null)
    private val mutableNotice = MutableStateFlow<AvailableUpdate?>(null)

    /** Whether the app looks for updates at all. */
    val on: StateFlow<Boolean> = mutableOn.asStateFlow()

    /** The newer version that was found, for as long as it is newer than this app and the switch is on. */
    val available: StateFlow<AvailableUpdate?> = mutableAvailable.asStateFlow()

    /** [available], until the person has put the notice about that version away. A still newer one shows again. */
    val notice: StateFlow<AvailableUpdate?> = mutableNotice.asStateFlow()

    init {
        publish()
    }

    fun set(on: Boolean) {
        synchronized(lock) {
            preferences.edit { putBoolean(ON, on) }
            mutableOn.value = on
            byHand = false
            publish()
        }
        if (on) appShown() else manager()?.cancelUniqueWork(WORK)
    }

    /** The app came into view: when a look is due, it is asked for. With one already waiting for a connection, nothing changes. */
    fun appShown() {
        if (!mutableOn.value || !due()) return
        val request = OneTimeWorkRequest.Builder(UpdateWorker::class.java)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        manager()?.enqueueUniqueWork(WORK, ExistingWorkPolicy.KEEP, request)
    }

    /**
     * Asks GitHub, unless the switch is off or it was asked less than a day ago. True when a request
     * was made. Two that come at the same moment take turns, and the second finds it done.
     */
    suspend fun lookIfDue(): Boolean = asking.withLock {
        if (!mutableOn.value || !due()) return false
        // Written down first: a request that fails, or that the system stops halfway, also counts for today.
        preferences.edit { putLong(LAST_ASKED, clock()) }
        val answer = feed.ask(currentVersion)
        synchronized(lock) {
            // Turned off while the answer was on its way: it is not used.
            if (answer is ReleaseAnswer.Read && mutableOn.value) {
                preferences.edit { if (answer.update != null) putString(FOUND, answer.update?.version) else remove(FOUND) }
                publish()
            }
        }
        true
    }

    /**
     * Asks GitHub now, because the person asked: whatever the switch says and whenever it was last
     * asked. It counts as today's look. Two that come at the same moment take turns.
     */
    suspend fun lookNow(): Looked = asking.withLock {
        preferences.edit { putLong(LAST_ASKED, clock()) }
        val answer = feed.ask(currentVersion)
        synchronized(lock) {
            when (answer) {
                is ReleaseAnswer.Read -> {
                    byHand = true
                    preferences.edit { if (answer.update != null) putString(FOUND, answer.update?.version) else remove(FOUND) }
                    publish()
                    if (answer.update != null) Looked.NEWER else Looked.NEWEST
                }
                ReleaseAnswer.Failed -> Looked.FAILED
            }
        }
    }

    /** The notice about [update] was seen and put away. What the settings say stays. */
    fun dismiss(update: AvailableUpdate) {
        synchronized(lock) {
            preferences.edit { putString(DISMISSED, update.version) }
            publish()
        }
    }

    /** A clock that was set back does not hold the next look off until it has caught up. */
    private fun due(): Boolean {
        val last = preferences.getLong(LAST_ASKED, 0L)
        val now = clock()
        return last <= 0L || now < last || now - last >= DAY_MILLIS
    }

    /** What was written down is read as carefully as what GitHub says: an update only when it is a version, and newer than this app. */
    private fun publish() {
        val found = if (mutableOn.value || byHand) preferences.getString(FOUND, null)?.let { AvailableUpdate.of(it, currentVersion) } else null
        mutableAvailable.value = found
        mutableNotice.value = found?.takeIf { it.version != preferences.getString(DISMISSED, null) }
    }

    /** Null where the system's background work is not there to ask, which on a device does not happen. */
    private fun manager(): WorkManager? = try {
        WorkManager.getInstance(context)
    } catch (_: IllegalStateException) {
        null
    }

    companion object {
        const val WORK = "update-check"
        const val DAY_MILLIS = 24L * 60 * 60 * 1000
        internal const val PREFERENCES = "update-check"
        internal const val FOUND = "found"
        private const val ON = "on"
        private const val LAST_ASKED = "last-asked"
        private const val DISMISSED = "dismissed"
    }
}

/** What a look the person asked for came to. */
enum class Looked { NEWER, NEWEST, FAILED }

/** What the look for updates in the background needs of the app; see [WorkReach]. */
@EntryPoint
@InstallIn(SingletonComponent::class)
interface UpdateReach {
    fun updates(): UpdateCheck
}

/** The one request to GitHub, run by the system when there is a connection. However it ends, it is not run again by itself. */
class UpdateWorker(context: Context, parameters: WorkerParameters, private val reach: UpdateReach) : CoroutineWorker(context, parameters) {
    /** The constructor the system uses. */
    constructor(context: Context, parameters: WorkerParameters) :
        this(context, parameters, EntryPointAccessors.fromApplication(context.applicationContext, UpdateReach::class.java))

    override suspend fun doWork(): Result {
        reach.updates().lookIfDue()
        return Result.success()
    }
}
