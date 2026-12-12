package io.github.oxygengs.kimahub.ui

import android.app.Application
import android.content.ComponentName
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.cast.CastController
import io.github.oxygengs.kimahub.cast.ConnectedPhonePlayer
import io.github.oxygengs.kimahub.core.data.Cast
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.player.PlaybackService
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.Playing
import io.github.oxygengs.kimahub.ui.common.Notices
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import org.robolectric.Shadows.shadowOf

/** Casting as the app puts it together, against the stand-in server of a test and the device's own player. */
fun castFor(connection: ServerConnection, phone: PlayerConnection, notices: Notices, scope: CoroutineScope): CastController {
    withoutPlaybackService()
    return CastController(
        cast = Cast({ connection.api }, { connection.address.display }, SystemClock::elapsedRealtime),
        phone = ConnectedPhonePlayer(phone, MutableStateFlow(Playing()), scope),
        notices = notices,
        scope = scope,
        clock = SystemClock::elapsedRealtime,
    )
}

/**
 * These tests have no playback service. Casting reaches for the player, and Robolectric would answer
 * that with a service that has no name, which the media controller trips over: the service is
 * declared out of reach instead, as when it cannot be started on a device.
 */
fun withoutPlaybackService() {
    val application = ApplicationProvider.getApplicationContext<Application>()
    shadowOf(application).declareComponentUnbindable(ComponentName(application, PlaybackService::class.java))
}
