package io.github.oxygengs.kimahub.core.net

import android.annotation.SuppressLint
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.X509Certificate
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509ExtendedTrustManager
import javax.net.ssl.X509TrustManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What the app shows about a certificate before it asks whether to accept it. */
data class ServerCertificate(
    /** SHA-256 of the certificate, lowercase hex. This is the pin. */
    val sha256: String,
    /** The host names and addresses the certificate says it is for. */
    val names: List<String>,
    val subject: String,
    val validUntilMillis: Long,
) {
    /** `AB:CD:…`, as certificate viewers show it. */
    val fingerprint: String get() = sha256.uppercase().chunked(2).joinToString(":")

    companion object {
        fun of(certificate: X509Certificate) = ServerCertificate(
            sha256 = sha256(certificate),
            names = runCatching { certificate.subjectAlternativeNames?.mapNotNull { it.getOrNull(1) as? String } }.getOrNull().orEmpty(),
            subject = certificate.subjectX500Principal.name,
            validUntilMillis = certificate.notAfter.time,
        )

        fun sha256(certificate: X509Certificate): String =
            MessageDigest.getInstance("SHA-256").digest(certificate.encoded).joinToString("") { "%02x".format(it) }
    }
}

/** The trust decisions of the system: its certificate authorities and, on Android, the ones the user installed. */
fun platformTrustManager(): X509TrustManager {
    val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    factory.init(null as KeyStore?)
    return factory.trustManagers.filterIsInstance<X509TrustManager>().first()
}

/**
 * Trusts what the platform trusts, plus exactly one certificate the person accepted for this server.
 * There is no way to make it accept everything: without a pin it is the platform's own judgement.
 */
@SuppressLint("CustomX509TrustManager") // Narrows nothing and widens by one confirmed certificate only.
class PinnedTrustManager(private val platform: X509TrustManager, private val pin: String?) : X509ExtendedTrustManager() {
    private val extended = platform as? X509ExtendedTrustManager

    fun isPinned(chain: Array<out X509Certificate>?): Boolean =
        pin != null && !chain.isNullOrEmpty() && ServerCertificate.sha256(chain[0]) == pin

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
        if (!isPinned(chain)) platform.checkServerTrusted(chain, authType)
    }

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?, socket: Socket?) {
        if (isPinned(chain)) return
        if (extended != null) extended.checkServerTrusted(chain, authType, socket) else platform.checkServerTrusted(chain, authType)
    }

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?, engine: SSLEngine?) {
        if (isPinned(chain)) return
        if (extended != null) extended.checkServerTrusted(chain, authType, engine) else platform.checkServerTrusted(chain, authType)
    }

    /** Android looks this method up by name to verify a chain for a host. */
    @Suppress("unused")
    fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String, host: String): List<X509Certificate> {
        if (isPinned(chain)) return chain.toList()
        val hostAware = runCatching {
            platform.javaClass.getMethod("checkServerTrusted", Array<X509Certificate>::class.java, String::class.java, String::class.java)
        }.getOrNull()
        if (hostAware != null) {
            try {
                @Suppress("UNCHECKED_CAST")
                return hostAware.invoke(platform, chain, authType, host) as List<X509Certificate>
            } catch (error: java.lang.reflect.InvocationTargetException) {
                throw error.targetException
            }
        }
        platform.checkServerTrusted(chain, authType)
        return chain.toList()
    }

    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = platform.checkClientTrusted(chain, authType)

    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?, socket: Socket?) {
        if (extended != null) extended.checkClientTrusted(chain, authType, socket) else platform.checkClientTrusted(chain, authType)
    }

    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?, engine: SSLEngine?) {
        if (extended != null) extended.checkClientTrusted(chain, authType, engine) else platform.checkClientTrusted(chain, authType)
    }

    override fun getAcceptedIssuers(): Array<X509Certificate> = platform.acceptedIssuers

    /** A pinned certificate is accepted for the server it was pinned for, whatever name it carries. */
    fun hostnameVerifier(fallback: HostnameVerifier) = HostnameVerifier { host, session ->
        val leaf = runCatching { session.peerCertificates.firstOrNull() as? X509Certificate }.getOrNull()
        (leaf != null && isPinned(arrayOf(leaf))) || fallback.verify(host, session)
    }
}

/** Reads the certificate a server presents, without trusting it and without sending it anything. */
fun interface CertificateReader {
    suspend fun read(address: ServerAddress): ServerCertificate?
}

class HandshakeCertificateReader(
    private val timeoutMillis: Int = 10_000,
    /** Every address a name leads to. The server need not answer on each of them. */
    private val addressesOf: (String) -> List<InetAddress> = { InetAddress.getAllByName(it).toList() },
) : CertificateReader {
    override suspend fun read(address: ServerAddress): ServerCertificate? = withContext(Dispatchers.IO) {
        if (!address.isHttps) return@withContext null
        val host = address.url.host
        val port = address.url.port
        val candidates = runCatching { addressesOf(host) }.getOrDefault(emptyList())
        if (candidates.isEmpty()) return@withContext null
        // The time is shared, so that a name with a silent address does not keep the person waiting twice as long.
        val each = maxOf(timeoutMillis / candidates.size, minOf(MIN_ATTEMPT_MILLIS, timeoutMillis))
        candidates.firstNotNullOfOrNull { candidate -> runCatching { present(candidate, host, port, each) }.getOrNull() }
    }

    private fun present(candidate: InetAddress, host: String, port: Int, millis: Int): ServerCertificate? {
        val context = SSLContext.getInstance("TLS")
        context.init(null, arrayOf(LookOnly), null)
        return Socket().use { plain ->
            plain.connect(InetSocketAddress(candidate, port), millis)
            plain.soTimeout = millis
            (context.socketFactory.createSocket(plain, host, port, true) as SSLSocket).use { tls ->
                tls.startHandshake()
                (tls.session.peerCertificates.firstOrNull() as? X509Certificate)?.let(ServerCertificate::of)
            }
        }
    }

    /**
     * Accepts any certificate, and is used for one thing only: completing a handshake to look at the
     * certificate so it can be shown to the person. The connection is closed right after; no request,
     * key or other data ever travels over it.
     */
    @SuppressLint("CustomX509TrustManager", "TrustAllX509TrustManager")
    private object LookOnly : X509TrustManager {
        override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = Unit
        override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) = Unit
        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
    }

    private companion object {
        const val MIN_ATTEMPT_MILLIS = 2_000
    }
}
