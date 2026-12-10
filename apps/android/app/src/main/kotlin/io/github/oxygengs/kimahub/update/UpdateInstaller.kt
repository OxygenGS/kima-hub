package io.github.oxygengs.kimahub.update

import android.content.Context
import android.content.Intent
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.oxygengs.kimahub.core.updates.AvailableUpdate
import io.github.oxygengs.kimahub.core.updates.DownloadAnswer
import io.github.oxygengs.kimahub.core.updates.DownloadFailure
import io.github.oxygengs.kimahub.core.updates.UpdateDownload
import java.io.File
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Where updating the app to a newer version stands. */
sealed interface InstallState {
    /** Nothing is being done. */
    data object Idle : InstallState

    /** Android has not yet allowed this app to install apps; the person is asked to allow it once. */
    data class NeedsPermission(val update: AvailableUpdate) : InstallState

    data class Downloading(val update: AvailableUpdate, val read: Long, val total: Long?) : InstallState {
        /** 0 to 100, or null while the size is not known. */
        val percent: Int? get() = total?.takeIf { it > 0 }?.let { ((read * 100) / it).toInt().coerceIn(0, 100) }
    }

    /** The file is complete: whether it may replace this app is being checked. */
    data class Checking(val update: AvailableUpdate) : InstallState

    /** Handed to Android, which asks the person to confirm and then replaces the app. */
    data class Installing(val update: AvailableUpdate) : InstallState

    data class Failed(val update: AvailableUpdate, val problem: InstallProblem) : InstallState
}

enum class InstallProblem {
    /** The download did not finish. Trying again later can work. */
    NETWORK,

    /** The release has no file for this app (yet). */
    MISSING,

    /** The file that came is not the one the release names. It was deleted. */
    DAMAGED,

    /** The file is not this app, or not signed with this app's key. It was deleted and not installed. */
    NOT_THIS_APP,

    /** The file is an older version than this app. */
    NOT_NEWER,

    /** Android did not install it. */
    INSTALL,
}

/** What the app knows of an installable file, or of itself. */
data class PackageFacts(
    val packageName: String,
    val versionCode: Long,
    /** SHA-256 of the signing certificates, history included; null where Android cannot say. */
    val signers: Set<String>?,
)

/** What is asked of Android: kept apart so that the steps can be tried without a device. */
interface AndroidPackages {
    /** This app as it is installed. */
    fun own(): PackageFacts

    /** The file as Android reads it; null when it is not an app at all. */
    fun of(file: File): PackageFacts?

    /** Whether this app may ask Android to install apps (the person allows it once, in Android's settings). */
    fun canInstall(): Boolean

    /** Android's page where the person allows it. */
    fun permissionIntent(): Intent

    /** Hands the file to Android. The answer comes to [InstallReceiver]. */
    @Throws(IOException::class)
    fun install(file: File)
}

/**
 * Updates the app from inside it: downloads the newer version from GitHub, checks it and asks Android to
 * install it. Only ever when the person taps for it; nothing is downloaded or installed by itself.
 *
 * The checks, each before the next step:
 * 1. the file is the one its release names by its SHA-256 ([UpdateDownload]);
 * 2. it is this app (the same package name), and not an older version;
 * 3. it is signed with the key this app is signed with. Android checks this too, and refuses an update
 *    signed with another key; checking it here first gives a clear answer instead of Android's.
 * Then Android itself shows what will be installed and asks the person to confirm.
 *
 * The file is kept in the app's cache until the next update starts or the app starts again.
 */
