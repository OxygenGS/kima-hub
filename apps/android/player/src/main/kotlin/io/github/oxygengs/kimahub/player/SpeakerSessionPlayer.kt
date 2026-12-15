package io.github.oxygengs.kimahub.player

import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.DeviceInfo
import androidx.media3.common.FlagSet
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Metadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.text.Cue
import androidx.media3.common.text.CueGroup
import androidx.media3.common.util.UnstableApi
import kotlin.math.abs

/**
 * The player as the media session sees it while a speaker plays for the account. This device's own
 * player is silent then, and a session that showed it would say "paused" at a place that stands still,
 * with volume keys that set the device's own volume. Seen through this, the session says what the
 * speaker does:
 *
 * - it plays when the speaker plays, at the speaker's place in the track, which moves on by the clock;
 * - it plays somewhere else than on the device, with the speaker's volume: Android then gives the
 *   volume keys to the session, with the app on screen, behind another app and on the lock screen;
 * - play, pause, next, previous and a place that is picked go to the speaker, from wherever they come
 *   (the notification, the lock screen, a headset, a car), except from the app's own screens.
 *
 * The app's own screens are the exception because casting itself works through them: it pauses this
 * device's player, moves it along with the speaker, and takes a queue that is started there to the
 * speaker. What they ask reaches the player itself, as without a speaker.
 *
 * The player here is moved along with the speaker from track to track, so that the title, the cover
 * and the length that are shown are the speaker's. While no speaker plays, nothing is changed.
 */
