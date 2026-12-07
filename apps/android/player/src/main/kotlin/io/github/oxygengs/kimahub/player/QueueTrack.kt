package io.github.oxygengs.kimahub.player

import android.net.Uri
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import io.github.oxygengs.kimahub.core.model.Track
import kotlinx.serialization.Serializable

/** A track as the queue keeps it: enough to show it, play it and level it, and nothing about the server. */
@Serializable
data class QueueTrack(
    val id: String,
    val title: String,
    val artistName: String = "",
    val albumTitle: String = "",
    val albumId: String? = null,
    val artistId: String? = null,
    val coverArt: String? = null,
    val durationSeconds: Int = 0,
    val loudness: Double? = null,
)

fun Track.toQueueTrack() = QueueTrack(
    id = id, title = title, artistName = artistName, albumTitle = albumTitle, albumId = albumId, artistId = artistId,
    coverArt = coverArt, durationSeconds = durationSeconds, loudness = loudness,
)

/**
 * Addresses inside the app. A queue entry names its track, never the server or the key: the real address
 * is worked out at the moment of loading, from the device's current link and quality setting.
 */
object KimaUris {
    const val SCHEME = "kimahub"

    fun track(id: String): Uri = Uri.Builder().scheme(SCHEME).authority("track").appendPath(id).build()

    fun cover(reference: String): Uri = Uri.Builder().scheme(SCHEME).authority("cover").appendPath(reference).build()

    fun trackId(uri: Uri): String? = uri.takeIf { it.scheme == SCHEME && it.authority == "track" }?.lastPathSegment

    fun coverReference(uri: Uri): String? = uri.takeIf { it.scheme == SCHEME && it.authority == "cover" }?.lastPathSegment
}

private const val EXTRA_LOUDNESS = "kima.loudness"
private const val EXTRA_COVER = "kima.cover"
private const val EXTRA_ALBUM_ID = "kima.albumId"
private const val EXTRA_ARTIST_ID = "kima.artistId"
private const val EXTRA_DURATION = "kima.durationSeconds"

fun QueueTrack.toMediaItem(): MediaItem = MediaItem.Builder()
    .setMediaId(id)
    .setUri(KimaUris.track(id))
    .setMediaMetadata(
        MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(artistName)
            .setAlbumTitle(albumTitle)
            .setArtworkUri(coverArt?.let(KimaUris::cover))
            .setIsPlayable(true)
            .setIsBrowsable(false)
            .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
            .setDurationMs(if (durationSeconds > 0) durationSeconds * 1000L else null)
            .setExtras(
                Bundle().apply {
                    loudness?.let { putDouble(EXTRA_LOUDNESS, it) }
                    coverArt?.let { putString(EXTRA_COVER, it) }
                    albumId?.let { putString(EXTRA_ALBUM_ID, it) }
                    artistId?.let { putString(EXTRA_ARTIST_ID, it) }
                    putInt(EXTRA_DURATION, durationSeconds)
                },
            )
            .build(),
    )
    .build()

fun MediaItem.toQueueTrack(): QueueTrack {
    val extras = mediaMetadata.extras
    return QueueTrack(
        id = mediaId,
        title = mediaMetadata.title?.toString().orEmpty(),
        artistName = mediaMetadata.artist?.toString().orEmpty(),
        albumTitle = mediaMetadata.albumTitle?.toString().orEmpty(),
        albumId = extras?.getString(EXTRA_ALBUM_ID),
        artistId = extras?.getString(EXTRA_ARTIST_ID),
        coverArt = extras?.getString(EXTRA_COVER),
        durationSeconds = extras?.getInt(EXTRA_DURATION) ?: 0,
        loudness = extras?.takeIf { it.containsKey(EXTRA_LOUDNESS) }?.getDouble(EXTRA_LOUDNESS),
    )
}

val MediaItem.loudness: Double? get() = mediaMetadata.extras?.takeIf { it.containsKey(EXTRA_LOUDNESS) }?.getDouble(EXTRA_LOUDNESS)
