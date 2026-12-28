package io.github.oxygengs.kimahub.player

import android.content.Context
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager

/**
 * Keeps the device's processor and its Wi-Fi awake while a speaker plays for the account.
 *
 * The player here is silent meanwhile, so it holds nothing awake itself, and a locked device goes to
 * sleep: a press on a volume key then reaches a session that cannot pass it on to the server, and what
 * the lock screen shows of the speaker stands still. While the speaker is paused nothing is held, as
 * the volume keys are the device's own then.
 *
 * Each hold ends by itself after [HOLD_MILLIS], and is renewed with every word from the speaker, so a
 * speaker that is no longer heard from cannot keep the device awake.
 */
internal class AwakeForSpeaker(context: Context) {
    private val processor = context.getSystemService(PowerManager::class.java)
        ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$TAG:processor")
        ?.apply { setReferenceCounted(false) }

    @Suppress("DEPRECATION") // The mode that replaces it only exists from Android 10 on, and means the same there.
    private val wifi = context.applicationContext.getSystemService(WifiManager::class.java)
        ?.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "$TAG:wifi")
        ?.apply { setReferenceCounted(false) }

    private var wifiHeld = false

    /** To be told every time the speaker is heard from; null when none plays for the account. */
    fun show(speaker: OnSpeaker?) {
        if (speaker?.sounding == true) hold() else release()
    }

    @Synchronized
    fun release() {
        timer.removeCallbacks(letGo)
        runCatching { processor?.takeIf { it.isHeld }?.release() }
        if (wifiHeld) runCatching { wifi?.release() }
        wifiHeld = false
    }

    @Synchronized
    private fun hold() {
        runCatching { processor?.acquire(HOLD_MILLIS) }
        if (!wifiHeld) wifiHeld = runCatching { wifi?.acquire() }.isSuccess && wifi != null
        // A Wi-Fi lock has no time limit of its own. Without this it was held for as long as the service
        // lived once the speaker fell silent without saying so, at the cost of the battery.
        timer.removeCallbacks(letGo)
        timer.postDelayed(letGo, HOLD_MILLIS)
    }

    private val timer = Handler(Looper.getMainLooper())
    private val letGo = Runnable { release() }

    companion object {
        const val HOLD_MILLIS = 10 * 60_000L
        private const val TAG = "KimaHub"
    }
}
