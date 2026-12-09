package io.github.oxygengs.kimahub.di

import android.content.Context
import android.os.Build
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
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.ui.connect.ConnectMemory
import io.github.oxygengs.kimahub.ui.connect.DeviceNameSource
import io.github.oxygengs.kimahub.ui.connect.PreferencesConnectMemory
import io.github.oxygengs.kimahub.work.NotificationCheck
import javax.inject.Provider
import javax.inject.Singleton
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
