package io.github.oxygengs.kimahub.ui.settings

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.PowerManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import io.github.oxygengs.kimahub.BuildConfig
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.session.Session
import io.github.oxygengs.kimahub.player.PlaybackPreferences
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.ui.common.LocalNetworkGate
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.TopBar

/**
 * Where this device and its player stand, in words, followed by what the player did lately. For the
 * person to copy and send when music does not play. It names the phone and the app, never the server,
 * the account or a track.
 */
fun diagnosis(context: Context, session: Session?, preferences: PlaybackPreferences, player: PlayerState, events: String): String {
    val account = session?.account?.value
    val audio = context.getSystemService(AudioManager::class.java)
    val network = context.getSystemService(ConnectivityManager::class.java)
    val capabilities = runCatching { network?.getNetworkCapabilities(network.activeNetwork) }.getOrNull()
    val metered = runCatching { network?.isActiveNetworkMetered }.getOrNull() ?: false
    val asked = preferences.qualityOn(metered) ?: Quality.fromWire(account?.serverQuality)
    val lines = buildList {
        add("Kima Hub playback diagnosis")
        add("App ${BuildConfig.VERSION_NAME} (${BuildConfig.BUILD_STAMP}, ${BuildConfig.BUILD_TYPE}), built for Android API ${context.applicationInfo.targetSdkVersion}")
        add("Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}), ${Build.MANUFACTURER} ${Build.MODEL}")
        add(
            if (session == null) {
                "Linked: no"
            } else {
                "Linked: yes, ${if (session.connection.address.isHttps) "https" else "http"}${if (session.connection.pin != null) " with an accepted certificate" else ""}; " +
                    "server ${account?.serverVersion?.ifBlank { "?" }}, API level ${account?.apiLevel}"
            },
        )
        add("Network: ${transports(capabilities)}, paid by use: $metered")
        add("Quality: Wi-Fi ${preferences.quality?.wire ?: "as the account (${account?.serverQuality})"}, mobile ${preferences.qualityMobile?.wire ?: "as Wi-Fi"}; asks for ${asked.wire} now")
        add("Follows the account's other devices: ${preferences.followDevices}; levelling: ${preferences.levelling}")
        add(
            "Allowed: notifications ${runCatching { NotificationManagerCompat.from(context).areNotificationsEnabled() }.getOrNull()}, " +
                "unrestricted battery ${runCatching { context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName) }.getOrNull()}, " +
                "local network ${if (Build.VERSION.SDK_INT < LocalNetworkGate.SINCE) "not asked on this Android" else context.has(LocalNetworkGate.PERMISSION).toString()}",
        )
        add(
            "Sound: media volume ${runCatching { audio.getStreamVolume(AudioManager.STREAM_MUSIC) }.getOrNull()} of ${runCatching { audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC) }.getOrNull()}, " +
                "other music sounding ${runCatching { audio.isMusicActive }.getOrNull()}, outputs ${outputs(audio)}",
        )
        add(
            "Screens: player reached ${player.connected}, queue of ${player.queue.size}, at item ${player.index + 1}, sounding ${player.isPlaying}, " +
                "loading ${player.isLoading}, failed ${player.failed}",
        )
        add("--- what the player did, oldest first, times in UTC ---")
        add(events.ifBlank { "(nothing yet)" })
    }
    return lines.joinToString("\n")
}

private fun Context.has(permission: String) = ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

private fun transports(capabilities: NetworkCapabilities?): String {
    capabilities ?: return "none"
    val names = listOf(
        NetworkCapabilities.TRANSPORT_WIFI to "Wi-Fi",
        NetworkCapabilities.TRANSPORT_CELLULAR to "mobile data",
        NetworkCapabilities.TRANSPORT_ETHERNET to "cable",
        NetworkCapabilities.TRANSPORT_VPN to "VPN",
        NetworkCapabilities.TRANSPORT_BLUETOOTH to "Bluetooth",
    ).filter { capabilities.hasTransport(it.first) }.map { it.second }
    return names.joinToString(" + ").ifEmpty { "other" }
}

private fun outputs(audio: AudioManager): String = runCatching {
    audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).map {
        when (it.type) {
            AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> "speaker"
            AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "earpiece"
            AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET -> "wired headphones"
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP -> "Bluetooth"
            AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "Bluetooth (calls)"
            AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_HEADSET -> "USB"
            AudioDeviceInfo.TYPE_HDMI -> "HDMI"
            else -> "type ${it.type}"
        }
    }.distinct().joinToString(", ")
}.getOrDefault("unknown")

private fun Context.copy(text: String) {
    runCatching { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Kima Hub", text)) }
}

private fun Context.share(text: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    runCatching { startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
}

/** The diagnosis, to read, copy or send. It is put together again each time the screen comes back. */
@Composable
fun DiagnosisScreen(onBack: () -> Unit, viewModel: SettingsViewModel = hiltViewModel()) {
    val context = LocalContext.current
    var text by remember { mutableStateOf(viewModel.diagnosis(context)) }
    LifecycleResumeEffect(Unit) {
        text = viewModel.diagnosis(context)
        onPauseOrDispose {}
    }
    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.settings_diagnosis), onBack = onBack)
        Text(
            stringResource(R.string.settings_diagnosis_hint),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 16.dp),
        )
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SecondaryButton(stringResource(R.string.action_copy), onClick = {
                context.copy(text)
                viewModel.copied()
            })
            SecondaryButton(stringResource(R.string.action_share), onClick = { context.share(text) })
            SecondaryButton(stringResource(R.string.action_refresh), onClick = { text = viewModel.diagnosis(context) })
        }
        SelectionContainer(Modifier.weight(1f)) {
            Text(
                text,
                style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            )
        }
    }
}
