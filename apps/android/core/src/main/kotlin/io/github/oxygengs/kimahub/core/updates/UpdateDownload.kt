package io.github.oxygengs.kimahub.core.updates

import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

/** How a download of a newer version ended. */
sealed interface DownloadAnswer {
    /** The file is complete and its SHA-256 is the one its release names. */
    data class Done(val file: File) : DownloadAnswer

    /** Nothing was kept: what is left of a download that did not end well is deleted. */
    data class Failed(val reason: DownloadFailure) : DownloadAnswer
}

enum class DownloadFailure {
    /** No connection, a timeout, or an answer that was not a plain `200`. Trying again later can work. */
    NETWORK,

    /** The release has no such file, or its checksum file says nothing that can be read. */
    MISSING,

    /** Larger than any version of this app is: not read to the end. */
    TOO_LARGE,

    /** The file that came is not the one the release names by its SHA-256. */
    DAMAGED,
}

/**
 * Downloads the installable file of a release of the app, and its checksum, from GitHub. Like
 * [ReleaseFeed] it has a client of its own with nothing of the server connection in it. The addresses
 * are made here from the version alone, never taken from an answer: `…/releases/download/android-v<version>/
 * kima-hub-android-<version>.apk` and the same with `.sha256`. GitHub answers both with a redirect to the
 * place it keeps release files; redirects are followed only over https and only to GitHub's own hosts.
 *
 * What is checked here is that the file arrived whole and is the one the release names. Whether it may
 * replace this app (the same package, a newer version, the same signing key) is checked by the app
 * before it is handed to Android, and Android itself refuses an update signed with another key.
 */
