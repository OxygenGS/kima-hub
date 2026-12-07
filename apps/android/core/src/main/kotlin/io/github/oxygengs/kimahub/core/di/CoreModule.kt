package io.github.oxygengs.kimahub.core.di

import android.content.Context
import androidx.room.Room
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import dagger.multibindings.IntoSet
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.DeviceLinker
import io.github.oxygengs.kimahub.core.auth.KeystoreSecretBox
import io.github.oxygengs.kimahub.core.auth.PasswordSignIn
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import io.github.oxygengs.kimahub.core.session.SessionRepository
import java.io.File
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

    /** In the folder Android never backs up or transfers, sealed by a key in the Keystore. */
    @Provides
    @Singleton
    fun credentialStore(@ApplicationContext context: Context) =
        CredentialStore(File(context.noBackupFilesDir, "link.bin"), KeystoreSecretBox())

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
    fun likes(cache: LibraryCache, sessions: Provider<SessionRepository>) = Likes(cache, { sessions.get().current?.connection?.api })

    @Provides
    @IntoSet
    fun likesCleanup(likes: Likes): SessionCleanup = likes

    @Provides
    @Singleton
    fun listening(cache: LibraryCache, sessions: Provider<SessionRepository>) = Listening(cache, { sessions.get().current?.connection?.api })
}
