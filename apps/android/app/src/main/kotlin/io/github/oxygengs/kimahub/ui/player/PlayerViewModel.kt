package io.github.oxygengs.kimahub.ui.player

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.cast.CastController
import io.github.oxygengs.kimahub.cast.Casting
import io.github.oxygengs.kimahub.cast.SpeakerList
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.model.AudiobookDetail
import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.core.model.Chapter
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.FlowChoice
import io.github.oxygengs.kimahub.core.model.Lyrics
import io.github.oxygengs.kimahub.core.model.Speaker
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.model.Station
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.player.FlowMode
import io.github.oxygengs.kimahub.player.MediaKind
import io.github.oxygengs.kimahub.player.PlaybackSettings
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.player.Sleep
import io.github.oxygengs.kimahub.player.SleepTimer
import io.github.oxygengs.kimahub.player.toQueueTrack
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.common.playsNow
import javax.inject.Inject
import kotlin.math.abs
import kotlin.random.Random
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** A queue entry as the lists and menus know a track. */
fun QueueTrack.toTrack() = Track(
    id = id, title = title, albumId = albumId, albumTitle = albumTitle, artistId = artistId, artistName = artistName,
    coverArt = coverArt, durationSeconds = durationSeconds, loudness = loudness,
)

/**
 * What the screens ask of the player, and of the things that go with a track: its heart, the queue, the
 * sleep timer, a station or Flow to start. Playback itself lives in the service; this only passes things on.
 */
