package io.github.oxygengs.kimahub.player.di

import android.content.Context
import androidx.datastore.preferences.preferencesDataStore
import dagger.Module
import dagger.hilt.EntryPoint
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import dagger.multibindings.IntoSet
import io.github.oxygengs.kimahub.core.di.AppScope
import io.github.oxygengs.kimahub.core.data.Audiobooks
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Podcasts
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineCovers
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.player.BrowseLabels
import io.github.oxygengs.kimahub.player.BrowseTree
import io.github.oxygengs.kimahub.player.CallerTrust
import io.github.oxygengs.kimahub.player.Callers
import io.github.oxygengs.kimahub.player.CarCovers
import io.github.oxygengs.kimahub.player.FlowMode
import io.github.oxygengs.kimahub.player.NowPlaying
import io.github.oxygengs.kimahub.player.PlaybackLog
import io.github.oxygengs.kimahub.player.PlaybackSettings
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.PlayerSignals
import io.github.oxygengs.kimahub.player.SpeakerLink
import io.github.oxygengs.kimahub.player.QueueStore
import io.github.oxygengs.kimahub.player.SleepTimer
import java.io.File
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope

private val Context.playbackPreferences by preferencesDataStore(name = "playback")

@Module
@InstallIn(SingletonComponent::class)
object PlayerModule {
    @Provides
    @Singleton
    fun queueStore(@ApplicationContext context: Context) = QueueStore(File(context.filesDir, "player"))

    @Provides
    @Singleton
    fun settings(@ApplicationContext context: Context, @AppScope scope: CoroutineScope) = PlaybackSettings(context.playbackPreferences, scope)

    @Provides
    @Singleton
    fun signals(store: QueueStore) = PlayerSignals(store)

    @Provides
    @IntoSet
    fun playerCleanup(signals: PlayerSignals): SessionCleanup = signals

    @Provides
    @Singleton
    fun nowPlaying(store: QueueStore) = NowPlaying(store)

    @Provides
    @Singleton
    fun speakerLink() = SpeakerLink()

    /** After the queue itself was forgotten, so that nothing of it is read back. */
    @Provides
    @IntoSet
    fun nowPlayingCleanup(nowPlaying: NowPlaying): SessionCleanup = nowPlaying

    @Provides
    @Singleton
    fun sleepTimer() = SleepTimer()

    @Provides
    @Singleton
    fun flowMode(store: QueueStore, @AppScope scope: CoroutineScope) = FlowMode(store, scope)

    @Provides
    @Singleton
    fun playbackLog(sessions: dagger.Lazy<SessionRepository>) = PlaybackLog(serverHost = { sessions.get().current?.connection?.address?.host })

    /** Pictures for a car, in the cache folder: they can be fetched again. */
    @Provides
    @Singleton
    fun carCovers(@ApplicationContext context: Context, sessions: dagger.Lazy<SessionRepository>, offlineCovers: OfflineCovers) = CarCovers(
        authority = CarCovers.authority(context),
        folder = File(context.cacheDir, "car-covers"),
        secretFile = File(File(context.filesDir, "player"), "cover-names"),
        connection = { sessions.get().current?.connection },
        local = offlineCovers::file,
    )

    @Provides
    @IntoSet
    fun carCoversCleanup(covers: CarCovers): SessionCleanup = covers

    @Provides
    @Singleton
    fun callers(@ApplicationContext context: Context): Callers = CallerTrust(context)

    @Provides
    @Singleton
    fun browseTree(
        sessions: dagger.Lazy<SessionRepository>,
        connectivity: Connectivity,
        library: Library,
        listening: Listening,
        likes: Likes,
        podcasts: Podcasts,
        audiobooks: Audiobooks,
        offline: Offline,
        labels: BrowseLabels,
        covers: CarCovers,
        store: QueueStore,
    ) = BrowseTree(
        account = { sessions.get().current?.account?.value },
        offline = { connectivity.offline.value },
        library = library,
        listening = listening,
        likes = likes,
        podcasts = podcasts,
        audiobooks = audiobooks,
        saved = offline,
        labels = labels,
        covers = covers::uriFor,
        continuing = { store.read().let { it.tracks.getOrNull(it.index) } },
    )

    @Provides
    @IntoSet
    fun browseTreeCleanup(tree: BrowseTree): SessionCleanup = SessionCleanup { tree.forget() }

    @Provides
    @Singleton
    fun connection(@ApplicationContext context: Context, log: PlaybackLog) = PlayerConnection(context, log)
}

/** For the tests on a device, which reach the app's own objects through here: what the player noted. */
@EntryPoint
@InstallIn(SingletonComponent::class)
interface PlayerEntryPoint {
    fun playbackLog(): PlaybackLog
}
