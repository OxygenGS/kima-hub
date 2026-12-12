package io.github.oxygengs.kimahub

import android.app.Application
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import io.github.oxygengs.kimahub.cast.SpeakerSession
import dagger.hilt.android.HiltAndroidApp
import io.github.oxygengs.kimahub.core.di.AppScope
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.surfaces.HomeSurfaces
import io.github.oxygengs.kimahub.work.OfflineKeeper
import javax.inject.Inject
import javax.inject.Provider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

@HiltAndroidApp
class KimaHubApp : Application(), SingletonImageLoader.Factory {
    @Inject lateinit var sessions: SessionRepository
    @Inject lateinit var imageLoader: Provider<ImageLoader>
    @Inject lateinit var offlineKeeper: OfflineKeeper
    @Inject lateinit var surfaces: HomeSurfaces
    @Inject lateinit var speakerSession: SpeakerSession

    @Inject
    @AppScope
    lateinit var scope: CoroutineScope

    override fun onCreate() {
        super.onCreate()
        // Whether this device is linked is read once, here, for the screens and the playback service alike.
        scope.launch { sessions.start() }
        // Downloads, and what was done without a connection, are looked after from here on.
        offlineKeeper.start(this)
        // The widget on the home screen follows the player from here on.
        surfaces.start()
        // While a speaker plays, the volume keys of this device are the speaker's.
        speakerSession.start()
    }

    override fun newImageLoader(context: PlatformContext): ImageLoader = imageLoader.get()
}
