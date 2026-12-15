package io.github.oxygengs.kimahub.cast

import androidx.annotation.StringRes
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Cast
import io.github.oxygengs.kimahub.core.data.CastAnswer
import io.github.oxygengs.kimahub.core.data.CastCommand
import io.github.oxygengs.kimahub.core.data.CastReading
import io.github.oxygengs.kimahub.core.model.CastRefusal
import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.core.model.CastStatus
import io.github.oxygengs.kimahub.core.model.Speaker
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import io.github.oxygengs.kimahub.player.CastVolumeStep
import io.github.oxygengs.kimahub.player.ListenClock
import io.github.oxygengs.kimahub.player.Listened
import io.github.oxygengs.kimahub.player.MediaKind
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.Playing
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.player.Repeat
import io.github.oxygengs.kimahub.ui.common.Notices
import kotlin.coroutines.CoroutineContext
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.random.Random
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * What casting asks of this device's own player. Casting does its work off the main thread, and the
 * player may only be touched on it: what touches the player suspends, and sees to the thread itself.
 */
interface PhonePlayer {
    val state: StateFlow<PlayerState>

    suspend fun positionMillis(): Long

    suspend fun pause()

    /** See [PlayerConnection.moveTo]: the place of the entry in the queue, or null when it has none. */
    suspend fun moveTo(trackId: String, positionMillis: Long, play: Boolean): Int?

    /** Plays [track] alone, from [positionMillis]: what a speaker played that the queue here does not have. */
    suspend fun playAlone(track: QueueTrack, positionMillis: Long)
}

/**
 * The player of the screens. It is a media controller, which throws when it is asked anything on
 * another thread than the one it was made on, the main thread: every call goes there.
 *
 * While a speaker plays, the media session shows the speaker, and so does the controller: "playing"
 * there is the speaker's. Whether this device's own player was started is what [itself] says, which
 * hears it from the player in the service.
 */
class ConnectedPhonePlayer(
    private val connection: PlayerConnection,
    itself: StateFlow<Playing>,
    scope: CoroutineScope,
    private val playerThread: CoroutineContext = Dispatchers.Main.immediate,
) : PhonePlayer {
    override val state: StateFlow<PlayerState> = combine(connection.state, itself) { seen, own -> seen.itself(own) }
        .stateIn(scope, SharingStarted.Eagerly, connection.state.value.itself(itself.value))

    private fun PlayerState.itself(own: Playing) = if (isPlaying && !own.isPlaying) copy(isPlaying = false) else this

    override suspend fun positionMillis(): Long = withContext(playerThread) { connection.positionMillis() }

    override suspend fun pause() = withContext(playerThread) { connection.pause() }

    override suspend fun moveTo(trackId: String, positionMillis: Long, play: Boolean): Int? =
        withContext(playerThread) { connection.moveTo(trackId, positionMillis, play) }

    override suspend fun playAlone(track: QueueTrack, positionMillis: Long) =
        withContext(playerThread) { connection.play(listOf(track), startPositionMillis = positionMillis) }
}

/** A speaker is playing for the account. [heardAtMillis] is when [status] was read, on the controller's clock. */
data class Casting(
    val speakerId: String,
    val speakerName: String,
    val status: CastStatus,
    val heardAtMillis: Long,
    /** The server has not answered since: the speaker may still play, and what is shown may be old. */
    val serverSilent: Boolean = false,
)

/** The speakers, as the sheet shows them. */
sealed interface SpeakerList {
    /** The server is looking on the network, which takes seconds. [known] is what the last look found. */
    data class Searching(val known: List<Speaker> = emptyList()) : SpeakerList

    data class Found(val speakers: List<Speaker>) : SpeakerList

    /** The list could not be read. */
    data object Failed : SpeakerList
}

