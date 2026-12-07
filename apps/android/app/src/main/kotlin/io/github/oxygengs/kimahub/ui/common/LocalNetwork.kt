package io.github.oxygengs.kimahub.ui.common

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.core.content.ContextCompat
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.oxygengs.kimahub.core.net.AddressRules
import java.net.Inet6Address
import java.net.InetAddress
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * From Android 17 on, an app built for it reaches nothing on the home network (a server on the same
 * Wi-Fi, by its 192.168 address or its `.local` name) until the person allows that: connections simply
 * run into their time limit. A server on the internet, over mobile data or through a VPN needs nothing.
 *
 * The question is the system's own, and it is asked only when the address of the server is one on the
 * home network, at the moment the app is about to go there.
 */
@Singleton
class LocalNetworkGate(
    /** The Android version of the device. */
    private val sdk: Int,
    /** Whether the person has allowed the home network. */
    private val granted: () -> Boolean,
    /** Where a host is; see [isAtHome]. */
    private val atHome: suspend (String) -> Boolean = ::isAtHome,
) {
    @Inject
    constructor(@ApplicationContext context: Context) :
        this(Build.VERSION.SDK_INT, { ContextCompat.checkSelfPermission(context, PERMISSION) == PackageManager.PERMISSION_GRANTED })

    /** Shows the system's question and answers whether it was allowed. Set by the screen while there is one. */
    @Volatile
    var ask: (suspend () -> Boolean)? = null

    /** True once the question was put by itself in this run of the app: it is not repeated at every return. */
    private var askedUnprompted = false

    /** Whether this Android has the rule at all. */
    val applies: Boolean get() = sdk >= SINCE

    val allowed: Boolean get() = !applies || granted()

    /** True when [host] is on the home network and Android does not let the app go there. */
    suspend fun keptFrom(host: String): Boolean = !allowed && atHome(host)

    /**
     * Before going to [host]: asks for the home network when that is where it is and it is not allowed yet.
     * [byRequest] is true when the person just asked for this address themselves; false for a look the
     * app takes on its own, which asks once per run.
     */
    suspend fun open(host: String, byRequest: Boolean) {
        if (!keptFrom(host)) return
        if (!byRequest) {
            if (askedUnprompted) return
            askedUnprompted = true
        }
        // A question nobody answers (the screen went away) does not hold up the attempt for ever.
        withTimeoutOrNull(ANSWER_WITHIN_MILLIS) { ask?.invoke() }
    }

    companion object {
        const val PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK"

        /** Android 17. */
        const val SINCE = 37
        private const val ANSWER_WITHIN_MILLIS = 120_000L

        /**
         * Whether [host] is on the home network: by how it is written, or by where its name leads. The
         * phone itself does not count. A lookup can be made to lie; the worst that does here is a question
         * too many.
         */
        suspend fun isAtHome(host: String): Boolean = withContext(Dispatchers.IO) {
            val addresses = runCatching { InetAddress.getAllByName(host).toList() }.getOrDefault(emptyList())
            if (addresses.isNotEmpty()) addresses.any(::atHome) else AddressRules.isHomeNetwork(host) && host.lowercase() !in ITSELF
        }

        private val ITSELF = setOf("localhost", "127.0.0.1", "::1", "[::1]")

        private fun atHome(address: InetAddress): Boolean {
            if (address.isLoopbackAddress || address.isAnyLocalAddress) return false
            if (address.isSiteLocalAddress || address.isLinkLocalAddress) return true
            // fc00::/7, the private range of IPv6, which Java does not name.
            return address is Inet6Address && (address.address[0].toInt() and 0xfe) == 0xfc
        }
    }
}

/**
 * Lets [gate] put the system's question about the home network while this is on screen. It belongs
 * above every screen that goes to the server.
 */
@Composable
fun LocalNetworkQuestion(gate: LocalNetworkGate) {
    if (!gate.applies) return
    val waiting = remember { arrayOfNulls<CompletableDeferred<Boolean>>(1) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        waiting[0]?.complete(granted)
        waiting[0] = null
    }
    DisposableEffect(gate, launcher) {
        gate.ask = {
            withContext(Dispatchers.Main.immediate) {
                waiting[0]?.complete(false)
                val answer = CompletableDeferred<Boolean>()
                waiting[0] = answer
                runCatching { launcher.launch(LocalNetworkGate.PERMISSION) }.onFailure { answer.complete(false) }
                answer.await()
            }
        }
        onDispose {
            gate.ask = null
            waiting[0]?.complete(false)
            waiting[0] = null
        }
    }
}
