package io.github.oxygengs.kimahub.core.net

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import java.io.IOException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import okhttp3.Interceptor
import okhttp3.Response

/**
 * Whether the linked server can be reached right now, as far as the app can tell. "Without a
 * connection" means two things here, and either is enough:
 *
 * - the system reports no network that reaches the internet, or
 * - the last [FAILURES_BEFORE_OFFLINE] requests to the server all failed without an answer. A phone on
 *   some Wi-Fi, away from a server that lives at home, is without a connection for this app's purpose.
 *
 * What the server itself says always counts for more than what the system says: one answer from it ends
 * "offline", also on a network the system does not think much of (a home network without internet, with
 * the server on it). A change of network forgets what was seen before, because it was seen elsewhere.
 *
 * [linkedHost] names the server this device is linked to; requests to anything else say nothing.
 */
class Connectivity(private val linkedHost: () -> String? = { null }) : Interceptor {
    private val mutableOffline = MutableStateFlow(false)
    private val mutableUnmetered = MutableStateFlow(true)

    /** True while there is no point in asking the server for anything. */
    val offline: StateFlow<Boolean> = mutableOffline.asStateFlow()

    /** True while the network in use is not paid by use (Wi-Fi at home, not a phone's hotspot or mobile data). */
    val unmetered: StateFlow<Boolean> = mutableUnmetered.asStateFlow()

    private val lock = Any()

    /** Null until the system has been asked. */
    private var hasNetwork: Boolean? = null
    private var network: Any? = null
    private var answered = false
    private var failures = 0

    /**
     * What the system says about the network the device now uses: [network] names it (null for none),
     * [validated] says the system reached the internet over it.
     */
    fun networkChanged(network: Any?, validated: Boolean, unmetered: Boolean) {
        synchronized(lock) {
            val usable = network != null && validated
            if (network != this.network || usable != hasNetwork) {
                this.network = network
                hasNetwork = usable
                answered = false
                failures = 0
            }
            mutableUnmetered.value = network != null && unmetered
            publish()
        }
    }

    /** The server answered a request, with whatever status. */
    fun answered() {
        synchronized(lock) {
            answered = true
            failures = 0
            publish()
        }
    }

    /** A request to the server got no answer at all. */
    fun unreachable() {
        synchronized(lock) {
            if (failures < Int.MAX_VALUE) failures++
            publish()
        }
    }

    private fun publish() {
        mutableOffline.value = isOffline(hasNetwork, answered, failures)
    }

    /**
     * Starts listening to the system. To be called once, when the app starts. Reading the network's
     * standing is a question to another process, so this is not for the main thread.
     */
    fun watch(context: Context) {
        val manager = context.getSystemService(ConnectivityManager::class.java) ?: return
        // The system only reports changes; with no network at all it would say nothing.
        val current = runCatching { manager.activeNetwork }.getOrNull()
        take(current, current?.let { runCatching { manager.getNetworkCapabilities(it) }.getOrNull() })
        runCatching {
            manager.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = take(network, capabilities)

                override fun onLost(network: Network) = take(null, null)
            })
        }
    }

    private fun take(network: Network?, capabilities: NetworkCapabilities?) = networkChanged(
        network = network.takeIf { capabilities != null },
        validated = capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true,
        unmetered = capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) == true,
    )

    /** Sits in the HTTP client every request to the server goes through, and notes how each one ended. */
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (request.url.host != linkedHost()) return chain.proceed(request)
        val response = try {
            chain.proceed(request)
        } catch (error: IOException) {
            // A request the app gave up on itself says nothing, and neither does a certificate that is
            // not accepted: that server was reached.
            if (!chain.call().isCanceled() && !error.isAboutTrust()) unreachable()
            throw error
        }
        answered()
        return response
    }

    companion object {
        /** One failed request can be bad luck; two in a row, with no answer in between, is no connection. */
        const val FAILURES_BEFORE_OFFLINE = 2

        /**
         * The rule. [hasNetwork] is what the system says (null: not asked yet), [answered] whether the
         * server answered since the network last changed, [failures] how many requests in a row did not
         * get through.
         */
        fun isOffline(hasNetwork: Boolean?, answered: Boolean, failures: Int): Boolean =
            failures >= FAILURES_BEFORE_OFFLINE || (hasNetwork == false && !answered)
    }
}