/**
 * Playing on a speaker or a TV, as this device steers it. The server plays; this passes on what the
 * listener asks, follows what the speaker does, and sees to it that the device does not play as well.
 *
 * - The status is asked every two seconds while a speaker plays for the account and the app is on
 *   screen, every ten seconds while it is not (the notification and the lock screen show the speaker
 *   too), less often while the server does not answer, and once when the app comes on screen.
 * - This device is the speaker's remote when it handed the queue over itself, or when it finds a cast
 *   that was started elsewhere (the web app) while its own player is silent. A device that is playing
 *   for itself is left alone by a cast somebody else started.
 * - As the remote, this device's own player is paused and follows the speaker from track to track, so
 *   that the lock screen, the widget and the queue the account's devices share name what is heard.
 *   When it is started all the same (a headset's button, another album picked in the app), that goes
 *   to the speaker: the button as play or pause, the album as a new queue. An episode or a book cannot
 *   be cast: starting one ends the cast.
 * - When the cast ends, this device's player is where the speaker was, so that "play" goes on from
 *   there; [takeBack] also presses it.
 * - What the speaker played is told to the server as plays, as for what this device plays itself.
 * - With a server that can ([followsQueue]), shuffle, repeat and a change to the queue here go to the
 *   speaker while it plays, and the track it is on plays on.
 */