@Singleton
class UpdateInstaller(
    private val folder: File,
    private val download: UpdateDownload,
    private val packages: AndroidPackages,
    private val scope: CoroutineScope,
) {
    @Inject
    constructor(@ApplicationContext context: Context, download: UpdateDownload, packages: AndroidPackages) :
        this(File(context.cacheDir, FOLDER), download, packages, CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate))

    private val mutableState = MutableStateFlow<InstallState>(InstallState.Idle)
    private var job: Job? = null

    val state: StateFlow<InstallState> = mutableState.asStateFlow()

    init {
        // What an earlier update left: by now it is installed, or not wanted.
        scope.launch(Dispatchers.IO) { folder.listFiles()?.forEach(File::delete) }
    }

    /** Downloads [update], checks it and hands it to Android. With one on its way already, nothing changes. */
    fun start(update: AvailableUpdate) {
        if (busy()) return
        if (!packages.canInstall()) {
            mutableState.value = InstallState.NeedsPermission(update)
            return
        }
        mutableState.value = InstallState.Downloading(update, 0, null)
        job = scope.launch {
            val answer = download.download(update, folder) { read, total ->
                mutableState.value = InstallState.Downloading(update, read, total)
            }
            when (answer) {
                is DownloadAnswer.Failed -> mutableState.value = InstallState.Failed(update, answer.reason.problem())
                is DownloadAnswer.Done -> check(update, answer.file)
            }
        }
    }

    /** Back from Android's settings: when installing apps is allowed now, the update goes on by itself. */
    fun returned() {
        val waiting = mutableState.value as? InstallState.NeedsPermission ?: return
        if (packages.canInstall()) {
            mutableState.value = InstallState.Idle
            start(waiting.update)
        }
    }

    /** Android's page where installing apps is allowed. */
    fun permissionIntent(): Intent = packages.permissionIntent()

    /** Stops a download. What is installing is Android's to stop. */
    fun cancel() {
        if (mutableState.value !is InstallState.Downloading && mutableState.value !is InstallState.NeedsPermission && mutableState.value !is InstallState.Failed) return
        job?.cancel()
        job = null
        mutableState.value = InstallState.Idle
    }

    /** Android's answer, through [InstallReceiver]. */
    fun answered(outcome: InstallOutcome) {
        val update = when (val now = mutableState.value) {
            is InstallState.Installing -> now.update
            // Handed over just now: an early answer is not lost.
            is InstallState.Checking -> now.update
            else -> return
        }
        mutableState.value = when (outcome) {
            // The app is replaced and started anew; this is seldom heard.
            InstallOutcome.INSTALLED, InstallOutcome.CANCELLED -> InstallState.Idle
            InstallOutcome.FAILED -> InstallState.Failed(update, InstallProblem.INSTALL)
        }
    }

    private fun busy() = when (mutableState.value) {
        is InstallState.Downloading, is InstallState.Checking, is InstallState.Installing -> true
        else -> false
    }

    private suspend fun check(update: AvailableUpdate, file: File) {
        mutableState.value = InstallState.Checking(update)
        val problem = withContext(Dispatchers.IO) {
            val own = packages.own()
            val found = packages.of(file)
            when {
                found == null || found.packageName != own.packageName -> InstallProblem.NOT_THIS_APP
                !sameKey(own.signers, found.signers) -> InstallProblem.NOT_THIS_APP
                found.versionCode < own.versionCode -> InstallProblem.NOT_NEWER
                else -> null
            }
        }
        if (problem != null) {
            file.delete()
            mutableState.value = InstallState.Failed(update, problem)
            return
        }
        val handed = withContext(Dispatchers.IO) {
            try {
                packages.install(file)
                true
            } catch (_: IOException) {
                false
            } catch (_: SecurityException) {
                false
            }
        }
        // Android may have answered already, while the file was being handed over: then that answer stands.
        if (mutableState.value == InstallState.Checking(update)) {
            mutableState.value = if (handed) InstallState.Installing(update) else InstallState.Failed(update, InstallProblem.INSTALL)
        }
    }

    companion object {
        const val FOLDER = "updates"

        /**
         * Every key this app is signed with now must be among the file's, its history included (a key that
         * was rotated leaves the old one in the history). Where Android cannot say for one of the two
         * (Android 8 does not read it from a file), Android's own check at installing is what holds.
         */
        internal fun sameKey(own: Set<String>?, found: Set<String>?): Boolean {
            if (own.isNullOrEmpty() || found == null) return true
            return own.all { it in found }
        }

        private fun DownloadFailure.problem() = when (this) {
            DownloadFailure.NETWORK -> InstallProblem.NETWORK
            DownloadFailure.MISSING -> InstallProblem.MISSING
            DownloadFailure.TOO_LARGE, DownloadFailure.DAMAGED -> InstallProblem.DAMAGED
        }
    }
}

/** How Android's installing ended, as far as the app hears of it. */
enum class InstallOutcome { INSTALLED, CANCELLED, FAILED }
