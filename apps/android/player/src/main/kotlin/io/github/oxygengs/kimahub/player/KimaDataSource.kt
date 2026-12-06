package io.github.oxygengs.kimahub.player

import android.net.Uri
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.ServerConnection
import java.io.IOException
import okhttp3.Call
import okhttp3.OkHttpClient

/** No device is linked, so there is nothing to load from. */
class NotLinkedException : IOException("This device is not linked to a server")

/**
 * Where the player and the artwork loader get their bytes: the signed-in server, through the one HTTP
 * client that carries the key in its header. In-app addresses ([KimaUris]) become real ones here, at the
 * moment of loading, so the key and the server never sit in a queue entry or a notification.
 */
@OptIn(UnstableApi::class)
class KimaDataSource(
    private val connection: () -> ServerConnection?,
    private val quality: () -> Quality,
    private val fallbackClient: OkHttpClient,
) {
    fun factory(): DataSource.Factory {
        val calls = Call.Factory { request -> (connection()?.http ?: fallbackClient).newCall(request) }
        return ResolvingDataSource.Factory(OkHttpDataSource.Factory(calls)) { spec -> resolve(spec) }
    }

    fun resolve(spec: DataSpec): DataSpec {
        val server = connection()
        val trackId = KimaUris.trackId(spec.uri)
        val cover = KimaUris.coverReference(spec.uri)
        return when {
            trackId == null && cover == null -> spec
            server == null -> throw NotLinkedException()
            trackId != null -> spec.withUri(server.streamUrl(trackId, quality()).toString().toUri())
            else -> spec.withUri(server.coverUrl(cover!!, ARTWORK_PIXELS).toString().toUri())
        }
    }

    companion object {
        /** Artwork for the notification, the lock screen and Bluetooth displays. */
        const val ARTWORK_PIXELS = 640
    }
}

/**
 * A dropped connection (a tunnel, Wi-Fi handing over to mobile data) is retried for a good while before
 * playback gives up. An answer from the server that will not change by asking again (the file is gone,
 * the key is refused) is not retried at all.
 */
@OptIn(UnstableApi::class)
class PatientLoadPolicy : DefaultLoadErrorHandlingPolicy(RETRIES) {
    override fun getRetryDelayMsFor(loadErrorInfo: LoadErrorHandlingPolicy.LoadErrorInfo): Long {
        if (isFinal(loadErrorInfo.exception)) return C.TIME_UNSET
        return minOf(1_000L * loadErrorInfo.errorCount, 5_000L)
    }

    companion object {
        const val RETRIES = 10

        fun isFinal(error: Throwable): Boolean {
            var cause: Throwable? = error
            repeat(6) {
                when (val current = cause) {
                    null -> return false
                    is NotLinkedException -> return true
                    is HttpDataSource.InvalidResponseCodeException -> return current.responseCode in 400..499 && current.responseCode != 408 && current.responseCode != 429
                    else -> cause = current.cause
                }
            }
            return false
        }
    }
}