@HiltViewModel
class PlayerViewModel @Inject constructor(
    private val connection: PlayerConnection,
    private val library: Library,
    private val listening: Listening,
    private val likes: Likes,
    private val sleepTimer: SleepTimer,
    private val flowMode: FlowMode,
    private val notices: Notices,
    private val offline: Offline,
    private val connectivity: Connectivity,
    private val settings: PlaybackSettings,
    private val cast: CastController,
) : ViewModel() {
    /**
     * What plays. While a speaker plays for the account that is what the speaker does: this device's own
     * player is paused then, and every button here is the speaker's.
     */
    val state: StateFlow<PlayerState> = combine(connection.state, cast.casting) { own, casting -> casting?.over(own) ?: own }
        .stateIn(viewModelScope, SharingStarted.Eagerly, cast.casting.value?.over(connection.state.value) ?: connection.state.value)

    /** The speaker that plays for the account, if one does. */
    val casting: StateFlow<Casting?> = cast.casting

    val speakers: StateFlow<SpeakerList?> = cast.speakers

    /** The id of the speaker that is being reached. */
    val castStarting: StateFlow<String?> = cast.starting

    /** Why what was last asked of a speaker did not happen. */
    val castMessage: StateFlow<Int?> = cast.message

    /**
     * How fast what is playing is listened to: the speed chosen for podcasts while an episode plays, the
     * one chosen for audiobooks while a book does, and 1 for music. The player follows the same choice.
     */
    val speed: StateFlow<Float> = combine(connection.state.map { it.kind }.distinctUntilChanged(), settings.preferences) { kind, preferences ->
        when (kind) {
            MediaKind.Episode -> preferences.podcastSpeed
            MediaKind.BookFile -> preferences.bookSpeed
            MediaKind.Music -> 1f
        }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, 1f)

    /** The ids of the liked tracks; empty until they are known. */
    val liked: StateFlow<Set<String>> = likes.ids.map { it.orEmpty() }.stateIn(viewModelScope, SharingStarted.Eagerly, likes.ids.value.orEmpty())

    val sleep: StateFlow<Sleep?> = sleepTimer.state

    /** True while the queue is Flow's and grows by itself. */
    val flowOn: StateFlow<Boolean> = flowMode.session.map { it != null }.stateIn(viewModelScope, SharingStarted.Eagerly, flowMode.session.value != null)

    private val mutableFlowChoices = MutableStateFlow<Map<String, FlowChoice>>(emptyMap())

    /** "More like this" and "less like this", per track, as far as this session knows them. */
    val flowChoices: StateFlow<Map<String, FlowChoice>> = mutableFlowChoices.asStateFlow()

    private val mutableStarting = MutableStateFlow(false)

    /** A station or Flow was asked for and the server is choosing the tracks. */
    val starting: StateFlow<Boolean> = mutableStarting.asStateFlow()

    private var startJob: Job? = null

    fun connect() {
        connection.connect()
        viewModelScope.launch { likes.load() }
    }

    fun disconnect() = connection.disconnect()

    /** Goes on with what was playing, as the shortcut of the app's icon asks. */
    fun resume() = connection.resume()

    /**
     * What of [tracks] can be played now: those whose file exists on the server and, while there is no
     * connection, is also on this device. Null, after saying why, when that leaves nothing, or when
     * [start] (the track that was tapped) is not among them: another track is not played in its place.
     */
    private fun playableNow(tracks: List<Track>, start: Track? = null): List<Track>? {
        val noConnection = connectivity.offline.value
        val saved = offline.trackStates.value
        val nothing = { text: Int ->
            notices.tell(text)
            null
        }
        if (start != null && !start.playable) return nothing(R.string.track_unavailable)
        if (start != null && !start.playsNow(noConnection, saved)) return nothing(R.string.offline_not_downloaded)
        val playable = tracks.filter { it.playsNow(noConnection, saved) }
        if (playable.isEmpty()) return nothing(if (noConnection && tracks.any { it.playable }) R.string.offline_not_downloaded else R.string.track_unavailable)
        return playable
    }

    /**
     * Plays [tracks] in their order, beginning at [start] (or at the first). Tracks whose file is missing
     * on the server are left out of the queue; tapping one of those says so instead of playing another.
     * The same goes, while there is no connection, for tracks that are not downloaded.
     */
    fun play(tracks: List<Track>, start: Track? = null, shuffle: Boolean? = null) {
        val playable = playableNow(tracks, start) ?: return
        val index = start?.let { wanted -> playable.indexOfFirst { it.id == wanted.id } }?.coerceAtLeast(0) ?: 0
        chosenByHand()
        connection.play(playable.map { it.toQueueTrack() }, index, shuffle)
    }

    /** Everything in [tracks], once, in a random order. */
    fun shuffle(tracks: List<Track>) {
        val playable = playableNow(tracks) ?: return
        chosenByHand()
        connection.play(playable.map { it.toQueueTrack() }, Random.nextInt(playable.size), shuffle = true)
    }

    /** A track tapped in the list of all tracks: it plays, and the list goes on after it. */
    fun playFromLibrary(track: Track) {
        viewModelScope.launch {
            val following = library.tracksFrom(trackId = track.id, limit = PlayerConnection.MAX_QUEUE)
            play(following.ifEmpty { listOf(track) }, track)
        }
    }

    /** Something was chosen to play: a station or Flow that was still being fetched no longer matters. */
    private fun chosenByHand() {
        startJob?.cancel()
        mutableStarting.value = false
        flowMode.stop()
    }

    /**
     * Plays a podcast episode: from where the account stopped, or from [startAtSeconds]. The episode that
     * is already in the player is not started anew; it plays on, or pauses. Without a connection only an
     * episode that is on the device plays.
     */
    fun playEpisode(episode: Episode, startAtSeconds: Double? = null) {
        if (startAtSeconds == null && state.value.current?.episodeId == episode.id) return connection.togglePlay()
        if (connectivity.offline.value && offline.trackStates.value[SpokenIds.episode(episode.id)] != SavedState.DONE) {
            return notices.tell(R.string.offline_not_downloaded)
        }
        chosenByHand()
        if (startAtSeconds == null) connection.playEpisode(episode) else connection.playEpisode(episode, startAtSeconds)
    }

    /**
     * Plays an audiobook: from where the account stopped, or from [startAtSeconds] of the whole book (the
     * start of a chapter). Books are not kept on the device, so this needs a connection.
     */
    fun playBook(book: AudiobookDetail, startAtSeconds: Double? = null) {
        val current = state.value.current?.bookId == book.book.id
        if (current && startAtSeconds == null) return connection.togglePlay()
        if (connectivity.offline.value) return notices.tell(R.string.offline_needs_connection)
        if (current && startAtSeconds != null) {
            // The book is in the player already: going to the chapter does not load it again.
            connection.seekToWhole((startAtSeconds * 1000).toLong())
            if (!state.value.isPlaying && !state.value.isLoading) connection.togglePlay()
            return
        }
        chosenByHand()
        if (startAtSeconds == null) connection.playBook(book) else connection.playBook(book, startAtSeconds)
    }

    /** True, and said, while an episode or a book is in the player: music is not queued behind those. */
    private fun spokenInTheWay(): Boolean {
        if (!state.value.isSpoken) return false
        notices.tell(R.string.spoken_no_queue)
        return true
    }

    fun playNext(tracks: List<Track>) {
        if (spokenInTheWay()) return
        val playable = playableNow(tracks) ?: return
        val queued = state.value.queue.size
        if (queued >= PlayerConnection.MAX_QUEUE) return notices.tell(R.string.notice_queue_full)
        connection.playNext(playable.map { it.toQueueTrack() })
        if (queued > 0) notices.tell(R.string.notice_plays_next)
    }

    fun addToQueue(tracks: List<Track>) {
        if (spokenInTheWay()) return
        val playable = playableNow(tracks) ?: return
        val added = connection.addToQueue(playable.map { it.toQueueTrack() })
        notices.tell(if (added > 0) R.string.notice_added_to_queue else R.string.notice_queue_full)
    }

    fun removeFromQueue(index: Int) = connection.removeAt(index)

    fun moveInQueue(from: Int, to: Int) = connection.move(from, to)

    /** Takes away what comes after the track that is playing. */
    fun clearUpcoming() = connection.clearUpcoming()

    fun toggleLike(trackId: String) {
        val want = trackId !in liked.value
        viewModelScope.launch {
            val answer = likes.set(trackId, want)
            if (answer is Outcome.Failed) notices.failed(answer.failure)
        }
    }

    /** A radio station: tracks from the library in the order the server drew them. */
    fun startStation(station: Station) = start {
        when (val answer = listening.station(station)) {
            is Outcome.Ok -> {
                val playable = answer.value.filter { it.playable }
                if (playable.isEmpty()) {
                    notices.tell(R.string.station_nothing)
                } else {
                    flowMode.stop()
                    connection.play(playable.map { it.toQueueTrack() }, 0, shuffle = false)
                }
            }
            is Outcome.Failed -> notices.failed(answer.failure)
        }
    }

    /**
     * Flow: tracks that follow one another well, from [seed] or from what was played last. The playback
     * service keeps adding to it for as long as the queue is left alone.
     */
    fun startFlow(seed: Track? = null) = start {
        when (val answer = listening.flow(seedTrackId = seed?.id)) {
            is Outcome.Ok -> {
                val playable = answer.value.tracks.filter { it.playable }.distinctBy { it.id }.map { it.toQueueTrack() }
                if (playable.isEmpty()) {
                    notices.tell(R.string.flow_nothing)
                } else {
                    mutableFlowChoices.value = answer.value.feedback
                    flowMode.start(playable.map { it.id })
                    connection.play(playable, 0, shuffle = false)
                }
            }
            is Outcome.Failed -> notices.failed(answer.failure)
        }
    }

    /** A station and Flow are drawn by the server, track by track: without a connection that is said at once. */
    private fun start(what: suspend () -> Unit) {
        if (connectivity.offline.value) return notices.tell(R.string.offline_needs_connection)
        startJob?.cancel()
        startJob = viewModelScope.launch {
            mutableStarting.value = true
            try {
                what()
            } finally {
                mutableStarting.value = false
            }
        }
    }

    /** Tells Flow to choose more, or less, like this track. The same choice again takes it back. */
    fun flowFeedback(trackId: String, choice: FlowChoice) {
        val before = mutableFlowChoices.value[trackId]
        val wanted = choice.takeIf { it != before }
        mutableFlowChoices.update { if (wanted == null) it - trackId else it + (trackId to wanted) }
        viewModelScope.launch {
            val answer = listening.flowFeedback(trackId, wanted)
            if (answer is Outcome.Failed) {
                mutableFlowChoices.update { if (before == null) it - trackId else it + (trackId to before) }
                notices.failed(answer.failure)
            }
        }
    }

    fun lyrics(trackId: String): Flow<Loaded<Lyrics>> = listening.lyrics(trackId)

    fun sleepIn(minutes: Int) = sleepTimer.inMinutes(minutes)

    fun sleepAtEndOfTrack() = sleepTimer.atEndOfTrack()

    fun sleepAtEndOfChapter() = sleepTimer.atEndOfChapter()

    fun cancelSleep() = sleepTimer.cancel()

    fun sleepRemainingMillis(): Long? = sleepTimer.remainingMillis()

    private val onSpeaker: Boolean get() = cast.casting.value != null

    fun togglePlay() = if (onSpeaker) cast.toggle() else connection.togglePlay()

    fun next() = if (onSpeaker) cast.next() else connection.next()

    fun previous() = if (onSpeaker) cast.previous() else connection.previous()

    fun seekTo(positionMillis: Long) = if (onSpeaker) cast.seekTo(positionMillis / 1000.0) else connection.seekTo(positionMillis)

    /** The app is on screen ([on]) or not: a speaker is only followed while it is. */
    fun watchCast(on: Boolean, supported: Boolean = true) = cast.watch(on, supported)

    /** The sheet with the speakers opens. */
    fun openSpeakers() = cast.open()

    fun searchSpeakers() = cast.search()

    /** Hands the queue to [speaker], from where it is playing. */
    fun castTo(speaker: Speaker) = cast.castTo(speaker)

    fun stopCasting() = cast.stop()

    /** Ends the cast and goes on here, from where the speaker was. */
    fun playHere() = cast.takeBack()

    /** [level] from 0 to 1. */
    fun setSpeakerVolume(level: Double) = cast.volume(level)

    fun jumpTo(index: Int) = connection.jumpTo(index)

    fun toggleShuffle() = connection.toggleShuffle()

    fun cycleRepeat() = connection.cycleRepeat()

    fun positionMillis(): Long = cast.positionMillis() ?: connection.positionMillis()

    /** Ten seconds back in an episode or a book. */
    fun skipBack() = connection.skipBack()

    /** Thirty seconds forward in an episode or a book. */
    fun skipForward() = connection.skipForward()

    /** Where playback is in the whole book or episode; for music the place in the track. */
    fun wholePositionMillis(): Long = connection.wholePositionMillis()

    fun seekToWhole(positionMillis: Long) = connection.seekToWhole(positionMillis)

    fun toChapter(chapter: Chapter) = connection.seekToWhole((chapter.startSeconds * 1000).toLong())

    fun nextChapter() = connection.nextChapter()

    fun previousChapter() = connection.previousChapter()

    /** Sets how fast episodes are listened to while one plays, and how fast books while a book does. Music has no speed. */
    fun setSpeed(speed: Float) {
        val kind = state.value.kind
        viewModelScope.launch {
            when (kind) {
                MediaKind.Episode -> settings.setPodcastSpeed(speed)
                MediaKind.BookFile -> settings.setBookSpeed(speed)
                MediaKind.Music -> Unit
            }
        }
    }
}

/**
 * [own], the state of this device's player, as the screens show it while a speaker plays: the speaker's
 * track when the queue here has it, whether the speaker plays, and the length and the buttons that go
 * with it.
 */
internal fun Casting.over(own: PlayerState): PlayerState {
    val track = status.track
    val at = track?.let { playing -> own.queue.indices.filter { own.queue[it].id == playing.id }.minByOrNull { abs(it - own.index) } }
    return own.copy(
        index = at ?: own.index,
        isPlaying = status.sounding,
        isLoading = status.state == CastState.Connecting || status.state == CastState.Buffering,
        durationMillis = track?.let { (it.durationSeconds * 1000).toLong() }?.takeIf { it > 0 } ?: own.durationMillis,
        hasPrevious = true,
        hasNext = status.hasNext,
        failed = false,
    )
}
