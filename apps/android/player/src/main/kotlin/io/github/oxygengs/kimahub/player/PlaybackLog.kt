package io.github.oxygengs.kimahub.player

import androidx.annotation.OptIn
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.source.LoadEventInfo
import androidx.media3.exoplayer.source.MediaLoadData
import java.io.IOException
import java.util.Locale

/**
 * What the player did lately, in a few hundred short lines, for the moment playback does not do what it
 * should on someone's phone and nobody can look over their shoulder. It is kept in memory only, shown
 * and copied from the settings by the person themselves, and sent nowhere.
 *
 * Nothing in it says where the server is or who listens: no address, no key, no account, no titles.
 * Everything that is noted passes [scrub] first, because the texts of errors name hosts.
 */
class PlaybackLog(
    private val capacity: Int = 300,
    private val now: () -> Long = System::currentTimeMillis,
    /** The host of the linked server, to take out of what is noted. */
    private val serverHost: () -> String? = { null },
) {
    private val lines = ArrayDeque<String>()

    @Synchronized
    fun note(text: String) {
        val time = now()
        val clock = String.format(Locale.ROOT, "%02d:%02d:%02d.%03d", time / 3_600_000 % 24, time / 60_000 % 60, time / 1_000 % 60, time % 1_000)
        if (lines.size >= capacity) lines.removeFirst()
        lines.addLast("$clock ${scrub(text.take(MAX_LINE), serverHost())}")
    }

    /** The lines so far, oldest first. The times are in UTC. */
    @Synchronized
    fun text(): String = lines.joinToString("\n")

    @Synchronized
    fun clear() = lines.clear()

    companion object {
        private const val MAX_LINE = 600
        private val KEY = Regex("""kima_[A-Za-z0-9_\-]+""")
        private val URL_HOST = Regex("""(?i)\b([a-z][a-z0-9+.\-]*://)[^/\s"'<>]+""")
        private val QUERY = Regex("""\?[^\s"'<>]*""")
        private val IPV4 = Regex("""\b(?:\d{1,3}\.){3}\d{1,3}\b""")
        private val IPV6 = Regex("""(?i)\[[0-9a-f:.%]+]|\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{0,4}\b""")
        private val RESOLVE = Regex("""(?i)(resolve host|connect to|hostname|host) "?[^\s"/:]+"?""")

        /**
         * Takes out of [text] everything that could say where the server is or how to get in: the linked
         * server's [host], the host and the query of any address, numeric addresses, and device keys.
         */
        fun scrub(text: String, host: String?): String {
            var clean = text
            if (!host.isNullOrBlank()) clean = clean.replace(host, "<server>", ignoreCase = true)
            clean = KEY.replace(clean, "<key>")
            clean = URL_HOST.replace(clean) { "${it.groupValues[1]}<server>" }
            clean = QUERY.replace(clean, "")
            clean = RESOLVE.replace(clean) { "${it.groupValues[1]} <server>" }
            clean = IPV6.replace(clean, "<address>")
            clean = IPV4.replace(clean, "<address>")
            return clean
        }

        /** An error and what caused it, by kind and scrubbed text, at most five deep. */
        fun describe(error: Throwable?): String {
            val parts = generateSequence(error) { it.cause }.take(5).map { cause ->
                val kind = if (cause is PlaybackException) "${cause.javaClass.simpleName} ${cause.errorCodeName}" else cause.javaClass.name
                if (cause.message.isNullOrBlank()) kind else "$kind: ${cause.message}"
            }.toList()
            return if (parts.isEmpty()) "none" else parts.joinToString(" <- ")
        }

        fun stateName(state: Int): String = when (state) {
            Player.STATE_IDLE -> "idle"
            Player.STATE_BUFFERING -> "buffering"
            Player.STATE_READY -> "ready"
            Player.STATE_ENDED -> "ended"
            else -> "state $state"
        }

        fun suppressionName(reason: Int): String = when (reason) {
            Player.PLAYBACK_SUPPRESSION_REASON_NONE -> "nothing"
            Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS -> "another app has the sound for a moment"
            Player.PLAYBACK_SUPPRESSION_REASON_UNSUITABLE_AUDIO_OUTPUT -> "no suitable audio output"
            Player.PLAYBACK_SUPPRESSION_REASON_SCRUBBING -> "scrubbing"
            else -> "reason $reason"
        }

        /** One line that says where a player stands. */
        fun standing(player: Player): String =
            "${stateName(player.playbackState)}, play wanted ${player.playWhenReady}, held back by ${suppressionName(player.playbackSuppressionReason)}, " +
                "sounding ${player.isPlaying}, item ${player.currentMediaItemIndex + 1} of ${player.mediaItemCount}, at ${player.currentPosition} ms, volume ${player.volume}"
    }
}

/**
 * Notes in a [PlaybackLog] what the player itself reports: what it was asked, what it loaded and what
 * came of it. It only listens.
 */
@OptIn(UnstableApi::class)
class PlayerWitness(private val log: PlaybackLog) : AnalyticsListener {
    override fun onPlaybackStateChanged(eventTime: AnalyticsListener.EventTime, state: Int) = log.note("player: ${PlaybackLog.stateName(state)}")

