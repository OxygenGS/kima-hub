package io.github.oxygengs.kimahub.cast

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import java.net.Inet4Address
import java.net.InetAddress

/**
 * This device's own address on the Wi-Fi it is on, for the server to know which network to look for
 * speakers on. Null on mobile data, through a VPN, or when the address is not one of a home network:
 * nothing else is told about where the device is.
 */
object WifiAddress {
    fun of(context: Context): String? = runCatching {
        val manager = context.getSystemService(ConnectivityManager::class.java) ?: return null
        val network = manager.activeNetwork ?: return null
        val capabilities = manager.getNetworkCapabilities(network) ?: return null
        if (!capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return null
        manager.getLinkProperties(network)?.linkAddresses.orEmpty().map { it.address }.firstNotNullOfOrNull(::homeAddress)
    }.getOrNull()

    /** [address] as text when it is an IPv4 address of a private network. */
    fun homeAddress(address: InetAddress): String? =
        (address as? Inet4Address)?.takeIf { it.isSiteLocalAddress }?.hostAddress
}
