package io.github.oxygengs.kimahub.player

import android.content.ContentResolver
import android.net.Uri
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.FileDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.TransferListener
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.net.ServerConnection
import java.io.File
import java.io.IOException
import okhttp3.Call
import okhttp3.OkHttpClient

/** No device is linked, so there is nothing to load from. */
class NotLinkedException : IOException("This device is not linked to a server")

/**
 * Where the player and the artwork loader get their bytes: from the device when the track or the cover
 * was downloaded, and otherwise from the signed-in server, through the one HTTP client that carries the
 * key in its header. In-app addresses ([KimaUris]) become real ones here, at the moment of loading, so
 * the key and the server never sit in a queue entry or a notification.
 *
 * [localTrack] and [localCover] give the file of a downloaded track or cover, or null. A downloaded
 * podcast episode is asked for from [localTrack] too, by its name among the tracks ([SpokenIds.episode]);
 * audiobooks are always streamed. A track that is
 * on the device is played from there whatever quality streaming is set to: it is the copy the person
 * chose to keep, and it costs no connection.
 */
@OptIn(UnstableApi::class)
class KimaDataSource(
    private val connection: () -> ServerConnection?,
    private val quality: () -> Quality,
    private val fallbackClient: OkHttpClient,
    private val localTrack: (trackId: String) -> File? = { null },
    private val localCover: (reference: String) -> File? = { null },
) {
    fun factory(): DataSource.Factory {
        val calls = Call.Factory { request -> (connection()?.http ?: fallbackClient).newCall(request) }
        val remote = OkHttpDataSource.Factory(calls)
        val local = FileDataSource.Factory()
        val either = DataSource.Factory { DeviceOrServerDataSource(local.createDataSource(), remote.createDataSource()) }
        return ResolvingDataSource.Factory(either) { spec -> resolve(spec) }
    }

    fun resolve(spec: DataSpec): DataSpec {
        val trackId = KimaUris.trackId(spec.uri)
        val cover = KimaUris.coverReference(spec.uri)
        val episode = KimaUris.episodeOf(spec.uri)
        val book = KimaUris.bookOf(spec.uri)
        // Looked for on the device first: what is there needs neither the link nor the wait for it.
        val onDevice = trackId?.let(localTrack) ?: episode?.let { localTrack(SpokenIds.episode(it.second)) } ?: cover?.let(localCover)
        if (onDevice != null) return spec.withUri(Uri.fromFile(onDevice))
        if (trackId == null && cover == null && episode == null && book == null) return spec
        val server = connection() ?: throw NotLinkedException()
        return when {
            trackId != null -> spec.withUri(server.streamUrl(trackId, quality()).toString().toUri())
            // Episodes and books come as the server has them: the quality chosen for music is not theirs.
            episode != null -> spec.withUri(server.episodeStreamUrl(episode.first, episode.second).toString().toUri())
            book != null -> spec.withUri(server.bookStreamUrl(book.first, book.second).toString().toUri())
            cover != null -> spec.withUri(server.coverUrl(cover, ARTWORK_PIXELS).toString().toUri())
            else -> spec
        }
    }

    companion object {
        /** Artwork for the notification, the lock screen and Bluetooth displays. */
        const val ARTWORK_PIXELS = 640
    }
}

/**
 * Reads a file of the device or an address of the server, whichever it is asked to open. The player
 * makes its source before it knows where a track will come from, so the choice is made per request.
 */
@OptIn(UnstableApi::class)
private class DeviceOrServerDataSource(private val device: DataSource, private val server: DataSource) : DataSource {
    private var open: DataSource? = null

    override fun addTransferListener(transferListener: TransferListener) {
        device.addTransferListener(transferListener)
        server.addTransferListener(transferListener)
    }

    override fun open(dataSpec: DataSpec): Long {
        val source = if (dataSpec.uri.scheme == ContentResolver.SCHEME_FILE) device else server
        open = source
        return source.open(dataSpec)
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int = (open ?: throw IOException("Nothing is open")).read(buffer, offset, length)

    override fun getUri(): Uri? = open?.uri

    override fun getResponseHeaders(): Map<String, List<String>> = open?.responseHeaders ?: emptyMap()

    override fun close() {
        try {
            open?.close()
        } finally {
            open = null
        }
    }
}

/**
 * A dropped connection (a tunnel, Wi-Fi handing over to mobile data) is retried for a good while before
 * playback gives up. An answer from the server that will not change by asking again (the file is gone,
 * the key is refused) is not retried at all.
 *
 * [moveOn] says there is no use in waiting: there is no connection, and further on in the queue is a
 * track that is on the device. Then loading gives up at once, and the engine goes on with that track
 * instead of leaving a long silence.
 */
@OptIn(UnstableApi::class)
class PatientLoadPolicy(private val moveOn: () -> Boolean = { false }) : DefaultLoadErrorHandlingPolicy(RETRIES) {
    override fun getRetryDelayMsFor(loadErrorInfo: LoadErrorHandlingPolicy.LoadErrorInfo): Long {
        if (isFinal(loadErrorInfo.exception) || moveOn()) return C.TIME_UNSET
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
