package io.github.oxygengs.kimahub.di

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import coil3.ImageLoader
import coil3.disk.DiskCache
import coil3.memory.MemoryCache
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import dagger.multibindings.IntoSet
import io.github.oxygengs.kimahub.AppLanguage
import io.github.oxygengs.kimahub.BuildConfig
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.cast.CastController
import io.github.oxygengs.kimahub.cast.ConnectedPhonePlayer
import io.github.oxygengs.kimahub.cast.PhonePlayer
import io.github.oxygengs.kimahub.cast.SpeakerSession
import io.github.oxygengs.kimahub.cast.WifiAddress
import io.github.oxygengs.kimahub.core.contract.PlayRequest
import io.github.oxygengs.kimahub.core.data.Cast
import io.github.oxygengs.kimahub.core.di.AppScope
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.player.BrowseLabel
import io.github.oxygengs.kimahub.player.BrowseLabels
import io.github.oxygengs.kimahub.player.NowPlaying
import io.github.oxygengs.kimahub.player.SpeakerLink
import io.github.oxygengs.kimahub.player.PlaybackSettings
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.connect.ConnectMemory
import io.github.oxygengs.kimahub.ui.connect.DeviceNameSource
import io.github.oxygengs.kimahub.ui.connect.PreferencesConnectMemory
import io.github.oxygengs.kimahub.work.NotificationCheck
import javax.inject.Provider
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import okhttp3.Call
import okhttp3.OkHttpClient
import okio.Path.Companion.toOkioPath

@Module
@InstallIn(SingletonComponent::class)
object AppModule {
    @Provides
    @Singleton
    fun identity() = ClientIdentity(BuildConfig.VERSION_NAME)

    /**
     * Pictures are fetched through the linked server's own connection, so they carry the device's key
     * (to that server only) and follow the same certificate decision as everything else.
     */
    @Provides
    @Singleton
    fun imageLoader(@ApplicationContext context: Context, sessions: Provider<SessionRepository>, base: OkHttpClient): ImageLoader =
        ImageLoader.Builder(context)
            .components {
                add(OkHttpNetworkFetcherFactory(callFactory = { Call.Factory { request -> (sessions.get().current?.connection?.http ?: base).newCall(request) } }))
            }
            .memoryCache { MemoryCache.Builder().maxSizePercent(context, 0.2).build() }
            .diskCache { DiskCache.Builder().directory(context.cacheDir.resolve("covers").toOkioPath()).maxSizeBytes(256L * 1024 * 1024).build() }
            .crossfade(true)
            .build()

    /** Covers belong to the account that was signed in: they go when the link goes. */
    @Provides
    @IntoSet
    fun imageCleanup(loader: ImageLoader): SessionCleanup = SessionCleanup {
        loader.memoryCache?.clear()
        loader.diskCache?.clear()
    }

    /** The account's language is followed anew by whoever links this device next. */
    @Provides
    @IntoSet
    fun languageCleanup(@ApplicationContext context: Context): SessionCleanup = SessionCleanup { AppLanguage.forgetAccount(context) }

    /** The check for notifications in the background is for the account that was signed in: it stops when the link goes. */
    @Provides
    @IntoSet
    fun notificationCheckCleanup(check: NotificationCheck): SessionCleanup = check

    /**
     * The words of the library as a car shows it, in the language of the app. Asked for each time: the
     * language can change while the playback service runs.
     */
    @Provides
    @Singleton
    fun browseLabels(@ApplicationContext context: Context) = BrowseLabels { label ->
        AppLanguage.wrap(context).getString(
            when (label) {
                BrowseLabel.Home -> R.string.nav_home
                BrowseLabel.Library -> R.string.nav_library
                BrowseLabel.Playlists -> R.string.library_playlists
                BrowseLabel.Albums -> R.string.library_albums
                BrowseLabel.Artists -> R.string.library_artists
                BrowseLabel.Downloads -> R.string.offline_downloads
                BrowseLabel.Podcasts -> R.string.podcasts_title
                BrowseLabel.Audiobooks -> R.string.audiobooks_title
                BrowseLabel.Liked -> R.string.liked_title
                BrowseLabel.Continue -> R.string.action_continue
                BrowseLabel.RecentlyPlayed -> R.string.home_recently_played
                BrowseLabel.Mixes -> R.string.home_made_for_you
                BrowseLabel.ContinueListening -> R.string.audiobooks_continue
                BrowseLabel.Tracks -> R.string.library_tracks
                BrowseLabel.NotLinked -> R.string.car_not_linked
            },
        )
    }

    @Provides
    @Singleton
    fun phonePlayer(connection: PlayerConnection, nowPlaying: NowPlaying, @AppScope scope: CoroutineScope): PhonePlayer = ConnectedPhonePlayer(connection, nowPlaying.state, scope)

    /**
     * What a speaker played is told to the server the way a play on this device is: at once, and kept
     * for later when the server cannot be reached just then.
     */
    @Provides
    @Singleton
    fun castController(
        @ApplicationContext context: Context,
        cast: Cast,
        phone: PhonePlayer,
        notices: Notices,
        sessions: Provider<SessionRepository>,
        outbox: Outbox,
        settings: PlaybackSettings,
        @AppScope scope: CoroutineScope,
    ) = CastController(
        cast = cast, phone = phone, notices = notices, scope = scope, clock = SystemClock::elapsedRealtime,
        near = { WifiAddress.of(context) },
        volumeStep = { settings.preferences.value.castVolumeStep },
        followsQueue = { sessions.get().current?.account?.value?.castFollowsQueue == true },
        reportPlay = { listened, endedAt ->
            val api = sessions.get().current?.connection?.api
            if (api != null) {
                val answer = attempt { api.reportPlay(PlayRequest(listened.trackId, listened.seconds)) }
                if (answer is Outcome.Failed && answer.failure is Failure.Unreachable) outbox.playLater(listened.trackId, listened.seconds, endedAt)
            }
        },
    )

    @Provides
    @Singleton
    fun speakerSession(controller: CastController, link: SpeakerLink, @AppScope scope: CoroutineScope) = SpeakerSession(controller, link, scope)

    /** Nothing of the account's cast is followed once the link is gone. */
    @Provides
    @IntoSet
    fun castControllerCleanup(controller: CastController): SessionCleanup = controller

    @Provides
    @Singleton
    fun connectMemory(@ApplicationContext context: Context): ConnectMemory = PreferencesConnectMemory(context)

    /** The name the owner gave this device, as the web app will list it; the model's name when there is none. */
    @Provides
    fun deviceName(@ApplicationContext context: Context) = DeviceNameSource {
        val given = runCatching { Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME) }.getOrNull()
        val model = listOf(Build.MANUFACTURER, Build.MODEL).filter { !it.isNullOrBlank() }.joinToString(" ")
        (given?.takeIf { it.isNotBlank() } ?: model.ifBlank { "Android" }).trim()
    }
}