@OptIn(UnstableApi::class)
internal class SpeakerSessionPlayer(
    player: Player,
    private val remote: () -> SpeakerRemote?,
    /** Whether what is being asked right now is asked by the app's own screens. */
    private val fromOwnScreens: () -> Boolean,
    private val clock: () -> Long = SystemClock::elapsedRealtime,
    /** For the playback diagnosis: what the session shows of the speaker, and what a volume key came to. */
    private val note: (String) -> Unit = {},
) : ForwardingPlayer(player) {
    private var speaker: OnSpeaker? = null
    private val listeners = LinkedHashMap<Player.Listener, Substituting>()

    /** What the listeners were last told. */
    private var told: Told

    private data class Told(
        val playWhenReady: Boolean,
        val state: Int,
        val isPlaying: Boolean,
        val device: DeviceInfo,
        val volume: Int,
        val commands: Player.Commands,
        /** Whether the place that is shown is the speaker's. */
        val placed: Boolean,
    )

    init {
        told = now()
        // After what the player itself did has been passed on, whatever else changed with it is told.
        player.addListener(object : Player.Listener {
            override fun onEvents(player: Player, events: Player.Events) = tell()
        })
    }

    /** The speaker as it is shown: not while this device's own player was started, which is then what is true. */
    private val shown: OnSpeaker? get() = speaker?.takeUnless { super.getPlayWhenReady() }

    /** The speaker, when the player here is on the speaker's track: the place in it is then the speaker's. */
    private val placed: OnSpeaker? get() = shown?.takeIf { it.trackId != null && super.getCurrentMediaItem()?.mediaId == it.trackId }

    /** The speaker, when its volume is known: the volume of the session is then the speaker's. */
    private val heard: OnSpeaker? get() = speaker?.takeIf { it.volume != null }

    private fun now() = Told(playWhenReady, playbackState, isPlaying, deviceInfo, deviceVolume, availableCommands, placed != null)

    /**
     * What the speaker does now, or null when none plays any more. Called on the thread the player lives on.
     */
    fun show(next: OnSpeaker?) {
        val before = currentPosition
        val wasPlaced = placed != null
        speaker = next
        follow(next)
        // A place that was picked on the speaker is not where the clock had it.
        val picked = wasPlaced && placed != null && abs(currentPosition - before) > JUMP_MILLIS
        tell(jumpedFrom = before.takeIf { picked })
    }

    /** Moves the player here to the speaker's track, silently, when its queue has it. */
    private fun follow(next: OnSpeaker?) {
        val track = next?.trackId ?: return
        if (super.getPlayWhenReady() || super.getCurrentMediaItem()?.mediaId == track) return
        val count = super.getMediaItemCount()
        val current = super.getCurrentMediaItemIndex()
        val index = ((current until count) + (0 until current.coerceAtMost(count))).firstOrNull { it >= 0 && super.getMediaItemAt(it).mediaId == track } ?: return
        super.seekTo(index, 0)
    }

    /** Tells the listeners what changed since they were last told. */
    private fun tell(jumpedFrom: Long? = null) {
        val was = told
        val now = now()
        if (now == was && jumpedFrom == null) return
        told = now
        // Android gives the volume keys to this session only while it says it plays somewhere else.
        val remoteNow = now.device.playbackType == DeviceInfo.PLAYBACK_TYPE_REMOTE
        if (now.isPlaying != was.isPlaying || now.state != was.state || remoteNow != (was.device.playbackType == DeviceInfo.PLAYBACK_TYPE_REMOTE)) {
            note("speaker session: ${if (speaker == null) "no speaker" else "speaker"}, playing ${now.isPlaying}, state ${now.state}, volume ${if (remoteNow) "the speaker's" else "the device's"}")
        }
        // The speaker's place came in the stead of the player's own, or went: that is a jump too.
        val jumped = jumpedFrom != null || now.placed != was.placed
        val flags = FlagSet.Builder()
        if (now.playWhenReady != was.playWhenReady) flags.add(Player.EVENT_PLAY_WHEN_READY_CHANGED)
        if (now.state != was.state) flags.add(Player.EVENT_PLAYBACK_STATE_CHANGED)
        if (now.isPlaying != was.isPlaying) flags.add(Player.EVENT_IS_PLAYING_CHANGED)
        if (now.device != was.device) flags.add(Player.EVENT_DEVICE_INFO_CHANGED)
        if (now.volume != was.volume) flags.add(Player.EVENT_DEVICE_VOLUME_CHANGED)
        if (now.commands != was.commands) flags.add(Player.EVENT_AVAILABLE_COMMANDS_CHANGED)
        if (jumped) flags.add(Player.EVENT_POSITION_DISCONTINUITY)
        val events = Player.Events(flags.build())
        val place = if (jumped) placeAt(jumpedFrom ?: currentPosition) to placeAt(currentPosition) else null
        for (listener in listeners.keys.toList()) {
            if (now.commands != was.commands) listener.onAvailableCommandsChanged(now.commands)
            if (now.device != was.device) listener.onDeviceInfoChanged(now.device)
            if (now.volume != was.volume) listener.onDeviceVolumeChanged(now.volume, false)
            if (now.playWhenReady != was.playWhenReady || now.state != was.state) {
                @Suppress("DEPRECATION")
                listener.onPlayerStateChanged(now.playWhenReady, now.state)
            }
            if (now.state != was.state) listener.onPlaybackStateChanged(now.state)
            if (now.playWhenReady != was.playWhenReady) listener.onPlayWhenReadyChanged(now.playWhenReady, Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE)
            if (now.isPlaying != was.isPlaying) listener.onIsPlayingChanged(now.isPlaying)
            if (place != null) {
                @Suppress("DEPRECATION")
                listener.onPositionDiscontinuity(Player.DISCONTINUITY_REASON_SEEK)
                listener.onPositionDiscontinuity(place.first, place.second, Player.DISCONTINUITY_REASON_SEEK)
            }
            listener.onEvents(this, events)
        }
    }

    private fun placeAt(positionMillis: Long): Player.PositionInfo {
        val index = super.getCurrentMediaItemIndex()
        return Player.PositionInfo(null, index, super.getCurrentMediaItem(), null, super.getCurrentPeriodIndex(), positionMillis, positionMillis, C.INDEX_UNSET, C.INDEX_UNSET)
    }

    // --- What is shown ---

    override fun getPlayWhenReady(): Boolean = shown?.sounding ?: super.getPlayWhenReady()

    override fun getPlaybackState(): Int {
        val speaker = shown ?: return super.getPlaybackState()
        return if (speaker.sounding && !speaker.playing) Player.STATE_BUFFERING else Player.STATE_READY
    }

    override fun isPlaying(): Boolean = shown?.playing ?: super.isPlaying()

    override fun getPlaybackSuppressionReason(): Int = if (shown != null) Player.PLAYBACK_SUPPRESSION_REASON_NONE else super.getPlaybackSuppressionReason()

    override fun getPlayerError(): PlaybackException? = if (shown != null) null else super.getPlayerError()

    override fun getCurrentPosition(): Long {
        val speaker = placed ?: return super.getCurrentPosition()
        val moved = speaker.positionMillis + if (speaker.playing) (clock() - speaker.atMillis).coerceAtLeast(0) else 0
        val length = duration
        return if (length > 0) moved.coerceIn(0, length) else moved.coerceAtLeast(0)
    }

    override fun getContentPosition(): Long = if (placed != null) currentPosition else super.getContentPosition()

    override fun getBufferedPosition(): Long = if (placed != null) maxOf(currentPosition, super.getBufferedPosition()) else super.getBufferedPosition()

    override fun getContentBufferedPosition(): Long = if (placed != null) bufferedPosition else super.getContentBufferedPosition()

    override fun getTotalBufferedDuration(): Long = if (placed != null) (bufferedPosition - currentPosition).coerceAtLeast(0) else super.getTotalBufferedDuration()

    override fun getDuration(): Long {
        val own = super.getDuration()
        if (own != C.TIME_UNSET) return own
        return placed?.durationMillis?.takeIf { it > 0 } ?: own
    }

    override fun getContentDuration(): Long = if (placed != null) duration else super.getContentDuration()

    override fun getDeviceInfo(): DeviceInfo =
        if (heard != null) DeviceInfo.Builder(DeviceInfo.PLAYBACK_TYPE_REMOTE).setMinVolume(0).setMaxVolume(OnSpeaker.VOLUME_STEPS).build() else super.getDeviceInfo()

    override fun getDeviceVolume(): Int = heard?.volume ?: super.getDeviceVolume()

    override fun isDeviceMuted(): Boolean = if (heard != null) false else super.isDeviceMuted()

    override fun getAvailableCommands(): Player.Commands {
        val own = super.getAvailableCommands()
        if (speaker == null) return own
        val with = own.buildUpon()
        if (shown != null) {
            with.addAll(
                Player.COMMAND_PLAY_PAUSE, Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM, Player.COMMAND_SEEK_TO_PREVIOUS,
                Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM, Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
            )
        }
        if (heard != null) {
            @Suppress("DEPRECATION")
            with.addAll(
                Player.COMMAND_GET_DEVICE_VOLUME, Player.COMMAND_SET_DEVICE_VOLUME_WITH_FLAGS, Player.COMMAND_ADJUST_DEVICE_VOLUME_WITH_FLAGS,
                Player.COMMAND_SET_DEVICE_VOLUME, Player.COMMAND_ADJUST_DEVICE_VOLUME,
            )
        }
        return with.build()
    }

    override fun isCommandAvailable(command: Int): Boolean = availableCommands.contains(command)

    // --- What is asked ---

    /** The speaker's remote, when what is asked now is the speaker's: one plays, and it is not the app's own screens that ask. */
    private fun speakers(): SpeakerRemote? = if (shown != null && !fromOwnScreens()) remote() else null

    override fun play() = speakers()?.play() ?: super.play()

    override fun pause() = speakers()?.pause() ?: super.pause()

    override fun setPlayWhenReady(playWhenReady: Boolean) {
        val speaker = speakers() ?: return super.setPlayWhenReady(playWhenReady)
        if (playWhenReady) speaker.play() else speaker.pause()
    }

    /** A "stop" from outside the app silences the speaker and keeps the cast, as "pause" does. */
    override fun stop() = speakers()?.pause() ?: super.stop()

    override fun seekToNext() = speakers()?.next() ?: super.seekToNext()

    override fun seekToNextMediaItem() = speakers()?.next() ?: super.seekToNextMediaItem()

    override fun seekToPrevious() = speakers()?.previous() ?: super.seekToPrevious()

    override fun seekToPreviousMediaItem() = speakers()?.previous() ?: super.seekToPreviousMediaItem()

    override fun seekTo(positionMs: Long) = speakers()?.seekTo(positionMs.coerceAtLeast(0)) ?: super.seekTo(positionMs)

    override fun seekTo(mediaItemIndex: Int, positionMs: Long) {
        val speaker = speakers() ?: return super.seekTo(mediaItemIndex, positionMs)
        // Another entry of the queue cannot be picked from outside the app while a speaker plays.
        if (mediaItemIndex == currentMediaItemIndex && positionMs != C.TIME_UNSET) speaker.seekTo(positionMs.coerceAtLeast(0))
    }

    override fun seekToDefaultPosition() = speakers()?.seekTo(0) ?: super.seekToDefaultPosition()

    override fun seekToDefaultPosition(mediaItemIndex: Int) {
        val speaker = speakers() ?: return super.seekToDefaultPosition(mediaItemIndex)
        if (mediaItemIndex == currentMediaItemIndex) speaker.seekTo(0)
    }

    override fun seekBack() = speakers()?.seekTo((currentPosition - seekBackIncrement).coerceAtLeast(0)) ?: super.seekBack()

    override fun seekForward() = speakers()?.seekTo(currentPosition + seekForwardIncrement) ?: super.seekForward()

    // The volume is the speaker's whoever asks: the device's own is not what is heard.

    @Deprecated("Deprecated in Java")
    override fun setDeviceVolume(volume: Int) = setDeviceVolume(volume, 0)

    override fun setDeviceVolume(volume: Int, flags: Int) {
        if (heard == null) return super.setDeviceVolume(volume, flags)
        val level = volume.coerceIn(0, OnSpeaker.VOLUME_STEPS)
        val remote = remote()
        note("speaker session: volume set to $level${if (remote == null) ", nobody to pass it on" else ""}")
        remote?.setVolume(level)
        volumeAsked(level)
    }

    @Deprecated("Deprecated in Java")
    override fun increaseDeviceVolume() = increaseDeviceVolume(0)

    override fun increaseDeviceVolume(flags: Int) {
        if (heard == null) return super.increaseDeviceVolume(flags)
        stepped(1)
    }

    @Deprecated("Deprecated in Java")
    override fun decreaseDeviceVolume() = decreaseDeviceVolume(0)

    override fun decreaseDeviceVolume(flags: Int) {
        if (heard == null) return super.decreaseDeviceVolume(flags)
        stepped(-1)
    }

    @Deprecated("Deprecated in Java")
    override fun setDeviceMuted(muted: Boolean) = setDeviceMuted(muted, 0)

    override fun setDeviceMuted(muted: Boolean, flags: Int) {
        if (heard == null) super.setDeviceMuted(muted, flags)
    }

    /** A volume key reached the session while a speaker plays. */
    private fun stepped(steps: Int) {
        val remote = remote()
        val level = remote?.stepVolume(steps)
        note("speaker session: volume key ${if (steps > 0) "up" else "down"}, ${if (remote == null) "nobody to pass it on" else if (level == null) "the speaker's volume is not known" else "asked for $level"}")
        level?.let(::volumeAsked)
    }

    /** The volume that was asked for is shown at once: the volume panel follows the key, not the speaker's answer. */
    private fun volumeAsked(level: Int) {
        speaker = speaker?.copy(volume = level)
        tell()
    }

    // --- Listeners ---

    override fun addListener(listener: Player.Listener) {
        val substituting = listeners.getOrPut(listener) { Substituting(listener) }
        super.addListener(substituting)
    }

    override fun removeListener(listener: Player.Listener) {
        listeners.remove(listener)?.let { super.removeListener(it) }
    }

    /**
     * Passes on what the player itself says, with what is shown in place of what the player did where
     * the two differ: a listener is handed the values, and does not ask for them.
     */
    private inner class Substituting(private val listener: Player.Listener) : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) = listener.onEvents(player, events)

        override fun onTimelineChanged(timeline: Timeline, reason: Int) = listener.onTimelineChanged(timeline, reason)

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) = listener.onMediaItemTransition(mediaItem, reason)

        override fun onTracksChanged(tracks: Tracks) = listener.onTracksChanged(tracks)

        override fun onMediaMetadataChanged(mediaMetadata: MediaMetadata) = listener.onMediaMetadataChanged(mediaMetadata)

        override fun onPlaylistMetadataChanged(mediaMetadata: MediaMetadata) = listener.onPlaylistMetadataChanged(mediaMetadata)

        override fun onIsLoadingChanged(isLoading: Boolean) = listener.onIsLoadingChanged(isLoading)

        @Deprecated("Deprecated in Java")
        override fun onLoadingChanged(isLoading: Boolean) {
            @Suppress("DEPRECATION")
            listener.onLoadingChanged(isLoading)
        }

        override fun onAvailableCommandsChanged(availableCommands: Player.Commands) {
            told = told.copy(commands = this@SpeakerSessionPlayer.availableCommands)
            listener.onAvailableCommandsChanged(told.commands)
        }

        override fun onTrackSelectionParametersChanged(parameters: TrackSelectionParameters) = listener.onTrackSelectionParametersChanged(parameters)

        @Deprecated("Deprecated in Java")
        override fun onPlayerStateChanged(playWhenReady: Boolean, playbackState: Int) {
            @Suppress("DEPRECATION")
            listener.onPlayerStateChanged(this@SpeakerSessionPlayer.playWhenReady, this@SpeakerSessionPlayer.playbackState)
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            told = told.copy(state = this@SpeakerSessionPlayer.playbackState)
            listener.onPlaybackStateChanged(told.state)
        }

        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
            told = told.copy(playWhenReady = this@SpeakerSessionPlayer.playWhenReady)
            listener.onPlayWhenReadyChanged(told.playWhenReady, reason)
        }

        override fun onPlaybackSuppressionReasonChanged(playbackSuppressionReason: Int) =
            listener.onPlaybackSuppressionReasonChanged(this@SpeakerSessionPlayer.playbackSuppressionReason)

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            told = told.copy(isPlaying = this@SpeakerSessionPlayer.isPlaying)
            listener.onIsPlayingChanged(told.isPlaying)
        }

        override fun onRepeatModeChanged(repeatMode: Int) = listener.onRepeatModeChanged(repeatMode)

        override fun onShuffleModeEnabledChanged(shuffleModeEnabled: Boolean) = listener.onShuffleModeEnabledChanged(shuffleModeEnabled)

        override fun onPlayerError(error: PlaybackException) = listener.onPlayerError(error)

        override fun onPlayerErrorChanged(error: PlaybackException?) = listener.onPlayerErrorChanged(error)

        @Deprecated("Deprecated in Java")
        override fun onPositionDiscontinuity(reason: Int) {
            @Suppress("DEPRECATION")
            listener.onPositionDiscontinuity(reason)
        }

        override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
            // The player here was moved to the speaker's track: where it is in that track is the speaker's place.
            val place = if (placed != null) placeAt(currentPosition) else newPosition
            listener.onPositionDiscontinuity(oldPosition, place, reason)
        }

        override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) = listener.onPlaybackParametersChanged(playbackParameters)

        override fun onSeekBackIncrementChanged(seekBackIncrementMs: Long) = listener.onSeekBackIncrementChanged(seekBackIncrementMs)

        override fun onSeekForwardIncrementChanged(seekForwardIncrementMs: Long) = listener.onSeekForwardIncrementChanged(seekForwardIncrementMs)

        override fun onMaxSeekToPreviousPositionChanged(maxSeekToPreviousPositionMs: Long) = listener.onMaxSeekToPreviousPositionChanged(maxSeekToPreviousPositionMs)

        override fun onAudioSessionIdChanged(audioSessionId: Int) = listener.onAudioSessionIdChanged(audioSessionId)

        override fun onAudioAttributesChanged(audioAttributes: AudioAttributes) = listener.onAudioAttributesChanged(audioAttributes)

        override fun onVolumeChanged(volume: Float) = listener.onVolumeChanged(volume)

        override fun onSkipSilenceEnabledChanged(skipSilenceEnabled: Boolean) = listener.onSkipSilenceEnabledChanged(skipSilenceEnabled)

        override fun onDeviceInfoChanged(deviceInfo: DeviceInfo) {
            told = told.copy(device = this@SpeakerSessionPlayer.deviceInfo)
            listener.onDeviceInfoChanged(told.device)
        }

        override fun onDeviceVolumeChanged(volume: Int, muted: Boolean) {
            told = told.copy(volume = deviceVolume)
            listener.onDeviceVolumeChanged(told.volume, isDeviceMuted)
        }

        override fun onVideoSizeChanged(videoSize: VideoSize) = listener.onVideoSizeChanged(videoSize)

        override fun onSurfaceSizeChanged(width: Int, height: Int) = listener.onSurfaceSizeChanged(width, height)

        override fun onRenderedFirstFrame() = listener.onRenderedFirstFrame()

        @Deprecated("Deprecated in Java")
        override fun onCues(cues: List<Cue>) {
            @Suppress("DEPRECATION")
            listener.onCues(cues)
        }

        override fun onCues(cueGroup: CueGroup) = listener.onCues(cueGroup)

        override fun onMetadata(metadata: Metadata) = listener.onMetadata(metadata)
    }

    companion object {
        /** A place that differs by more than this from where the clock had it was picked, not played to. */
        const val JUMP_MILLIS = 1_500L
    }
}
