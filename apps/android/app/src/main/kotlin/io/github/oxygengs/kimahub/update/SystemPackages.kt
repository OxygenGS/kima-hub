package io.github.oxygengs.kimahub.update

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.os.Build
import android.provider.Settings
import androidx.core.content.IntentCompat
import androidx.core.content.pm.PackageInfoCompat
import androidx.core.net.toUri
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import javax.inject.Inject

/** [AndroidPackages] as Android does it: the package manager, and an install session. */
class SystemPackages @Inject constructor(@ApplicationContext private val context: Context) : AndroidPackages {
    private val manager: PackageManager get() = context.packageManager

    override fun own(): PackageFacts {
        val info = if (Build.VERSION.SDK_INT >= 33) {
            manager.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(FLAGS.toLong()))
        } else {
            @Suppress("DEPRECATION")
            manager.getPackageInfo(context.packageName, FLAGS)
        }
        return facts(info, current = true) ?: PackageFacts(context.packageName, 0, null)
    }

    override fun of(file: File): PackageFacts? {
        val info = if (Build.VERSION.SDK_INT >= 33) {
            manager.getPackageArchiveInfo(file.path, PackageManager.PackageInfoFlags.of(FLAGS.toLong()))
        } else {
            @Suppress("DEPRECATION")
            manager.getPackageArchiveInfo(file.path, FLAGS)
        }
        return info?.let { facts(it, current = false) }
    }

    override fun canInstall(): Boolean = manager.canRequestPackageInstalls()

    override fun permissionIntent(): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, "package:${context.packageName}".toUri())

    override fun install(file: File) {
        val installer = manager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(file.length())
        }
        val id = installer.createSession(params)
        try {
            installer.openSession(id).use { session ->
                session.openWrite("kima-hub.apk", 0, file.length()).use { out ->
                    file.inputStream().use { it.copyTo(out) }
                    session.fsync(out)
                }
                val answer = Intent(context, InstallReceiver::class.java).setPackage(context.packageName)
                // Mutable: Android writes its answer into it. Explicit, so only this app's receiver gets it.
                val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                session.commit(PendingIntent.getBroadcast(context, id, answer, flags).intentSender)
            }
        } catch (e: Exception) {
            runCatching { installer.abandonSession(id) }
            throw e as? IOException ?: IOException(e)
        }
    }

    /** Package, version and keys. The keys of this app as it is now are its current ones; those of a file include the history. */
    private fun facts(info: PackageInfo, current: Boolean): PackageFacts? {
        val name = info.packageName ?: return null
        val signers: Set<String>? = if (Build.VERSION.SDK_INT >= 28) {
            info.signingInfo?.let { signing ->
                val now = if (signing.hasMultipleSigners()) signing.apkContentsSigners else signing.signingCertificateHistory?.takeLast(1)?.toTypedArray()
                val all = if (current || signing.hasMultipleSigners()) now else signing.signingCertificateHistory
                all?.map(::digest)?.toSet()
            }
        } else {
            @Suppress("DEPRECATION")
            info.signatures?.map(::digest)?.toSet()
        }
        return PackageFacts(name, PackageInfoCompat.getLongVersionCode(info), signers?.takeIf { it.isNotEmpty() })
    }

    private fun digest(signature: Signature): String =
        MessageDigest.getInstance("SHA-256").digest(signature.toByteArray()).joinToString("") { "%02x".format(it) }

    private companion object {
        @Suppress("DEPRECATION")
        val FLAGS = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
    }
}

/** What the receiver needs of the app; see [UpdateInstaller]. */
@EntryPoint
@InstallIn(SingletonComponent::class)
interface InstallReach {
    fun installer(): UpdateInstaller
}

/**
 * Android's answer to an install session of this app. Not exported: only the pending intent the app made
 * itself reaches it. When Android wants the person to confirm, its own window is shown.
 */
class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val installer = EntryPointAccessors.fromApplication(context.applicationContext, InstallReach::class.java).installer()
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
                if (confirm == null) {
                    installer.answered(InstallOutcome.FAILED)
                } else {
                    runCatching { context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                        .onFailure { installer.answered(InstallOutcome.FAILED) }
                }
            }
            PackageInstaller.STATUS_SUCCESS -> installer.answered(InstallOutcome.INSTALLED)
            PackageInstaller.STATUS_FAILURE_ABORTED -> installer.answered(InstallOutcome.CANCELLED)
            else -> installer.answered(InstallOutcome.FAILED)
        }
    }
}
