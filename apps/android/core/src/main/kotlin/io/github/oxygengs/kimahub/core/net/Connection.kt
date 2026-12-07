package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.Quality
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager
import okhttp3.HttpUrl
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Response
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/** How the app names itself to the server. */
data class ClientIdentity(val appVersion: String) {
    val userAgent: String get() = "KimaHub-Android/$appVersion"
    val kimaClient: String get() = "android; $appVersion; ${AppContract.API_LEVEL}"
}

/**
 * Everything that talks to one server: the API, and the HTTP client that streaming and images share
 * with it. The key travels in the `X-API-Key` header and only to this server's own address.
 */
class ServerConnection internal constructor(
    val address: ServerAddress,
    /** The accepted certificate, when the server's is not one the system trusts. */
    val pin: String?,
    val http: OkHttpClient,
    val api: KimaApi,
) {
    fun streamUrl(trackId: String, quality: Quality): HttpUrl =
        address.resolve("api/library/tracks").newBuilder()
            .addPathSegment(trackId).addPathSegment("stream")
            .addQueryParameter("quality", quality.wire)
            .build()

    /** [reference] is a `coverArt` value from the API; [pixels] is rounded up to a few fixed sizes so caches hit. */
    fun coverUrl(reference: String, pixels: Int): HttpUrl =
        address.resolve("api/library/cover-art").newBuilder()
            .addQueryParameter("url", reference)
            .addQueryParameter("size", coverSize(pixels).toString())
            .build()

    companion object {
        private val COVER_SIZES = intArrayOf(160, 320, 640, 1200)
        fun coverSize(pixels: Int): Int = COVER_SIZES.firstOrNull { it >= pixels } ?: COVER_SIZES.last()
    }
}

class ConnectionFactory(
    private val base: OkHttpClient,
    private val identity: ClientIdentity,
    private val platformTrust: () -> X509TrustManager = ::platformTrustManager,
) {
    /**
     * [key] supplies the device's key for signed-in connections. [onRejected] is told when the server
     * answers `401` to a request that carried that key: the key has been revoked.
     */
    fun open(
        address: ServerAddress,
        pin: String? = null,
        key: (() -> String?)? = null,
        onRejected: ((key: String) -> Unit)? = null,
    ): ServerConnection {
        val builder = base.newBuilder()
            .addInterceptor(IdentityInterceptor(identity))
            .addNetworkInterceptor(KeyInterceptor(address, key, onRejected))
        if (pin != null) {
            // Only a server with an accepted certificate gets its own trust decisions; every other
            // connection keeps the platform's, untouched.
            val trust = PinnedTrustManager(platformTrust(), pin)
            val context = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
            builder.sslSocketFactory(context.socketFactory, trust)
            builder.hostnameVerifier(trust.hostnameVerifier(base.hostnameVerifier))
        }
        val http = builder.build()
        val api = Retrofit.Builder()
            .baseUrl(address.url)
            .client(http)
            .addConverterFactory(KimaJson.asConverterFactory("application/json; charset=UTF-8".toMediaType()))
            .build()
            .create(KimaApi::class.java)
        return ServerConnection(address, pin, http, api)
    }

    companion object {
        /** The client every connection is derived from: one pool of connections and threads for the whole app. */
        fun baseClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()
    }
}

private class IdentityInterceptor(private val identity: ClientIdentity) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val patience = original.header(KimaApi.READ_TIMEOUT_HEADER)?.toIntOrNull()
        val request = original.newBuilder()
            .removeHeader(KimaApi.READ_TIMEOUT_HEADER)
            .header("User-Agent", identity.userAgent)
            .header("X-Kima-Client", identity.kimaClient)
            .build()
        return if (patience != null) chain.withReadTimeout(patience, TimeUnit.SECONDS).proceed(request) else chain.proceed(request)
    }
}

/**
 * Adds the key at the last moment, per network request, so that a redirect to any other address never
 * carries it. Runs as a network interceptor for exactly that reason.
 */
private class KeyInterceptor(
    private val address: ServerAddress,
    private val key: (() -> String?)?,
    private val onRejected: ((String) -> Unit)?,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val current = if (address.owns(request.url)) key?.invoke() else null
        val outgoing = request.newBuilder().removeHeader(HEADER).apply { if (current != null) header(HEADER, current) }.build()
        val response = chain.proceed(outgoing)
        if (current != null && response.code == 401) onRejected?.invoke(current)
        return response
    }

    private companion object {
        const val HEADER = "X-API-Key"
    }
}
