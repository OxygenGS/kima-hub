package io.github.oxygengs.kimahub.core.net

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/**
 * The address of a Kima server as the app keeps it: scheme, host, port and, behind a reverse proxy,
 * a path prefix. Never a user name, a password, a query or a fragment.
 */
@JvmInline
value class ServerAddress private constructor(val url: HttpUrl) {
    val isHttps: Boolean get() = url.isHttps
    val host: String get() = url.host

    /** What a person reads: `https://music.example.org` or `http://192.168.1.20:3030`. */
    val display: String get() = url.toString().trimEnd('/')

    /** The address of an API route: `resolve("api/client/info")`. */
    fun resolve(path: String): HttpUrl = url.newBuilder().addPathSegments(path.trimStart('/')).build()

    /** True when [other] points at this server: same scheme, host and port. */
    fun owns(other: HttpUrl): Boolean = other.scheme == url.scheme && other.host == url.host && other.port == url.port

    override fun toString(): String = display

    companion object {
        fun of(url: HttpUrl): ServerAddress {
            val clean = url.newBuilder().username("").password("").query(null).fragment(null).build()
            val path = clean.encodedPath.trimEnd('/')
            return ServerAddress(clean.newBuilder().encodedPath("$path/").build())
        }

        /** Reads an address the app wrote itself. */
        fun stored(text: String): ServerAddress? = text.toHttpUrlOrNull()?.let(::of)
    }
}

/** What a typed or scanned address turned out to be. */
sealed interface TypedAddress {
    /** Addresses to try, in order. Two when no scheme was typed: `https` first, then `http`. */
    data class Candidates(val addresses: List<ServerAddress>) : TypedAddress

    data class Invalid(val reason: Reason) : TypedAddress

    enum class Reason { Empty, NotAnAddress, UnsupportedScheme, HasCredentials }
}

object AddressRules {
    /**
     * Reads what a person typed or a QR code carried.
     * - `https://…` and `http://…` are taken as written.
     * - Without a scheme, `https` is tried first and `http` second.
     * - An address with a user name or password in it is refused: it would end up in the app's storage.
     * - A trailing `/api` or page path that came along from a copied browser address is not dropped: the
     *   only thing removed is a query and a fragment.
     */
    fun read(input: String): TypedAddress {
        val text = input.trim()
        if (text.isEmpty()) return TypedAddress.Invalid(TypedAddress.Reason.Empty)
        if (text.any { it.isWhitespace() }) return TypedAddress.Invalid(TypedAddress.Reason.NotAnAddress)

        val scheme = Regex("^([a-zA-Z][a-zA-Z0-9+.-]*)://").find(text)?.groupValues?.get(1)?.lowercase()
        if (scheme != null && scheme != "http" && scheme != "https") {
            return TypedAddress.Invalid(TypedAddress.Reason.UnsupportedScheme)
        }
        val candidates = if (scheme != null) listOf(text) else listOf("https://$text", "http://$text")
        val urls = candidates.map { it.toHttpUrlOrNull() ?: return TypedAddress.Invalid(TypedAddress.Reason.NotAnAddress) }
        if (urls.any { it.username.isNotEmpty() || it.password.isNotEmpty() }) {
            return TypedAddress.Invalid(TypedAddress.Reason.HasCredentials)
        }
        // "localhost:3030" parses as scheme "localhost" in some readers; here it has no "://", so it is a host.
        return TypedAddress.Candidates(urls.map(ServerAddress::of))
    }

    /** How much care an address asks for before a key and music travel to it. */
    fun exposure(address: ServerAddress): Exposure = when {
        address.isHttps -> Exposure.Encrypted
        isHomeNetwork(address.host) -> Exposure.PlainOnHomeNetwork
        else -> Exposure.PlainOnInternet
    }

    /**
     * True for a host that can only be on the same network as the phone: private, loopback, link-local
     * and carrier-grade NAT ranges (the last covers Tailscale), their IPv6 counterparts, and names that
     * are never public. Judged from the text alone: no lookup, because a lookup can be made to lie.
     */
    fun isHomeNetwork(host: String): Boolean {
        val name = host.lowercase().trimEnd('.')
        ipv4(name)?.let { (a, b) ->
            return a == 10 || a == 127 || (a == 172 && b in 16..31) || (a == 192 && b == 168) ||
                (a == 169 && b == 254) || (a == 100 && b in 64..127)
        }
        if (name.contains(':')) {
            val first = name.trim('[', ']').substringBefore(':').ifEmpty { "0" }.toIntOrNull(16) ?: return false
            val unique = first and 0xfe00 == 0xfc00
            val linkLocal = first and 0xffc0 == 0xfe80
            return unique || linkLocal || name.trim('[', ']') == "::1"
        }
        if (name == "localhost") return true
        if (!name.contains('.')) return true
        return HOME_SUFFIXES.any { name.endsWith(it) }
    }

    private val HOME_SUFFIXES = listOf(".local", ".lan", ".home.arpa", ".internal", ".localhost")

    private fun ipv4(host: String): Pair<Int, Int>? {
        val parts = host.split('.')
        if (parts.size != 4) return null
        val numbers = parts.map { it.toIntOrNull()?.takeIf { n -> n in 0..255 } ?: return null }
        return numbers[0] to numbers[1]
    }
}

enum class Exposure {
    /** `https`: nothing to say. */
    Encrypted,

    /** `http` inside the home network: accepted, with a short notice. */
    PlainOnHomeNetwork,

    /** `http` to an address anyone can reach: only after the person confirms. */
    PlainOnInternet,
}
