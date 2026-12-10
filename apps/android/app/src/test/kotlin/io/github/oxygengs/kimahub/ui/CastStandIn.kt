package io.github.oxygengs.kimahub.ui

import android.os.SystemClock
import io.github.oxygengs.kimahub.cast.CastController
import io.github.oxygengs.kimahub.cast.ConnectedPhonePlayer
import io.github.oxygengs.kimahub.core.data.Cast
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.ui.common.Notices
import kotlinx.coroutines.CoroutineScope

/** Casting as the app puts it together, against the stand-in server of a test and the device's own player. */
fun castFor(connection: ServerConnection, phone: PlayerConnection, notices: Notices, scope: CoroutineScope) = CastController(
    cast = Cast({ connection.api }, { connection.address.display }, SystemClock::elapsedRealtime),
    phone = ConnectedPhonePlayer(phone),
    notices = notices,
    scope = scope,
    clock = SystemClock::elapsedRealtime,
)
