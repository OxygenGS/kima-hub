package io.github.oxygengs.kimahub.core.di

import android.content.Context
import android.os.StatFs
import android.os.SystemClock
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
import io.github.oxygengs.kimahub.core.data.Audiobooks
import io.github.oxygengs.kimahub.core.data.Cast
import io.github.oxygengs.kimahub.core.data.Discovery
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Notifications
import io.github.oxygengs.kimahub.core.data.Podcasts
import io.github.oxygengs.kimahub.core.data.Vibe
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.offline.DownloadKicks
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineCovers
import io.github.oxygengs.kimahub.core.offline.OfflineDb
import io.github.oxygengs.kimahub.core.offline.OfflineFiles
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.OfflineSync
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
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
private val Context.notificationMarker by preferencesDataStore(name = "notifications")

@Module
@InstallIn(SingletonComponent::class)
object CoreModule {
    @Provides
    @Singleton
    @AppScope
    fun appScope(): CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** The sessions are asked for only when a request is made: they are themselves built on the client below. */
    @Provides
    @Singleton
    fun connectivity(sessions: Provider<SessionRepository>) = Connectivity(linkedHost = { sessions.get().current?.connection?.address?.host })

    /** Every request of the app passes [connectivity], which notes whether the linked server answered. */
    @Provides
    @Singleton
    fun baseClient(connectivity: Connectivity): OkHttpClient = ConnectionFactory.baseClient().newBuilder().addInterceptor(connectivity).build()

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
        Room.databaseBuilder(context, OfflineDb::class.java, OfflineDb.FILE_NAME).addMigrations(*OfflineDb.MIGRATIONS).build()

    @Provides
    @Singleton
    fun offlineFiles(@ApplicationContext context: Context): OfflineFiles {
        val storage = context.getSystemService(StorageManager::class.java)
        return OfflineFiles(File(context.filesDir, OFFLINE_FOLDER)) { folder ->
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

    /** Inside the folder of the downloads, so that whatever removes all downloads removes the pictures with them. */
    @Provides
    @Singleton
    fun offlineCovers(@ApplicationContext context: Context, db: OfflineDb, sessions: Provider<SessionRepository>, @AppScope scope: CoroutineScope) =
        OfflineCovers(db, File(File(context.filesDir, OFFLINE_FOLDER), "covers"), { sessions.get().current?.connection }, scope)

    @Provides
    @IntoSet
    fun offlineCoversCleanup(covers: OfflineCovers): SessionCleanup = covers

    @Provides
    @Singleton
    fun offlineSync(db: OfflineDb, offline: Offline, sessions: Provider<SessionRepository>) =
        OfflineSync(db, offline, { sessions.get().current?.connection?.api })

    /** Where listening stopped in episodes and books: told to the server, or kept in the outbox until it can be. */
    @Provides
    @Singleton
    fun spokenProgress(outbox: Outbox, sessions: Provider<SessionRepository>, connectivity: Connectivity) =
        SpokenProgress({ sessions.get().current?.connection?.api }, outbox, offline = { connectivity.offline.value })

    @Provides
    @IntoSet
    fun spokenProgressCleanup(progress: SpokenProgress): SessionCleanup = progress

    @Provides
    @Singleton
    fun podcasts(cache: LibraryCache, sessions: Provider<SessionRepository>, progress: SpokenProgress, offline: Offline) =
        Podcasts(cache, { sessions.get().current?.connection?.api }, progress, onUnsubscribed = offline::removeEpisodesOf)

    @Provides
    @Singleton
    fun audiobooks(cache: LibraryCache, sessions: Provider<SessionRepository>, progress: SpokenProgress) =
        Audiobooks(cache, { sessions.get().current?.connection?.api }, { sessions.get().current?.account?.value }, progress)

    @Provides
    @Singleton
    fun notifications(@ApplicationContext context: Context, sessions: Provider<SessionRepository>) =
        Notifications({ sessions.get().current?.connection?.api }, context.notificationMarker)

    @Provides
    @IntoSet
    fun notificationsCleanup(notifications: Notifications): SessionCleanup = notifications

    @Provides
    @Singleton
    fun vibe(sessions: Provider<SessionRepository>) = Vibe { sessions.get().current?.connection?.api }

    @Provides
    @Singleton
    fun discovery(cache: LibraryCache, sessions: Provider<SessionRepository>) =
        Discovery(cache, { sessions.get().current?.connection?.api }, { sessions.get().current?.account?.value })

    @Provides
    @Singleton
    fun cast(sessions: Provider<SessionRepository>) = Cast(
        api = { sessions.get().current?.connection?.api },
        // The address this device reaches the server at is the one the speaker is told to fetch from.
        mediaBase = { sessions.get().current?.connection?.address?.display },
        clock = SystemClock::elapsedRealtime,
    )

    @Provides
    @IntoSet
    fun castCleanup(cast: Cast): SessionCleanup = cast

    private const val OFFLINE_FOLDER = "offline"
}
