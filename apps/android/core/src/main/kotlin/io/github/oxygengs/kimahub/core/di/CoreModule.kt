package io.github.oxygengs.kimahub.core.di

import android.content.Context
import android.os.StatFs
import android.os.storage.StorageManager
import androidx.datastore.preferences.preferencesDataStore
import androidx.room.Room
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import dagger.multibindings.IntoSet
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.DeviceLinker
import io.github.oxygengs.kimahub.core.auth.PasswordSignIn
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.offline.DownloadKicks
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineDb
import io.github.oxygengs.kimahub.core.offline.OfflineFiles
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.OfflineSync
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import io.github.oxygengs.kimahub.core.session.SessionRepository
import java.io.File
import java.io.IOException
import javax.inject.Provider
import javax.inject.Qualifier
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.OkHttpClient

/** A scope that lives as long as the app's process, for work that must outlive a screen. */
@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class AppScope

private val Context.offlinePreferences by preferencesDataStore(name = "offline")

@Module
@InstallIn(SingletonComponent::class)
object CoreModule {
    @Provides
    @Singleton
    @AppScope
    fun appScope(): CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @Provides
    @Singleton
    fun baseClient(): OkHttpClient = ConnectionFactory.baseClient()

    @Provides
    @Singleton
    fun connections(base: OkHttpClient, identity: ClientIdentity) = ConnectionFactory(base, identity)

    @Provides
    @Singleton
    fun probe(connections: ConnectionFactory) = ServerProbe(connections)

    @Provides
    fun linker() = DeviceLinker()

    @Provides
    fun passwordSignIn() = PasswordSignIn()

    @Provides
    @Singleton
    fun sessions(
        store: CredentialStore,
        connections: ConnectionFactory,
        cleanups: Provider<Set<@JvmSuppressWildcards SessionCleanup>>,
        @AppScope scope: CoroutineScope,
    ) = SessionRepository(store, connections, { cleanups.get() }, scope)

    @Provides
    @Singleton
    fun libraryCache(@ApplicationContext context: Context): LibraryCache =
        Room.databaseBuilder(context, LibraryCache::class.java, LibraryCache.FILE_NAME)
            // A cache: a new layout starts it empty instead of converting it.
            .fallbackToDestructiveMigration(dropAllTables = true)
            .build()

    @Provides
    @Singleton
    fun library(cache: LibraryCache, sessions: Provider<SessionRepository>) = Library(cache, { sessions.get().current?.connection?.api })

    @Provides
    @IntoSet
    fun libraryCleanup(library: Library): SessionCleanup = library

    @Provides
    @Singleton
    fun likes(cache: LibraryCache, sessions: Provider<SessionRepository>, outbox: Outbox) =
        Likes(cache, { sessions.get().current?.connection?.api }, later = outbox)

    @Provides
    @IntoSet
    fun likesCleanup(likes: Likes): SessionCleanup = likes

    @Provides
    @Singleton
    fun listening(cache: LibraryCache, sessions: Provider<SessionRepository>) = Listening(cache, { sessions.get().current?.connection?.api })

    @Provides
    @Singleton
    fun offlineDb(@ApplicationContext context: Context): OfflineDb =
        // Not a cache: downloads and the outbox are kept through every update, so there is no starting empty here.
        Room.databaseBuilder(context, OfflineDb::class.java, OfflineDb.FILE_NAME).build()

    @Provides
    @Singleton
    fun offlineFiles(@ApplicationContext context: Context): OfflineFiles {
        val storage = context.getSystemService(StorageManager::class.java)
        return OfflineFiles(File(context.filesDir, "offline")) { folder ->
            try {
                // Counts what the system would clear of other apps' caches to make room, as it asks apps to.
                storage.getAllocatableBytes(storage.getUuidForPath(folder))
            } catch (_: IOException) {
                // The system cannot say which volume this is: what the file system itself reports free.
                StatFs(folder.path).availableBytes
            }
        }
    }

    @Provides
    @Singleton
    fun offlineSettings(@ApplicationContext context: Context, @AppScope scope: CoroutineScope) = OfflineSettings(context.offlinePreferences, scope)

    @Provides
    @Singleton
    fun downloadKicks() = DownloadKicks()

    @Provides
    @Singleton
    fun outbox(db: OfflineDb, sessions: Provider<SessionRepository>) = Outbox(db, { sessions.get().current?.connection?.api })

    @Provides
    @Singleton
    fun offline(
        db: OfflineDb,
        files: OfflineFiles,
        settings: OfflineSettings,
        sessions: Provider<SessionRepository>,
        kicks: DownloadKicks,
        @AppScope scope: CoroutineScope,
    ) = Offline(db, files, settings, { sessions.get().current?.account?.value }, scope, kick = kicks::kick)

    @Provides
    @IntoSet
    fun offlineCleanup(offline: Offline): SessionCleanup = offline

    @Provides
    @Singleton
    fun downloader(db: OfflineDb, files: OfflineFiles, settings: OfflineSettings, sessions: Provider<SessionRepository>) =
        Downloader(db, files, settings, { sessions.get().current?.connection })

    @Provides
    @Singleton
    fun offlineSync(db: OfflineDb, offline: Offline, sessions: Provider<SessionRepository>) =
        OfflineSync(db, offline, { sessions.get().current?.connection?.api })
}
