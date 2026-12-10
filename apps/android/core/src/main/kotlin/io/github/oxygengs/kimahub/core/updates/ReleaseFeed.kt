package io.github.oxygengs.kimahub.core.updates

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request

/** What asking GitHub came to. */
sealed interface ReleaseAnswer {
    /** The list was read. [update] is the release to tell about, null when the app is the newest there is. */
    data class Read(val update: AvailableUpdate?) : ReleaseAnswer

    /** No answer, or one that is not a list of releases. Nothing is known that was not known before. */
    data object Failed : ReleaseAnswer
}

/**
 * Asks GitHub for this repository's public list of releases. It is the one place where the app talks to
 * anything but the person's own server and the publishers of covers, so it has a client of its own, made
 * here from nothing: none of the server connection's parts are in it. No device key, no `X-Kima-Client`,
 * no cookies, no token; the request says only which app and version asks ([userAgent]), as every
 * request to GitHub must. It follows no redirect, waits a bounded time and reads a bounded answer.
 */
class ReleaseFeed(private val userAgent: String, private val endpoint: HttpUrl = RELEASES) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(CONNECT_SECONDS, TimeUnit.SECONDS)
        .readTimeout(READ_SECONDS, TimeUnit.SECONDS)
        .writeTimeout(READ_SECONDS, TimeUnit.SECONDS)
        .callTimeout(WHOLE_SECONDS, TimeUnit.SECONDS)
        .cookieJar(CookieJar.NO_COOKIES)
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .build()

    /** Never throws for what a network or an answer can do wrong: that is [ReleaseAnswer.Failed]. */
    suspend fun ask(currentVersion: String): ReleaseAnswer {
        val request = Request.Builder().url(endpoint).header("User-Agent", userAgent).header("Accept", "application/vnd.github+json").build()
        val body = try {
            runInterruptible(Dispatchers.IO) { read(request) }
        } catch (_: IOException) {
            null
        } ?: return ReleaseAnswer.Failed
        val releases = try {
            Json.parseToJsonElement(body) as? JsonArray
        } catch (_: SerializationException) {
            null
        } ?: return ReleaseAnswer.Failed
        return ReleaseAnswer.Read(pickUpdate(releases, currentVersion))
    }

    /** The answer's text; null for anything but a plain `200` of at most [LIMIT_BYTES]. */
    private fun read(request: Request): String? = client.newCall(request).execute().use { response ->
        if (response.code != 200) return null
        val body = response.body
        if (body.contentLength() > LIMIT_BYTES) return null
        val source = body.source()
        // One byte more than is allowed is asked for: when it comes, the answer is too long, however long it is.
        if (source.request(LIMIT_BYTES + 1)) return null
        source.buffer.readUtf8()
    }

    companion object {
        /** The newest fifty releases of the repository, the server's and the apps' together. */
        val RELEASES: HttpUrl = "https://api.github.com/repos/OxygenGS/kima-hub/releases?per_page=50".toHttpUrl()

        /** Fifty releases are a few hundred kilobytes; what is much more than that is not this list. */
        const val LIMIT_BYTES = 2L * 1024 * 1024
        private const val CONNECT_SECONDS = 10L
        private const val READ_SECONDS = 15L
        private const val WHOLE_SECONDS = 30L
    }
}