    override fun onPlayWhenReadyChanged(eventTime: AnalyticsListener.EventTime, playWhenReady: Boolean, reason: Int) {
        val why = when (reason) {
            Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST -> "asked for"
            Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS -> "the system gave the sound to another app, or refused it to this one"
            Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY -> "headphones were disconnected"
            Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE -> "a remote device"
            Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM -> "end of the track"
            Player.PLAY_WHEN_READY_CHANGE_REASON_SUPPRESSED_TOO_LONG -> "held back too long"
            else -> "reason $reason"
        }
        log.note("player: play wanted $playWhenReady ($why)")
    }

    override fun onPlaybackSuppressionReasonChanged(eventTime: AnalyticsListener.EventTime, playbackSuppressionReason: Int) =
        log.note("player: held back by ${PlaybackLog.suppressionName(playbackSuppressionReason)}")

    override fun onIsPlayingChanged(eventTime: AnalyticsListener.EventTime, isPlaying: Boolean) = log.note("player: sounding $isPlaying")

    override fun onTimelineChanged(eventTime: AnalyticsListener.EventTime, reason: Int) {
        if (reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) log.note("player: queue changed, ${eventTime.timeline.windowCount} tracks")
    }

    override fun onMediaItemTransition(eventTime: AnalyticsListener.EventTime, mediaItem: MediaItem?, reason: Int) {
        val why = when (reason) {
            Player.MEDIA_ITEM_TRANSITION_REASON_AUTO -> "the one before ended"
            Player.MEDIA_ITEM_TRANSITION_REASON_SEEK -> "chosen"
            Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED -> "the queue changed"
            Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT -> "repeat"
            else -> "reason $reason"
        }
        log.note("player: at item ${eventTime.windowIndex + 1} ($why)${if (mediaItem?.localConfiguration == null) ", which has no address" else ""}")
    }

    override fun onPlayerError(eventTime: AnalyticsListener.EventTime, error: PlaybackException) = log.note("player: ERROR ${PlaybackLog.describe(error)}")

    override fun onLoadStarted(eventTime: AnalyticsListener.EventTime, loadEventInfo: LoadEventInfo, mediaLoadData: MediaLoadData, retryCount: Int) =
        log.note("load: asking ${loadEventInfo.dataSpec.uri.encodedPath}${if (retryCount > 0) " (try ${retryCount + 1})" else ""}")

    override fun onLoadCompleted(eventTime: AnalyticsListener.EventTime, loadEventInfo: LoadEventInfo, mediaLoadData: MediaLoadData) =
        log.note("load: done, ${loadEventInfo.bytesLoaded} bytes in ${loadEventInfo.loadDurationMs} ms, ${contentType(loadEventInfo)}")

    override fun onLoadCanceled(eventTime: AnalyticsListener.EventTime, loadEventInfo: LoadEventInfo, mediaLoadData: MediaLoadData) =
        log.note("load: stopped after ${loadEventInfo.bytesLoaded} bytes")

    override fun onLoadError(
        eventTime: AnalyticsListener.EventTime,
        loadEventInfo: LoadEventInfo,
        mediaLoadData: MediaLoadData,
        error: IOException,
        wasCanceled: Boolean,
    ) = log.note("load: FAILED after ${loadEventInfo.bytesLoaded} bytes and ${loadEventInfo.loadDurationMs} ms: ${PlaybackLog.describe(error)}")

    override fun onAudioInputFormatChanged(eventTime: AnalyticsListener.EventTime, format: Format, decoderReuseEvaluation: androidx.media3.exoplayer.DecoderReuseEvaluation?) =
        log.note("audio: format ${format.sampleMimeType}, ${format.sampleRate} Hz, ${format.channelCount} channels")

    override fun onAudioDecoderInitialized(eventTime: AnalyticsListener.EventTime, decoderName: String, initializedTimestampMs: Long, initializationDurationMs: Long) =
        log.note("audio: decoder $decoderName")

    override fun onAudioTrackInitialized(eventTime: AnalyticsListener.EventTime, audioTrackConfig: AudioSink.AudioTrackConfig) =
        log.note("audio: output opened, ${audioTrackConfig.sampleRate} Hz, encoding ${audioTrackConfig.encoding}")

    override fun onAudioSinkError(eventTime: AnalyticsListener.EventTime, audioSinkError: Exception) = log.note("audio: OUTPUT ERROR ${PlaybackLog.describe(audioSinkError)}")

    override fun onAudioCodecError(eventTime: AnalyticsListener.EventTime, audioCodecError: Exception) = log.note("audio: DECODER ERROR ${PlaybackLog.describe(audioCodecError)}")

    override fun onAudioUnderrun(eventTime: AnalyticsListener.EventTime, bufferSize: Int, bufferSizeMs: Long, elapsedSinceLastFeedMs: Long) =
        log.note("audio: ran dry for a moment")

    override fun onVolumeChanged(eventTime: AnalyticsListener.EventTime, volume: Float) = log.note("player: volume $volume")

    private fun contentType(info: LoadEventInfo): String =
        info.responseHeaders.entries.firstOrNull { it.key.equals("Content-Type", ignoreCase = true) }?.value?.firstOrNull() ?: "no content type"
}
