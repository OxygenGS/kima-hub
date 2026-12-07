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
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.player.FlowMode
import io.github.oxygengs.kimahub.player.PlaybackLog
import io.github.oxygengs.kimahub.player.PlaybackSettings
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.PlayerSignals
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
    fun sleepTimer() = SleepTimer()

    @Provides
    @Singleton
    fun flowMode(store: QueueStore, @AppScope scope: CoroutineScope) = FlowMode(store, scope)

    @Provides
    @Singleton
    fun playbackLog(sessions: dagger.Lazy<SessionRepository>) = PlaybackLog(serverHost = { sessions.get().current?.connection?.address?.host })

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