class UpdateDownload(
    private val userAgent: String,
    private val base: HttpUrl = DOWNLOADS,
    private val hosts: Set<String> = GITHUB_HOSTS,
    private val limitBytes: Long = LIMIT_BYTES,
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(CONNECT_SECONDS, TimeUnit.SECONDS)
        .readTimeout(READ_SECONDS, TimeUnit.SECONDS)
        .writeTimeout(READ_SECONDS, TimeUnit.SECONDS)
        .cookieJar(CookieJar.NO_COOKIES)
        .followRedirects(true)
        // From https to http is never followed.
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .addNetworkInterceptor(::onlyKnownHosts)
        .build()

    fun apkUrl(update: AvailableUpdate): HttpUrl = base.newBuilder().addPathSegment(update.tag).addPathSegment(fileName(update)).build()

    fun checksumUrl(update: AvailableUpdate): HttpUrl = base.newBuilder().addPathSegment(update.tag).addPathSegment(fileName(update) + ".sha256").build()

    /**
     * Downloads [update] into [folder] and returns the file. [progress] hears how many bytes have come,
     * and how many there are when GitHub says so. Never throws for what a network or an answer can do
     * wrong; a cancelled coroutine is cancelled, and leaves nothing behind.
     */
    suspend fun download(update: AvailableUpdate, folder: File, progress: (read: Long, total: Long?) -> Unit = { _, _ -> }): DownloadAnswer =
        withContext(Dispatchers.IO) {
            folder.mkdirs()
            val target = File(folder, fileName(update))
            val partial = File(folder, fileName(update) + ".part")
            try {
                val expected = when (val sum = readChecksum(update)) {
                    is Checksum.Read -> sum.hex
                    is Checksum.Failed -> return@withContext DownloadAnswer.Failed(sum.reason)
                }
                val failure = call(apkUrl(update)) { response ->
                    if (response.code == 404) return@call DownloadFailure.MISSING
                    if (response.code != 200) return@call DownloadFailure.NETWORK
                    val body = response.body
                    val total = body.contentLength().takeIf { it >= 0 }
                    if (total != null && total > limitBytes) return@call DownloadFailure.TOO_LARGE
                    val digest = MessageDigest.getInstance("SHA-256")
                    var read = 0L
                    val buffer = ByteArray(BUFFER_BYTES)
                    partial.outputStream().use { out ->
                        body.byteStream().use { input ->
                            while (true) {
                                coroutineContext.ensureActive()
                                val count = input.read(buffer)
                                if (count < 0) break
                                read += count
                                if (read > limitBytes) return@call DownloadFailure.TOO_LARGE
                                digest.update(buffer, 0, count)
                                out.write(buffer, 0, count)
                                progress(read, total)
                            }
                        }
                    }
                    if (digest.digest().toHex() != expected) DownloadFailure.DAMAGED else null
                }
                if (failure != null) return@withContext DownloadAnswer.Failed(failure)
                target.delete()
                if (!partial.renameTo(target)) return@withContext DownloadAnswer.Failed(DownloadFailure.NETWORK)
                DownloadAnswer.Done(target)
            } catch (_: IOException) {
                DownloadAnswer.Failed(DownloadFailure.NETWORK)
            } finally {
                partial.delete()
            }
        }

    private sealed interface Checksum {
        data class Read(val hex: String) : Checksum

        data class Failed(val reason: DownloadFailure) : Checksum
    }

    /** The checksum file is one line, `<64 hex digits>  kima-hub-android-<version>.apk`, as `sha256sum` writes it. */
    private fun readChecksum(update: AvailableUpdate): Checksum {
        var answer: Checksum = Checksum.Failed(DownloadFailure.NETWORK)
        call(checksumUrl(update)) { response ->
            answer = when (response.code) {
                200 -> {
                    val source = response.body.source()
                    if (source.request(CHECKSUM_LIMIT_BYTES + 1)) {
                        Checksum.Failed(DownloadFailure.MISSING)
                    } else {
                        parseChecksum(source.buffer.readUtf8(), fileName(update))?.let { Checksum.Read(it) } ?: Checksum.Failed(DownloadFailure.MISSING)
                    }
                }
                404 -> Checksum.Failed(DownloadFailure.MISSING)
                else -> Checksum.Failed(DownloadFailure.NETWORK)
            }
            null
        }
        return answer
    }

    private inline fun <T> call(url: HttpUrl, use: (Response) -> T): T {
        val request = Request.Builder().url(url).header("User-Agent", userAgent).build()
        return client.newCall(request).execute().use { use(it) }
    }

    /** Every step of the way, the first request and each redirect, goes over https to a host of GitHub's. */
    private fun onlyKnownHosts(chain: Interceptor.Chain): Response {
        val url = chain.request().url
        val known = url.host in hosts || url.host == base.host
        if (!known || (url.scheme != "https" && url.scheme != base.scheme)) throw IOException("Not a place release files are kept: ${url.host}")
        return chain.proceed(chain.request())
    }

    companion object {
        val DOWNLOADS: HttpUrl = "https://github.com/OxygenGS/kima-hub/releases/download".toHttpUrl()

        /** Where GitHub sends a request for a release file. */
        val GITHUB_HOSTS = setOf("github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com")

        /** The app is a few megabytes; a hundred is far more than it will ever be. */
        const val LIMIT_BYTES = 100L * 1024 * 1024
        private const val CHECKSUM_LIMIT_BYTES = 1024L
        private const val BUFFER_BYTES = 64 * 1024
        private const val CONNECT_SECONDS = 15L
        private const val READ_SECONDS = 30L

        fun fileName(update: AvailableUpdate) = "kima-hub-android-${update.version}.apk"

        /** The digest the line gives for [name]; null when the line is not that. */
        internal fun parseChecksum(text: String, name: String): String? {
            val line = text.trim().lineSequence().singleOrNull()?.trim() ?: return null
            val found = Regex("""^([0-9a-fA-F]{64}) [ *]?(\S+)$""").matchEntire(line) ?: return null
            val (hex, file) = found.destructured
            return if (file == name) hex.lowercase() else null
        }

        private fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }
    }
}
