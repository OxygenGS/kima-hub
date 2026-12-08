package io.github.oxygengs.kimahub.ui

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room.Room
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.offline.DownloadKicks
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineCovers
import io.github.oxygengs.kimahub.core.offline.OfflineDb
import io.github.oxygengs.kimahub.core.offline.OfflineFiles
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.OfflineSync
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.work.OfflineWork
import java.io.File
import kotlinx.coroutines.CoroutineScope

/**
 * Everything of offline listening, put together for a test the way the app puts it together, around
 * one stand-in server. [account] can be changed to take the permission to keep music away.
 */
class OfflineStack(context: Context, root: File, scope: CoroutineScope, kicks: DownloadKicks = DownloadKicks(), connection: () -> ServerConnection?) {
    @Volatile
    var account: Account = Account(userId = "contract-user", username = "contract-listener")

    /** How much room the device says it has. */
    @Volatile
    var freeBytes: Long = 64L * 1024 * 1024 * 1024

    val db: OfflineDb = Room.inMemoryDatabaseBuilder(context, OfflineDb::class.java).allowMainThreadQueries().build()
    val settings = OfflineSettings(PreferenceDataStoreFactory.create(scope = scope) { File(root, "offline.preferences_pb") }, scope)
    val files = OfflineFiles(File(root, "offline")) { freeBytes }
    val offline = Offline(db, files, settings, { account }, scope, kick = kicks::kick)
    val downloader = Downloader(db, files, settings, connection, retryPauseMillis = 0)
    val sync = OfflineSync(db, offline, { connection()?.api })
    val covers = OfflineCovers(db, File(File(root, "offline"), "covers"), connection, scope)
    val outbox = Outbox(db, { connection()?.api })
    val connectivity = Connectivity()
    val work = OfflineWork(context, settings)

    /** The app as it is with no connection at all. */
    fun goOffline() = connectivity.networkChanged(network = null, validated = false, unmetered = false)

    fun close() = db.close()
}
