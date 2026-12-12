package io.github.oxygengs.kimahub.cast

import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.player.OnSpeaker
import io.github.oxygengs.kimahub.player.SpeakerLink
import io.github.oxygengs.kimahub.player.SpeakerRemote
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * Casting, as the playback service's media session shows it. While a speaker plays, the notification,
 * the lock screen and the system's own media controls say what the speaker does instead of "paused",
 * and their buttons and the device's volume keys go to the speaker. See
 * [io.github.oxygengs.kimahub.player.SpeakerSessionPlayer], which does the showing.
 */
class SpeakerSession(
    private val controller: CastController,
    private val link: SpeakerLink,
    private val scope: CoroutineScope,
) {
    fun start() {
        link.remote = remote
        scope.launch { controller.casting.collect { link.speaker.value = it?.onSpeaker(controller.volumeLevel()) } }
    }

    private val remote = object : SpeakerRemote {
        override fun play() = controller.play()

        override fun pause() = controller.pause()

        override fun next() = controller.next()

        override fun previous() = controller.previous()

        override fun seekTo(positionMillis: Long) = controller.seekTo(positionMillis / 1000.0)

        override fun setVolume(level: Int) = controller.volume(level.toDouble() / OnSpeaker.VOLUME_STEPS)

        override fun stepVolume(steps: Int): Int? = controller.stepVolume(steps)?.let(::steps)
    }

    companion object {
        /** A volume from 0 to 1 as one of the steps of the volume panel. */
        fun steps(level: Double): Int = (level * OnSpeaker.VOLUME_STEPS).roundToInt().coerceIn(0, OnSpeaker.VOLUME_STEPS)

        /** [volume] from 0 to 1: the speaker's, or what it is being set to. */
        internal fun Casting.onSpeaker(volume: Double?) = OnSpeaker(
            trackId = status.track?.id,
            sounding = status.sounding,
            playing = status.state == CastState.Playing,
            positionMillis = (status.positionSeconds * 1000).toLong(),
            atMillis = heardAtMillis,
            durationMillis = ((status.track?.durationSeconds ?: 0.0) * 1000).toLong(),
            volume = volume?.let(::steps),
        )
    }
}