class CastController(
    private val cast: Cast,
    private val phone: PhonePlayer,
    private val notices: Notices,
    private val scope: CoroutineScope,
    private val clock: () -> Long,
    /** This device's own address on the Wi-Fi, when it is on one. */
    private val near: () -> String? = { null },
    private val reportPlay: suspend (Listened, endedAtWallMillis: Long) -> Unit = { _, _ -> },
    private val wallClock: () -> Long = System::currentTimeMillis,
    private val random: Random = Random.Default,
    private val pollMillis: Long = POLL_MILLIS,
    private val volumeSettleMillis: Long = VOLUME_SETTLE_MILLIS,
    /** How long a volume that was set goes on counting while the speaker still says another. */
    private val volumeHoldMillis: Long = VOLUME_HOLD_MILLIS,
    /** What one press of a volume key changes, in hundredths of the whole: the person's own choice. */
    private val volumeStep: () -> Int = { CastVolumeStep.DEFAULT },
    /** The server can give a speaker that plays another queue and a way to repeat: contract level 6. */
    private val followsQueue: () -> Boolean = { false },
    private val queueSettleMillis: Long = QUEUE_SETTLE_MILLIS,
) : SessionCleanup {
    private val silent = MutableStateFlow(false)
    private val mutableCasting = MutableStateFlow<Casting?>(null)

    /** What a speaker plays for the account; null when none does. */
    val casting: StateFlow<Casting?> = mutableCasting.asStateFlow()

    /** Where the speaker is in its track now, moved on by the clock since it last said; null when none plays. */
    fun positionMillis(): Long? = mutableCasting.value?.let { (it.status.positionAfter(clock() - it.heardAtMillis) * 1000).toLong() }

    private val mutableSpeakers = MutableStateFlow<SpeakerList?>(null)

    /** Null until the list was asked for. */
    val speakers: StateFlow<SpeakerList?> = mutableSpeakers.asStateFlow()

    private val mutableStarting = MutableStateFlow<String?>(null)

    /** The id of the speaker that is being reached, which takes up to half a minute. */
    val starting: StateFlow<String?> = mutableStarting.asStateFlow()

    private val mutableMessage = MutableStateFlow<Int?>(null)

    /** Why what was last asked of a speaker did not happen, for where the speaker is shown. */
    val message: StateFlow<Int?> = mutableMessage.asStateFlow()

    private val watching = MutableStateFlow(false)

    /** True while this device is the remote of what is being cast. */
    private val engaged = MutableStateFlow(false)

    /** True while this device is handing its queue to a speaker: the cast that follows is its own. */
    @Volatile
    private var handing = false

    /** One answer is dealt with at a time, in the order the answers came. */
    private val turns = Mutex()
    @Volatile
    private var last: CastReading? = null

    /** One start of this device's own player is dealt with at a time. */
    private val phoneTurns = Mutex()
    private val listened = ListenClock()

    /** The queue of this device and the place in it when the speaker was last given it. */
    @Volatile
    private var handed: Handed? = null

    /** True while this device ends the cast itself: no word about it then. */
    private var ending = false
    private var stoppingFinished = false
    private var searchJob: Job? = null
    private var volumeJob: Job? = null

    /** Which asking of a volume is the last one, and the level it asks for until the speaker has it. */
    @Volatile
    private var volumeAsking: Any? = null
    @Volatile
    private var wantedVolume: Double? = null

    private data class Handed(val ids: List<String>, val index: Int)

    /**
     * What the speaker was last given of the queue here: the queue as it was then, whether it was
     * shuffled, how it repeats, and [order], the order the speaker plays it in when that was drawn here.
     */
    private data class Given(val queue: List<String>, val shuffle: Boolean, val repeat: Repeat, val order: List<String>?)

    @Volatile
    private var given: Given? = null

    private val Repeat.wire: String
        get() = when (this) {
            Repeat.Off -> "off"
            Repeat.All -> "all"
            Repeat.One -> "one"
        }

    private fun PlayerState.handed() = Handed(queue.map { it.id }, index)

    init {
        scope.launch {
            combine(cast.reading, silent, engaged) { reading, quiet, remote -> if (remote) reading?.toCasting(quiet) else null }.collect { mutableCasting.value = it }
        }
        scope.launch {
            combine(watching, cast.reading.map { it?.status?.active == true }.distinctUntilChanged(), engaged) { on, active, remote -> if (active && remote) on else null }
                .distinctUntilChanged()
                .collectLatest { looking -> if (looking != null) poll(if (looking) pollMillis else pollMillis * UNSEEN_POLL_FACTOR) else stoppedFollowing() }
        }
        scope.launch {
            // Dealt with apart from this watch: while the speaker is being told, the next press is not missed.
            phone.state.map { it.isPlaying }.distinctUntilChanged().collect { playing -> if (playing) scope.launch { phoneTurns.withLock { phoneStarted() } } }
        }
        scope.launch {
            // A queue that is being changed track by track goes to the speaker once, as it is at the end.
            phone.state.map { Triple(it.queue.map { track -> track.id }, it.shuffle, it.repeat) }.distinctUntilChanged().collectLatest {
                delay(queueSettleMillis)
                // Once the speaker is being told, the next change waits its turn: what the speaker was given is not forgotten half-way.
                withContext(NonCancellable) { phoneTurns.withLock { queueChanged() } }
            }
        }
    }

    private fun CastReading.toCasting(quiet: Boolean): Casting? {
        val id = status.speakerId ?: return null
        if (!status.active) return null
        return Casting(id, status.speakerName.orEmpty(), status, atMillis, quiet)
    }

    private suspend fun poll(every: Long) {
        var wait = every
        while (true) {
            delay(wait)
            // Asked apart from this loop: the answer that ends the loop ("nothing is cast any more") is
            // still taken in to its end.
            val asking = scope.async { heard(cast.refresh()) }
            val answer = asking.await()
            // A server that does not answer is asked less and less often, and at once again when it does.
            wait = if (answer is CastAnswer.Failed) (wait * 2).coerceAtMost(every * SLOWEST_POLL_FACTOR) else every
        }
    }

    /** Nothing is cast, or not with this device as the remote: what a speaker plays from here on is not counted as heard. */
    private suspend fun stoppedFollowing() = turns.withLock {
        val status = last?.status ?: return@withLock
        if (status.active && engaged.value) listened.onPlayingChanged(false, status.track?.id, clock())
    }

    /**
     * The app came on screen ([on]) or left it. On screen, the server is asked once what is being cast:
     * the web app or another device may have started or stopped something.
     */
    fun watch(on: Boolean, supported: Boolean = true) {
        watching.value = on && supported
        if (on && supported) scope.launch { heard(cast.refresh()) }
    }

    /** The sheet with the speakers opens: what is cast is asked once, and the speakers are listed. */
    fun open() {
        mutableMessage.value = null
        scope.launch { heard(cast.refresh()) }
        search(again = false)
    }

    /** Lists the speakers; [again] makes the server look on the network anew. */
    fun search(again: Boolean = true) {
        searchJob?.cancel()
        searchJob = scope.launch {
            val known = (mutableSpeakers.value as? SpeakerList.Found)?.speakers ?: (mutableSpeakers.value as? SpeakerList.Searching)?.known.orEmpty()
            mutableSpeakers.value = SpeakerList.Searching(known)
            mutableSpeakers.value = when (val answer = cast.speakers(refresh = again, near = near())) {
                is Outcome.Ok -> SpeakerList.Found(answer.value)
                is Outcome.Failed -> SpeakerList.Failed
            }
        }
    }

    /**
     * Hands the queue of this device to [speaker], from where it is playing. While another speaker plays,
     * that is from where that speaker is; the speaker that plays already is left alone.
     */
    fun castTo(speaker: Speaker) {
        if (mutableStarting.value != null) return
        val playing = mutableCasting.value
        if (playing?.speakerId == speaker.id) return
        mutableMessage.value = null
        mutableStarting.value = speaker.id
        scope.launch {
            try {
                val seconds = (positionMillis() ?: phone.positionMillis()) / 1000.0
                handOver(speaker.id, seconds, inSheet = true, from = playing?.status?.track?.id)
            } finally {
                mutableStarting.value = null
            }
        }
    }

    /**
     * The tracks to play on a speaker and the place to start at. For a server that follows the queue,
     * that is the whole queue, so that it can repeat and "previous" reaches what came before; for an
     * older one, the queue from the track that plays on. While it is shuffled, it is the track that
     * plays followed by all the others in an order drawn here (the order this device would play them in
     * is the player's own). [from] is the track another speaker is on, to go on from when the queue here
     * has it. Null for an episode, a book or an empty queue.
     */
    private fun PlayerState.forSpeaker(from: String?, whole: Boolean): Pair<List<String>, Int>? {
        val current = current ?: return null
        if (isSpoken || current.kind != MediaKind.Music) return null
        val at = from?.let { id -> queue.indices.filter { queue[it].id == id }.minByOrNull { abs(it - index) } } ?: index
        if (shuffle) return (listOf(queue[at].id) + queue.filterIndexed { place, _ -> place != at }.map { it.id }.shuffled(random)) to 0
        return if (whole) queue.map { it.id } to at else queue.drop(at).map { it.id } to 0
    }

    private suspend fun handOver(speakerId: String, positionSeconds: Double, inSheet: Boolean, from: String? = null): Boolean {
        val state = phone.state.value
        val follows = followsQueue()
        val (ids, start) = state.forSpeaker(from, whole = follows) ?: run {
            say(R.string.cast_not_started, inSheet)
            return false
        }
        handing = true
        val answer = try {
            heard(cast.play(speakerId, ids, start, positionSeconds, repeat = state.repeat.wire.takeIf { follows }))
        } finally {
            handing = false
        }
        return when (answer) {
            is CastAnswer.Done -> {
                handed = state.handed()
                given = Given(state.queue.map { it.id }, state.shuffle, state.repeat, ids.takeIf { state.shuffle })
                phone.pause()
                true
            }
            is CastAnswer.Refused -> {
                say(answer.why.words(starting = true), inSheet)
                // The list this speaker was picked from is too old: it is read again.
                if (answer.why == CastRefusal.SpeakerGone) search(again = true)
                false
            }
            is CastAnswer.Failed -> {
                say(answer.failure.words(starting = true), inSheet)
                false
            }
        }
    }

    /** Play or pause on the speaker. */
    fun toggle() = command { status -> if (status.sounding) CastCommand.Pause else CastCommand.Play }

    /** A play or a pause that says which it is: a button on a headset or in a car. */
    fun play() = command { CastCommand.Play }

    fun pause() = command { CastCommand.Pause }

    fun next() = command { CastCommand.Next }

    fun previous() = command { CastCommand.Previous }

    private fun command(which: (CastStatus) -> CastCommand) {
        val status = mutableCasting.value?.status ?: return
        scope.launch { told(heard(cast.command(which(status))), inSheet = false) }
    }

    fun seekTo(positionSeconds: Double) {
        if (mutableCasting.value == null) return
        scope.launch { told(heard(cast.seekTo(positionSeconds)), inSheet = false) }
    }

    /** [level] from 0 to 1. A finger that moves sends its last place, not every place on the way. */
    fun volume(level: Double) {
        if (mutableCasting.value == null) return
        val wanted = level.coerceIn(0.0, 1.0)
        wantedVolume = wanted
        volumeJob?.cancel()
        val asking = Any()
        volumeAsking = asking
        volumeJob = scope.launch {
            try {
                delay(volumeSettleMillis)
                val answer = heard(cast.volume(wanted))
                told(answer, inSheet = true)
                if (answer is CastAnswer.Done) {
                    // A speaker can take a moment to say its new volume, and away from the app it is asked
                    // only now and then. Until it says it, what was set goes on counting: the volume panel
                    // does not jump back, and the next press of a key goes on from here, not from the old level.
                    var waited = 0L
                    while (waited < volumeHoldMillis && !speakerSays(wanted)) {
                        delay(volumeHoldMillis / VOLUME_HOLD_ASKS)
                        waited += volumeHoldMillis / VOLUME_HOLD_ASKS
                        heard(cast.refresh())
                    }
                }
            } finally {
                // The speaker has it, or will not: from here on its own word counts again.
                if (volumeAsking === asking) wantedVolume = null
            }
            // Whoever shows the volume hears the speaker's own word now, when that is another.
            if (!speakerSays(wanted)) heard(cast.refresh())
        }
    }

    private fun speakerSays(level: Double): Boolean {
        val said = mutableCasting.value?.status?.volume ?: return true
        return abs(said - level) < VOLUME_SAME
    }

    /** The speaker's volume from 0 to 1, or what it is being set to; null when none plays or it has not said. */
    fun volumeLevel(): Double? {
        val status = mutableCasting.value?.status ?: return null
        return wantedVolume ?: status.volume
    }

    /**
     * A volume key was pressed: [steps] up, or down when negative, from where the volume is or is being
     * set to, so that a key that is held goes on from press to press. Answers the level that is asked
     * for; null when there is no volume to set.
     */
    fun stepVolume(steps: Int): Double? {
        val from = volumeLevel() ?: return null
        val to = (((from * 100).roundToInt() + steps * volumeStep()) / 100.0).coerceIn(0.0, 1.0)
        volume(to)
        return to
    }

    /** Says why a command did nothing. */
    private fun told(answer: CastAnswer, inSheet: Boolean) {
        when (answer) {
            is CastAnswer.Done -> mutableMessage.value = null
            // Nothing is cast any more: that was said when the answer was heard.
            is CastAnswer.Refused -> if (answer.why != CastRefusal.NotCasting) say(answer.why.words(starting = false), inSheet)
            is CastAnswer.Failed -> say(answer.failure.words(starting = false), inSheet)
        }
    }

    /** Ends the cast. This device's player is left where the speaker was, paused. */
    fun stop() {
        mutableMessage.value = null
        scope.launch { end(play = false) }
    }

    /** Ends the cast and goes on here, from where the speaker was. */
    fun takeBack() {
        mutableMessage.value = null
        scope.launch { end(play = true) }
    }

    private suspend fun end(play: Boolean, settle: Boolean = true) {
        var place = turns.withLock {
            ending = true
            last?.takeIf { it.status.active }
        }
        try {
            if (place == null) return
            if (play) {
                // Pausing first makes the speaker say exactly where it is, and nothing is heard twice.
                when (val paused = cast.command(CastCommand.Pause)) {
                    is CastAnswer.Done -> place = heardQuietly(paused)?.takeIf { it.status.track != null } ?: place
                    is CastAnswer.Refused -> heardQuietly(paused)
                    is CastAnswer.Failed -> {
                        say(paused.failure.words(starting = false), inSheet = true)
                        return
                    }
                }
            }
            val stopped = cast.stop()
            heardQuietly(stopped)
            if (stopped is CastAnswer.Failed) {
                say(stopped.failure.words(starting = false), inSheet = true)
                return
            }
            if (settle) settle(place, play)
        } finally {
            turns.withLock { ending = false }
        }
    }

    /**
     * Puts this device's player where the speaker was at [place]. A track the queue here does not have
     * (the web app handed the speaker another queue) is played by itself when the music is taken back,
     * so that it does not simply stop; otherwise the queue here is left as it is.
     */
    private suspend fun settle(place: CastReading, play: Boolean) {
        val track = place.status.track ?: return
        val seconds = if (play) place.status.positionSeconds else place.status.positionAfter(clock() - place.atMillis)
        val millis = (seconds * 1000).toLong()
        if (phone.moveTo(track.id, millis, play) != null || !play) return
        phone.playAlone(
            QueueTrack(id = track.id, title = track.title, artistName = track.artist, albumTitle = track.album, coverArt = track.cover, durationSeconds = track.durationSeconds.toInt()),
            millis,
        )
    }

    /** This device's own player was started while a speaker plays. */
    private suspend fun phoneStarted() {
        val status = turns.withLock { if (ending || !engaged.value) null else last?.status?.takeIf { it.active } } ?: return
        val speakerId = status.speakerId ?: return
        val state = phone.state.value
        // Dealt with already, by the press before this one.
        if (!state.isPlaying) return
        if (state.isSpoken) {
            // An episode or a book cannot be cast. It plays here, and the speaker stops.
            turns.withLock { ending = true }
            try {
                heardQuietly(cast.stop())
            } finally {
                turns.withLock { ending = false }
            }
            return
        }
        phone.pause()
        if (state.handed() == handed) {
            // Nothing else was picked: it was a play button outside the app, and it is the speaker's.
            told(heard(cast.command(if (status.sounding) CastCommand.Pause else CastCommand.Play)), inSheet = false)
        } else {
            handOver(speakerId, positionSeconds = 0.0, inSheet = false)
        }
    }

    /**
     * The queue here, its shuffle or its repeat changed while a speaker plays and this device is silent:
     * the speaker is given what follows the track it is on, which plays on. A queue that was started
     * here instead is [phoneStarted]'s.
     */
    private suspend fun queueChanged() {
        if (!followsQueue()) return
        val status = turns.withLock { if (ending || handing || !engaged.value) null else last?.status?.takeIf { it.active } } ?: return
        val playing = status.track?.id ?: return
        val before = given ?: return
        val state = phone.state.value
        if (state.isPlaying || state.isSpoken || state.queue.isEmpty()) return
        val queue = state.queue.map { it.id }
        val sameTracks = queue == before.queue && state.shuffle == before.shuffle
        if (sameTracks && state.repeat == before.repeat) return
        val order = if (sameTracks) null else state.orderFor(playing, before)
        val answer = heard(cast.queue(order, state.repeat.wire.takeIf { state.repeat != before.repeat }, keep = order?.indexOf(playing)?.coerceAtLeast(0) ?: 0))
        if (answer is CastAnswer.Done) {
            given = Given(queue, state.shuffle, state.repeat, if (sameTracks) before.order else order.takeIf { state.shuffle })
            // A play button outside the app is still the speaker's, and not this queue anew.
            handed = phone.state.value.handed()
        }
        told(answer, inSheet = false)
    }

    /**
     * The order the speaker plays the queue in from here on, with [playing] in it. Not shuffled, that
     * is the queue. Shuffled, the order the speaker has is kept: tracks that left the queue leave it,
     * tracks that were put right after the one this device is on play next, and other new ones last.
     * A queue that was not shuffled before is drawn anew, after the track that plays.
     */
    private fun PlayerState.orderFor(playing: String, before: Given): List<String> {
        val ids = queue.map { it.id }
        if (!shuffle) return ids
        val known = before.order?.takeIf { before.shuffle }
            ?: return listOf(playing) + (ids - playing).shuffled(random)
        val had = known.toSet()
        val kept = known.filter { it in ids }
        val next = ids.drop(index + 1).takeWhile { it !in had }
        val last = ids.filter { it !in had && it !in next }
        val at = kept.indexOf(playing)
        return if (at < 0) listOf(playing) + next + kept + last else kept.take(at + 1) + next + kept.drop(at + 1) + last
    }

    private suspend fun heardQuietly(answer: CastAnswer): CastReading? {
        heard(answer)
        return when (answer) {
            is CastAnswer.Done -> CastReading(answer.status, clock())
            else -> null
        }
    }

    /**
     * Takes in what the server said: whether this device is the remote of what is cast, what was heard of
     * the tracks, where the speaker is in the queue, and a cast that ended.
     *
     * What is being cast is read from the repository, not from [answer]: answers can arrive in another
     * order than the server gave them (the question of a moment ago after the answer to "play"), and the
     * repository keeps the newest only.
     */
    private suspend fun heard(answer: CastAnswer): CastAnswer {
        var over: CastReading? = null
        var finished = false
        var clearSentence = false
        turns.withLock {
            // Only a server that cannot be reached is "silent"; one that answers, even with a refusal, is there.
            silent.value = answer is CastAnswer.Failed && last?.status?.active == true
            val reading = cast.reading.value ?: return@withLock
            val before = last
            val status = reading.status
            last = reading

            val wasRemote = engaged.value
            val own = handing
            val remote = when {
                !status.active -> false
                wasRemote -> true
                // A cast somebody else started is taken up as its remote only by a device that is silent.
                else -> own || !phone.state.value.isPlaying
            }
            engaged.value = remote

            // Not heard from for a long while (the device slept): what sounded meanwhile is not known, and not counted.
            if (wasRemote && before != null && reading.atMillis - before.atMillis > UNHEARD_MILLIS) listened.onPlayingChanged(false, before.status.track?.id, before.atMillis)
            if (wasRemote || remote) count(before?.status?.takeIf { wasRemote }, status, reading.atMillis)
            if (remote && !own && !ending) follow(before?.status?.takeIf { wasRemote }, status)
            // While this device hands the speaker another queue, an older server stops the speaker first and
            // says for a moment that nothing is cast: that is not the cast ending.
            if (wasRemote && !remote && !ending && !own) {
                over = before
                clearSentence = status.endedBySpeaker
                notices.tell(if (status.endedBySpeaker) R.string.cast_ended_on_speaker else R.string.cast_ended)
            }
            if (!remote) {
                handed = null
                given = null
                stoppingFinished = false
            }
            if (remote && status.finished && !stoppingFinished && !ending) {
                stoppingFinished = true
                finished = true
            }
        }
        // Ended elsewhere: on the speaker, from the web app, by a server that started anew.
        over?.let { settle(it, play = false) }
        // The server keeps the speaker's last word until it is told to stop: said once, it can go.
        if (clearSentence) scope.launch { heard(cast.stop()) }
        // The speaker played the queue to its end and waits for nothing: the cast is over.
        if (finished) scope.launch { end(play = false, settle = false) }
        return answer
    }

    /**
     * The speaker is on another track than before, or this device has just become its remote: the
     * player here goes to that track, paused, when its queue has it. A play button outside the app is
     * then still the speaker's, and not a new queue.
     */
    private suspend fun follow(before: CastStatus?, now: CastStatus) {
        val track = now.track?.id ?: return
        // A queue that was played to its end is not gone back into.
        if (now.finished || (before?.active == true && before.track?.id == track)) return
        val state = phone.state.value
        // Already there: its place in the track is kept for when the cast ends.
        // Something the queue here does not have (the web app's own queue) leaves the player as it is.
        val index = when {
            state.current?.id == track -> state.index
            state.queue.none { it.id == track } -> null
            else -> phone.moveTo(track, 0, play = false)
        }
        handed = Handed(state.queue.map { it.id }, index ?: state.index)
        // A cast this device did not start itself, of a queue it has: what changes here from now on goes to the speaker.
        if (given == null && index != null) given = Given(state.queue.map { it.id }, state.shuffle, state.repeat, order = null)
    }

    /** Counts what the speaker played, and tells the server when a track is done with. */
    private fun count(before: CastStatus?, now: CastStatus, at: Long) {
        val playing = now.active && now.state == CastState.Playing
        val track = now.track?.id?.takeIf { now.active }
        val done = when {
            track == null -> listened.onStopped(at)
            before?.active != true || before.track?.id != track -> listened.onTrackChanged(track, playing, at)
            else -> {
                listened.onPlayingChanged(playing, track, at)
                null
            }
        } ?: return
        val endedAt = wallClock()
        scope.launch { reportPlay(done, endedAt) }
    }

    /**
     * Says why something did not happen: where the speaker is shown (the sheet, the player), and, when it
     * was not asked in the sheet, also at the bottom of whatever page is open.
     */
    private fun say(@StringRes text: Int, inSheet: Boolean) {
        mutableMessage.value = text
        if (!inSheet) notices.tell(text)
    }

    @StringRes
    private fun CastRefusal.words(starting: Boolean): Int = when (this) {
        CastRefusal.SpeakerGone -> R.string.cast_speaker_gone
        CastRefusal.NothingCastable -> R.string.cast_nothing_castable
        CastRefusal.SpeakerRefused -> R.string.cast_speaker_refused
        CastRefusal.SpeakerUnreachable -> R.string.cast_speaker_unreachable
        CastRefusal.CommandFailed -> R.string.cast_no_answer
        CastRefusal.NotCasting -> R.string.cast_ended
        CastRefusal.Other -> if (starting) R.string.cast_not_started else R.string.notice_failed
    }

    @StringRes
    private fun Failure.words(starting: Boolean): Int = when {
        this is Failure.Unreachable -> R.string.notice_unreachable
        starting -> R.string.cast_not_started
        else -> R.string.notice_failed
    }

    /** The device was unlinked. */
    override suspend fun clear() {
        searchJob?.cancel()
        volumeJob?.cancel()
        wantedVolume = null
        turns.withLock {
            last = null
            engaged.value = false
            handed = null
            given = null
            stoppingFinished = false
            listened.onStopped(clock())
        }
        silent.value = false
        mutableSpeakers.value = null
        mutableMessage.value = null
        mutableStarting.value = null
    }

    companion object {
        /** How often the server is asked what the speaker does: there are no events for it. */
        const val POLL_MILLIS = 2_000L

        /** While the server does not answer it is asked less and less often, down to every sixteen seconds. */
        const val SLOWEST_POLL_FACTOR = 8

        /** While the app is not on screen the speaker is still followed, for the notification and the lock screen, five times less often. */
        const val UNSEEN_POLL_FACTOR = 5

        /** Longer than this without an answer, and what the speaker did meanwhile is not counted as heard. */
        const val UNHEARD_MILLIS = 60_000L
        const val VOLUME_SETTLE_MILLIS = 250L
        const val VOLUME_HOLD_MILLIS = 3_000L
        const val VOLUME_HOLD_ASKS = 4

        /** Volumes closer together than this are one volume: half a hundredth. */
        const val VOLUME_SAME = 0.005

        /** How long the queue has to be left alone before the speaker is given it. */
        const val QUEUE_SETTLE_MILLIS = 400L
    }
}
