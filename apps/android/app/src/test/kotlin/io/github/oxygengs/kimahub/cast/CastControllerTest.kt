package io.github.oxygengs.kimahub.cast

import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.data.Cast
import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.core.model.Speaker
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.player.Listened
import io.github.oxygengs.kimahub.player.MediaKind
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.player.Repeat
import io.github.oxygengs.kimahub.ui.common.Notices
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.random.Random
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * This device as the remote of a speaker: handing over the queue, following what the speaker does,
 * keeping the device's own player quiet meanwhile, and what happens when the cast ends, here or elsewhere.
 */
class CastControllerTest {
    private val kima = FakeServer()
    private val api = testConnections().open(kima.address, key = { "the-key" }).api
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val notices = Notices()
    private val told = CopyOnWriteArrayList<Int>()
    private val reported = CopyOnWriteArrayList<Listened>()
    private val phone = FakePhone()

    @Volatile
    private var now = 0L

    /** What the person chose for one press of a volume key, in hundredths. */
    @Volatile
    private var volumeStep = 5

    /** What the stand-in server says is being cast. */
    @Volatile
    private var casting: String = nothing()

    /** Whether the stand-in server is of contract level 6, which lets a cast follow the queue. */
    @Volatile
    private var follows = false

    private val cast = Cast({ api }, { "http://192.168.1.10:3030" }, { now })
    private val controller by lazy {
        CastController(
            cast = cast, phone = phone, notices = notices, scope = scope, clock = { now }, near = { "192.168.1.10" },
            reportPlay = { listened, _ -> reported += listened }, random = Random(7), pollMillis = 40, volumeSettleMillis = 60, volumeHoldMillis = 600, volumeStep = { volumeStep },
            followsQueue = { follows }, queueSettleMillis = 30,
        )
    }

    private val kitchen = Speaker("contract-speaker-1", "Kitchen", added = true)
    private val queue = listOf("t1", "t2", "t3").map { QueueTrack(id = it, title = "Song $it", artistName = "Artist") }

    init {
        scope.launch(start = CoroutineStart.UNDISPATCHED) { notices.messages.collect { told += it.text } }
        kima.on("GET", "/api/cast/status") { json(200, casting) }
        kima.on("POST", "/api/cast/stop") {
            casting = nothing()
            json(200, casting)
        }
        kima.fixture("GET", "/api/cast/devices", "cast.devices")
        phone.state.value = PlayerState(connected = true, queue = queue, index = 1, isPlaying = true, durationMillis = 200_000)
        phone.position = 42_500
    }

    @After
    fun close() {
        scope.cancel()
        kima.close()
    }

    private class FakePhone : PhonePlayer {
        override val state = MutableStateFlow(PlayerState())

        @Volatile
        var position = 0L
        val pauses = AtomicInteger()
        val moves = CopyOnWriteArrayList<Triple<String, Long, Boolean>>()

        override suspend fun positionMillis() = position

        override suspend fun pause() {
            pauses.incrementAndGet()
            state.update { it.copy(isPlaying = false) }
        }

        override suspend fun moveTo(trackId: String, positionMillis: Long, play: Boolean): Int? {
            val index = state.value.queue.indexOfFirst { it.id == trackId }
            if (index < 0) return null
            moves += Triple(trackId, positionMillis, play)
            position = positionMillis
            state.update { it.copy(index = index, isPlaying = play || it.isPlaying) }
            return index
        }

        val alone = CopyOnWriteArrayList<Pair<QueueTrack, Long>>()

        override suspend fun playAlone(track: QueueTrack, positionMillis: Long) {
            alone += track to positionMillis
            position = positionMillis
            state.value = PlayerState(connected = true, queue = listOf(track), index = 0, isPlaying = true)
        }

        /** A play button outside the app: a headset, the notification. */
        fun pressPlay() = state.update { it.copy(isPlaying = true) }
    }

    private fun nothing(error: String? = null) =
        """{"active":false,"device":null,"state":"ENDED","index":0,"queueLength":0,"track":null,"position":0,"volume":null,"muted":false,"error":${error?.let { "\"$it\"" }}}"""

    private fun playing(track: String = "t2", state: String = "PLAYING", position: Double = 42.5, index: Int = 1, length: Int = 3, speaker: String = "Kitchen") =
        """{"active":true,"device":{"id":"contract-speaker-1","name":"$speaker"},"state":"$state","index":$index,"queueLength":$length,""" +
            """"track":{"id":"$track","title":"Song $track","artist":"Artist","album":"Album","duration":200,"coverUrl":null},"position":$position,"volume":0.4,"muted":false,"error":null}"""

    /** The server plays on the speaker what it is asked to, from the track and the place it is given. */
    private fun speakerAccepts() {
        kima.on("POST", "/api/cast/play") { request ->
            val body = KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject
            val ids = body.getValue("trackIds").jsonArray.map { it.jsonPrimitive.content }
            val start = body.getValue("startIndex").jsonPrimitive.content.toInt()
            casting = playing(track = ids[start], state = "BUFFERING", position = body.getValue("position").jsonPrimitive.content.toDouble(), index = start, length = ids.size)
            json(200, casting)
        }
        kima.on("POST", "/api/cast/control") { request ->
            val body = KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject
            val current = KimaJson.parseToJsonElement(casting).jsonObject
            if (current.getValue("active").jsonPrimitive.content == "true") {
                when (body.getValue("action").jsonPrimitive.content) {
                    "pause" -> casting = casting.replace(Regex("\"state\":\"[A-Z]+\""), "\"state\":\"PAUSED\"")
                    "play" -> casting = casting.replace(Regex("\"state\":\"[A-Z]+\""), "\"state\":\"PLAYING\"")
                }
                json(200, casting)
            } else {
                json(409, """{"error":"Nothing is being cast","code":"CAST_NOT_ACTIVE","status":$casting}""")
            }
        }
    }

    private fun await(what: String, condition: () -> Boolean) {
        val until = System.nanoTime() + 10_000_000_000L
        while (!condition()) {
            if (System.nanoTime() > until) throw AssertionError("$what did not happen. Asked: ${asked()}; told: $told; casting: ${controller.casting.value}")
            Thread.sleep(5)
        }
    }

    private fun asked() = kima.requests.map { "${it.method} ${it.url.encodedPath}" }

    private fun sent(path: String): List<JsonObject> = kima.requestsTo(path).map { KimaJson.parseToJsonElement(it.body!!.utf8()).jsonObject }

    private fun statusAsked() = kima.requestsTo("/api/cast/status").size

    /** The queue is on the speaker and the status is being followed. */
    private fun castingOnKitchen() {
        speakerAccepts()
        controller.watch(true)
        controller.castTo(kitchen)
        await("the cast starting") { controller.casting.value != null && controller.starting.value == null }
    }

    // --- Handing over ---

    @Test
    fun `the queue is handed over from where it plays, and this device falls silent`() {
        castingOnKitchen()

        val body = sent("/api/cast/play").single()
        assertEquals("contract-speaker-1", body.getValue("deviceId").jsonPrimitive.content)
        // From the track that plays on: what came before it stays on this device.
        assertEquals(listOf("t2", "t3"), body.getValue("trackIds").jsonArray.map { it.jsonPrimitive.content })
        assertEquals("0", body.getValue("startIndex").jsonPrimitive.content)
        assertEquals(42.5, body.getValue("position").jsonPrimitive.content.toDouble(), 0.0)
        assertEquals("http://192.168.1.10:3030", body.getValue("mediaBase").jsonPrimitive.content)

        assertEquals("Kitchen", controller.casting.value?.speakerName)
        assertEquals("t2", controller.casting.value?.status?.track?.id)
        assertFalse("The device's own player does not play along", phone.state.value.isPlaying)
        assertEquals(1, phone.pauses.get())
        assertNull(controller.message.value)
        assertEquals(emptyList<Int>(), told)
    }

    @Test
    fun `a shuffled queue is sent with the track that plays first and every other track once`() {
        phone.state.update { it.copy(shuffle = true) }
        castingOnKitchen()

        val ids = sent("/api/cast/play").single().getValue("trackIds").jsonArray.map { it.jsonPrimitive.content }
        assertEquals("t2", ids.first())
        assertEquals(setOf("t1", "t2", "t3"), ids.toSet())
        assertEquals(3, ids.size)
        assertEquals("0", sent("/api/cast/play").single().getValue("startIndex").jsonPrimitive.content)
    }

    @Test
    fun `an episode or a book is not handed to a speaker`() {
        phone.state.value = PlayerState(connected = true, queue = listOf(QueueTrack(id = "episode:e1", title = "Episode", kind = MediaKind.Episode)), index = 0, isPlaying = true, kind = MediaKind.Episode)
        speakerAccepts()

        controller.castTo(kitchen)

        await("being told") { controller.message.value == R.string.cast_not_started && controller.starting.value == null }
        assertEquals(emptyList<JsonObject>(), sent("/api/cast/play"))
        assertTrue("It keeps playing here", phone.state.value.isPlaying)
    }

    @Test
    fun `a speaker that is gone is said so, and the speakers are looked for again`() {
        kima.fixture("POST", "/api/cast/play", "cast.play.device-gone")
        controller.open()
        await("the list") { controller.speakers.value is SpeakerList.Found }
        val before = kima.requestsTo("/api/cast/devices").size

        controller.castTo(kitchen)

        await("being told") { controller.message.value == R.string.cast_speaker_gone }
        await("the list being read again") { kima.requestsTo("/api/cast/devices").size > before && controller.speakers.value is SpeakerList.Found }
        assertEquals("1", kima.requestsTo("/api/cast/devices").last().url.queryParameter("refresh"))
        assertNull(controller.casting.value)
        assertTrue("Nothing changed here: it keeps playing", phone.state.value.isPlaying)
        assertEquals(0, phone.pauses.get())
    }

    @Test
    fun `why a speaker did not start is said in the app's own words, by the server's code`() {
        for ((answer, words) in listOf(
            json(502, Fixtures.body("cast.play.unreachable")) to R.string.cast_speaker_unreachable,
            json(502, Fixtures.body("cast.play.nothing-castable")) to R.string.cast_nothing_castable,
            json(502, """{"error":"The speaker refused the stream","code":"CAST_SPEAKER_REFUSED"}""") to R.string.cast_speaker_refused,
            json(400, Fixtures.body("cast.play.invalid")) to R.string.cast_not_started,
            json(400, """{"error":"A media address must be http or https","code":"CAST_INVALID_MEDIA_ADDRESS"}""") to R.string.cast_not_started,
            // Not Kima's own answer: a proxy in front of a server that is starting.
            MockResponse.Builder().code(502).body("Bad Gateway").build() to R.string.cast_not_started,
            MockResponse.Builder().onResponseStart(SocketEffect.ShutdownConnection).build() to R.string.notice_unreachable,
        )) {
            kima.on("POST", "/api/cast/play") { answer }
            controller.castTo(kitchen)
            await("being told $words") { controller.message.value == words && controller.starting.value == null }
            assertNull(controller.casting.value)
        }
        assertTrue(phone.state.value.isPlaying)
    }

    // --- The speakers ---

    @Test
    fun `the speakers are looked for when the sheet opens, with where this device is`() {
        controller.open()
        await("the list") { controller.speakers.value is SpeakerList.Found }

        assertEquals(listOf("Kitchen", "Living Room TV", "Soundbar", "Speaker 192.168.1.21"), (controller.speakers.value as SpeakerList.Found).speakers.map { it.name })
        val first = kima.requestsTo("/api/cast/devices").single().url
        assertEquals("192.168.1.10", first.queryParameter("near"))
        assertNull("What the server found a moment ago will do", first.queryParameter("refresh"))
        assertEquals("What is being cast is asked once", 1, statusAsked())

        // Looking again keeps what was found on screen meanwhile.
        kima.fixture("GET", "/api/cast/devices", "cast.devices.none")
        controller.search()
        await("none") { (controller.speakers.value as? SpeakerList.Found)?.speakers?.isEmpty() == true }
        assertEquals("1", kima.requestsTo("/api/cast/devices").last().url.queryParameter("refresh"))

        kima.on("GET", "/api/cast/devices") { json(500, """{"error":"boom"}""") }
        controller.search()
        await("the failure") { controller.speakers.value == SpeakerList.Failed }
    }

    // --- Following ---

    @Test
    fun `the server is asked once when the app comes on screen, and not again while nothing is cast`() {
        controller.watch(true)
        await("the first question") { statusAsked() == 1 }
        Thread.sleep(300)
        assertEquals(1, statusAsked())
        assertNull(controller.casting.value)

        // On a server that cannot cast nothing is asked at all.
        controller.watch(false)
        controller.watch(true, supported = false)
        Thread.sleep(150)
        assertEquals(1, statusAsked())
    }

    @Test
    fun `a device that plays for itself is left alone by a cast that was started elsewhere`() {
        casting = playing(track = "t3", position = 10.0, index = 2)
        speakerAccepts()

        controller.watch(true)
        await("the question") { statusAsked() >= 1 }
        Thread.sleep(300)

        assertNull("It is not this device's cast to steer", controller.casting.value)
        assertTrue(phone.state.value.isPlaying)
        assertEquals(0, phone.pauses.get())
        assertEquals("Nor is it followed", 1, statusAsked())
        assertEquals(emptyList<Triple<String, Long, Boolean>>(), phone.moves.toList())
        assertEquals(0, sent("/api/cast/control").size)

        // Once it is silent and the app is looked at again, it is the speaker's remote.
        controller.watch(false)
        runBlocking { phone.pause() }
        controller.watch(true)
        await("the cast being taken up") { controller.casting.value?.status?.track?.id == "t3" }
        assertEquals(emptyList<Int>(), told)
    }

    @Test
    fun `the device's own player follows the speaker from track to track, silently`() {
        castingOnKitchen()

        casting = playing(track = "t3", position = 3.0, index = 1, length = 2)
        await("the third track") { controller.casting.value?.status?.track?.id == "t3" }

        await("following") { phone.moves.isNotEmpty() }
        assertEquals(listOf(Triple("t3", 0L, false)), phone.moves.toList())
        assertEquals(2, phone.state.value.index)
        assertFalse(phone.state.value.isPlaying)
        Thread.sleep(200)
        assertEquals("Once per track", 1, phone.moves.size)

        // A play button outside the app is still the speaker's, not a new queue.
        phone.pressPlay()
        await("the speaker pausing") { sent("/api/cast/control").lastOrNull()?.toString() == """{"action":"pause"}""" }
        assertEquals(1, sent("/api/cast/play").size)
    }

    @Test
    fun `what the web app started is found when the app comes on screen, and followed less often once it has left`() {
        casting = playing(track = "t3", position = 10.0, index = 2)
        speakerAccepts()
        phone.state.update { it.copy(isPlaying = false) }

        controller.watch(true)
        await("the cast being found") { controller.casting.value?.status?.track?.id == "t3" }
        val soFar = statusAsked()
        await("being followed") { statusAsked() >= soFar + 3 }
        assertEquals(CastState.Playing, controller.casting.value?.status?.state)

        // Off screen the notification and the lock screen still show the speaker: it is asked on, five times less often.
        controller.watch(false)
        Thread.sleep(150)
        val afterLeaving = statusAsked()
        await("being followed off screen") { statusAsked() > afterLeaving }
        Thread.sleep(600)
        assertTrue("Asked ${statusAsked() - afterLeaving} times in well under a second", statusAsked() - afterLeaving <= 6)
        assertNotNull(controller.casting.value)

        // What the speaker does meanwhile is taken in.
        casting = playing(track = "t3", state = "PAUSED", position = 30.0, index = 2)
        await("the pause being seen") { controller.casting.value?.status?.state == CastState.Paused }
    }

    @Test
    fun `the place moves on by the clock between answers while the speaker plays`() {
        casting = playing(position = 10.0)
        phone.state.update { it.copy(isPlaying = false) }
        controller.watch(true)
        await("the cast") { controller.casting.value != null }
        controller.watch(false)
        Thread.sleep(150)
        now = controller.casting.value!!.heardAtMillis

        now += 1_500
        assertEquals(11_500L, controller.positionMillis())

        kima.on("POST", "/api/cast/control") { json(200, playing(state = "PAUSED", position = 11.5)) }
        controller.toggle()
        await("the pause") { controller.casting.value?.status?.state == CastState.Paused }
        now += 60_000
        assertEquals(11_500L, controller.positionMillis())
    }

    @Test
    fun `buttons go to the speaker as play, pause, next, previous, a place and a volume`() {
        castingOnKitchen()
        casting = playing()
        await("the speaker playing") { controller.casting.value?.status?.state == CastState.Playing }
        fun actions() = sent("/api/cast/control").map { it.toString() }

        controller.toggle()
        await("pause") { actions().lastOrNull() == """{"action":"pause"}""" && controller.casting.value?.status?.state == CastState.Paused }
        controller.toggle()
        await("play") { actions().lastOrNull() == """{"action":"play"}""" }
        controller.next()
        await("next") { actions().lastOrNull() == """{"action":"next"}""" }
        controller.previous()
        await("previous") { actions().lastOrNull() == """{"action":"previous"}""" }
        controller.seekTo(99.5)
        await("seek") { actions().lastOrNull() == """{"action":"seek","value":99.5}""" }

        // A finger that moves over the volume sends where it ended, not every place on the way.
        val before = actions().size
        controller.volume(0.1)
        controller.volume(0.2)
        controller.volume(0.35)
        await("volume") { actions().lastOrNull() == """{"action":"volume","value":0.35}""" }
        assertEquals(before + 1, actions().size)
        assertEquals("The device's own player was not touched again", 1, phone.pauses.get())
    }

    @Test
    fun `a volume key goes a step up or down from where the volume is, and a key that is held goes on from press to press`() {
        assertNull("Nothing is cast: the key is the device's own", controller.stepVolume(1))
        castingOnKitchen()
        casting = playing()
        await("the speaker playing") { controller.casting.value?.status?.state == CastState.Playing }
        fun actions() = sent("/api/cast/control").map { it.toString() }
        assertEquals(0.4, controller.volumeLevel())

        // Two presses before the first has reached the speaker, which still says 0.4.
        assertEquals(0.45, controller.stepVolume(1))
        assertEquals(0.5, controller.stepVolume(1))
        assertEquals(0.5, controller.volumeLevel())
        await("the volume being set") { actions().lastOrNull() == """{"action":"volume","value":0.5}""" }
        assertEquals("Only where the key ended was sent", 1, actions().size)

        // The stand-in speaker goes on saying 0.4. What was set goes on counting for a while: away from the
        // app the speaker is asked only now and then, and a key pressed again goes on from what was set.
        assertEquals(0.5, controller.volumeLevel())
        assertEquals(0.55, controller.stepVolume(1))
        await("the next step being set") { actions().lastOrNull() == """{"action":"volume","value":0.55}""" }
        // Once the speaker has had its time, its own word counts again.
        await("the speaker's own word") { controller.volumeLevel() == 0.4 }
        assertEquals(0.35, controller.stepVolume(-1))
        // The person chose smaller steps: the next press goes by that.
        volumeStep = 1
        assertEquals(0.34, controller.stepVolume(-1))
        volumeStep = 10
        repeat(10) { controller.stepVolume(-1) }
        assertEquals("Never below nothing", 0.0, controller.volumeLevel())
    }

    @Test
    fun `a command the speaker does not carry out is said, and the cast goes on`() {
        castingOnKitchen()
        kima.on("POST", "/api/cast/control") { json(409, """{"error":"The speaker did not respond","code":"CAST_COMMAND_FAILED","status":$casting}""") }

        controller.next()

        await("being told") { R.string.cast_no_answer in told }
        assertEquals(R.string.cast_no_answer, controller.message.value)
        assertNotNull(controller.casting.value)
    }

    // --- The cast ends elsewhere ---

    @Test
    fun `stopped from the web app, the cast ends here too and this device waits where the speaker was`() {
        castingOnKitchen()
        casting = playing(track = "t3", position = 30.0, index = 2)
        await("the third track") { controller.casting.value?.status?.track?.id == "t3" }
        casting = casting.replace("\"PLAYING\"", "\"PAUSED\"")
        await("the pause") { controller.casting.value?.status?.state == CastState.Paused }

        casting = nothing()

        await("the end") { controller.casting.value == null }
        await("being told") { told == listOf(R.string.cast_ended) }
        await("this device being put where the speaker was") { phone.moves.size == 2 }
        assertEquals(listOf(Triple("t3", 0L, false), Triple("t3", 30_000L, false)), phone.moves.toList())
        assertFalse("It does not start playing by itself", phone.state.value.isPlaying)
        val asked = statusAsked()
        Thread.sleep(300)
        assertEquals("Nothing is cast: nothing more is asked", asked, statusAsked())
    }

    @Test
    fun `stopped on the speaker itself, that is what is said`() {
        castingOnKitchen()

        casting = nothing(error = "Casting was stopped on the speaker")

        await("being told") { told == listOf(R.string.cast_ended_on_speaker) }
        await("the end") { controller.casting.value == null && phone.moves.isNotEmpty() }
        assertEquals("t2", phone.moves.single().first)
    }

    @Test
    fun `a queue the speaker has played to its end is ended, without a word`() {
        castingOnKitchen()

        casting = playing(track = "t3", state = "IDLE", position = 200.0, index = 2)

        await("the stop") { kima.requestsTo("/api/cast/stop").size == 1 && controller.casting.value == null }
        Thread.sleep(150)
        assertEquals(1, kima.requestsTo("/api/cast/stop").size)
        assertEquals(emptyList<Int>(), told)
        assertEquals("The device's player is left where it was", emptyList<Triple<String, Long, Boolean>>(), phone.moves.toList())
    }

    @Test
    fun `a command when the cast is gone already ends it here, calmly`() {
        castingOnKitchen()
        controller.watch(false)
        casting = nothing()

        controller.toggle()

        await("the end") { controller.casting.value == null }
        await("being told once") { told == listOf(R.string.cast_ended) }
        assertNull(controller.message.value)
    }

    // --- No connection, and a server that starts anew ---

    @Test
    fun `while the server cannot be reached the cast stays as it was known, and it is asked less often`() {
        castingOnKitchen()
        kima.on("GET", "/api/cast/status") { MockResponse.Builder().onResponseStart(SocketEffect.ShutdownConnection).build() }

        await("noticing") { controller.casting.value?.serverSilent == true }
        assertEquals("Kitchen", controller.casting.value?.speakerName)
        assertEquals(emptyList<Int>(), told)
        // Every two "seconds" would be seven or more questions in this time; it becomes fewer and fewer.
        val before = statusAsked()
        Thread.sleep(600)
        assertTrue("Asked ${statusAsked() - before} times", statusAsked() - before in 1..6)

        // Back in reach: what the speaker did meanwhile is shown again.
        casting = playing(track = "t3", position = 5.0, index = 2)
        kima.on("GET", "/api/cast/status") { json(200, casting) }
        await("being back") { controller.casting.value?.let { !it.serverSilent && it.status.track?.id == "t3" } == true }
        assertEquals(emptyList<Int>(), told)
    }

    @Test
    fun `a command without a connection says so and changes nothing`() {
        castingOnKitchen()
        controller.watch(false)
        kima.on("POST", "/api/cast/control") { MockResponse.Builder().onResponseStart(SocketEffect.ShutdownConnection).build() }

        controller.toggle()

        await("being told") { R.string.notice_unreachable in told }
        assertTrue(controller.casting.value!!.serverSilent)
        assertEquals(CastState.Buffering, controller.casting.value?.status?.state)
    }

    @Test
    fun `a server that starts anew has forgotten the cast, and this device takes that calmly`() {
        castingOnKitchen()
        // While it restarts, a proxy answers in its place.
        kima.on("GET", "/api/cast/status") { MockResponse.Builder().code(502).body("Bad Gateway").build() }
        await("noticing") { controller.casting.value?.serverSilent == true }
        assertNotNull(controller.casting.value)

        casting = nothing()
        kima.on("GET", "/api/cast/status") { json(200, casting) }

        await("the end") { controller.casting.value == null }
        await("being told") { told == listOf(R.string.cast_ended) && phone.moves.isNotEmpty() }
        assertEquals("t2" to false, phone.moves.single().let { it.first to it.third })
    }

    // --- Ending it here ---

    @Test
    fun `taking the music back pauses the speaker, ends the cast and goes on here from the speaker's place`() {
        castingOnKitchen()
        casting = playing(track = "t3", position = 61.25, index = 2)
        await("the third track") { controller.casting.value?.status?.track?.id == "t3" }
        controller.watch(false)
        now += 5_000

        controller.takeBack()

        await("playing here") { phone.moves.size == 2 }
        // The speaker said where it was when it paused: that place, not one guessed by the clock.
        assertEquals(Triple("t3", 61_250L, true), phone.moves.last())
        assertTrue(phone.state.value.isPlaying)
        await("the cast being over") { controller.casting.value == null }
        val steps = asked().filter { it.startsWith("POST /api/cast/control") || it.startsWith("POST /api/cast/stop") }
        assertEquals(listOf("POST /api/cast/control", "POST /api/cast/stop"), steps.takeLast(2))
        assertEquals("""{"action":"pause"}""", sent("/api/cast/control").last().toString())
        assertEquals("Nothing is said about a cast this device ended itself", emptyList<Int>(), told)
        // Playing here is not sent back to the speaker.
        Thread.sleep(200)
        assertEquals(1, sent("/api/cast/play").size)
        assertTrue(phone.state.value.isPlaying)
    }

    @Test
    fun `taking back a cast that just ended still goes on here, from the last known place`() {
        castingOnKitchen()
        controller.watch(false)
        casting = nothing()

        controller.takeBack()

        await("playing here") { phone.moves.isNotEmpty() }
        assertEquals(Triple("t2", 42_500L, true), phone.moves.single())
        assertEquals(emptyList<Int>(), told)
    }

    @Test
    fun `taking back what the web app started plays that track here, though the queue here does not have it`() {
        casting = playing(track = "elsewhere", position = 77.0, index = 4, length = 9)
        speakerAccepts()
        phone.state.update { it.copy(isPlaying = false) }
        controller.watch(true)
        await("the cast being found") { controller.casting.value != null }
        controller.watch(false)

        controller.takeBack()

        await("playing here") { phone.alone.isNotEmpty() }
        val (track, at) = phone.alone.single()
        assertEquals("elsewhere", track.id)
        assertEquals("Song elsewhere", track.title)
        assertEquals("Artist", track.artistName)
        assertEquals(200, track.durationSeconds)
        assertEquals(77_000L, at)
        assertEquals(emptyList<Triple<String, Long, Boolean>>(), phone.moves.toList())
        await("the cast being over") { controller.casting.value == null }
        Thread.sleep(150)
        assertEquals("What plays here is not sent back to the speaker", 0, sent("/api/cast/play").size)
    }

    @Test
    fun `stopped elsewhere while playing something the queue here does not have, this device is left alone`() {
        casting = playing(track = "elsewhere", position = 77.0)
        phone.state.update { it.copy(isPlaying = false) }
        controller.watch(true)
        await("the cast being found") { controller.casting.value != null }

        casting = nothing()

        await("being told") { told == listOf(R.string.cast_ended) }
        Thread.sleep(100)
        assertEquals(emptyList<Pair<QueueTrack, Long>>(), phone.alone.toList())
        assertEquals(emptyList<Triple<String, Long, Boolean>>(), phone.moves.toList())
    }

    @Test
    fun `another speaker picked while one plays goes on from where that one is, and the same one is left alone`() {
        castingOnKitchen()
        casting = playing(track = "t3", position = 20.0, index = 2)
        await("the third track") { controller.casting.value?.status?.track?.id == "t3" }
        controller.watch(false)
        now += 4_000

        controller.castTo(kitchen)
        Thread.sleep(150)
        assertEquals("The speaker that plays is not started again", 1, sent("/api/cast/play").size)

        controller.castTo(Speaker("lan:192.168.1.20", "Soundbar"))
        await("the hand-over") { sent("/api/cast/play").size == 2 }
        val body = sent("/api/cast/play").last()
        assertEquals("lan:192.168.1.20", body.getValue("deviceId").jsonPrimitive.content)
        assertEquals(listOf("t3"), body.getValue("trackIds").jsonArray.map { it.jsonPrimitive.content })
        assertEquals("0", body.getValue("startIndex").jsonPrimitive.content)
        assertEquals(24.0, body.getValue("position").jsonPrimitive.content.toDouble(), 0.0)
    }

    @Test
    fun `taking back without a connection leaves everything as it is, and says why`() {
        castingOnKitchen()
        controller.watch(false)
        kima.on("POST", "/api/cast/control") { MockResponse.Builder().onResponseStart(SocketEffect.ShutdownConnection).build() }

        controller.takeBack()

        await("being told") { controller.message.value == R.string.notice_unreachable }
        assertNotNull("The speaker still plays, as far as anyone knows", controller.casting.value)
        assertEquals(emptyList<Triple<String, Long, Boolean>>(), phone.moves.toList())
        assertFalse(phone.state.value.isPlaying)
        assertEquals(0, kima.requestsTo("/api/cast/stop").size)
    }

    @Test
    fun `stopping ends the cast and leaves this device paused where the speaker was`() {
        castingOnKitchen()
        casting = playing(track = "t3", state = "PAUSED", position = 12.0, index = 2)
        await("the third track") { controller.casting.value?.status?.track?.id == "t3" }

        controller.stop()

        await("the end") { controller.casting.value == null && phone.moves.size == 2 }
        assertEquals(Triple("t3", 12_000L, false), phone.moves.last())
        assertFalse(phone.state.value.isPlaying)
        assertEquals(emptyList<Int>(), told)
        assertEquals(0, sent("/api/cast/control").size)
    }

    // --- The device's own player while a speaker plays ---

    @Test
    fun `a play button outside the app goes to the speaker, and this device stays silent`() {
        castingOnKitchen()
        casting = playing()
        await("the speaker playing") { controller.casting.value?.status?.state == CastState.Playing }

        phone.pressPlay()

        await("the speaker pausing") { sent("/api/cast/control").lastOrNull()?.toString() == """{"action":"pause"}""" }
        await("silence here") { !phone.state.value.isPlaying }
        await("the pause being known") { controller.casting.value?.status?.state == CastState.Paused }

        phone.pressPlay()
        await("the speaker playing again") { sent("/api/cast/control").lastOrNull()?.toString() == """{"action":"play"}""" }
        await("silence here") { !phone.state.value.isPlaying }
        assertEquals("The queue was not sent again", 1, sent("/api/cast/play").size)
    }

    @Test
    fun `another album picked in the app plays on the speaker`() {
        castingOnKitchen()
        val album = listOf("n1", "n2").map { QueueTrack(id = it, title = "New $it") }

        phone.state.value = PlayerState(connected = true, queue = album, index = 0, isPlaying = true)

        await("the new queue on the speaker") { sent("/api/cast/play").size == 2 }
        val body = sent("/api/cast/play").last()
        assertEquals(listOf("n1", "n2"), body.getValue("trackIds").jsonArray.map { it.jsonPrimitive.content })
        assertEquals(0.0, body.getValue("position").jsonPrimitive.content.toDouble(), 0.0)
        assertEquals("contract-speaker-1", body.getValue("deviceId").jsonPrimitive.content)
        await("silence here") { !phone.state.value.isPlaying }
        await("the speaker on it") { controller.casting.value?.status?.track?.id == "n1" }
    }

    @Test
    fun `an episode started here ends the cast, and plays here`() {
        castingOnKitchen()

        phone.state.value = PlayerState(connected = true, queue = listOf(QueueTrack(id = "episode:e1", title = "Episode", kind = MediaKind.Episode)), index = 0, isPlaying = true, kind = MediaKind.Episode)

        await("the cast ending") { kima.requestsTo("/api/cast/stop").size == 1 && controller.casting.value == null }
        assertTrue(phone.state.value.isPlaying)
        assertEquals(1, phone.pauses.get())
        assertEquals(emptyList<Int>(), told)
        assertEquals(emptyList<Triple<String, Long, Boolean>>(), phone.moves.toList())
    }

    // --- Plays ---

    @Test
    fun `what the speaker played is told to the server, once per track, with how long it sounded`() {
        castingOnKitchen()
        casting = playing(track = "t2", position = 43.0)
        await("playing") { controller.casting.value?.status?.state == CastState.Playing }
        val began = now

        // Thirty seconds of the second track, of which ten paused.
        now = began + 20_000
        casting = playing(track = "t2", state = "PAUSED", position = 63.0)
        await("the pause") { controller.casting.value?.status?.state == CastState.Paused }
        now = began + 30_000
        casting = playing(track = "t2", position = 63.0)
        await("playing on") { controller.casting.value?.status?.state == CastState.Playing }
        now = began + 40_000
        casting = playing(track = "t3", position = 0.0, index = 2)
        await("the third track") { controller.casting.value?.status?.track?.id == "t3" }

        await("the play of the second track") { reported.size == 1 }
        assertEquals(Listened("t2", 30), reported.single())

        // The third sounds for fifteen seconds before the cast is stopped.
        now = began + 55_000
        controller.stop()
        await("the play of the third track") { reported.size == 2 }
        assertEquals(Listened("t3", 15), reported.last())
        Thread.sleep(150)
        assertEquals(2, reported.size)
    }

    @Test
    fun `what sounded while nothing was heard from the speaker is not counted as heard`() {
        castingOnKitchen()
        casting = playing(track = "t2", position = 43.0)
        await("playing") { controller.casting.value?.status?.state == CastState.Playing }
        val began = now
        now = began + 10_000
        await("being asked") { controller.casting.value?.heardAtMillis == now }

        // The device slept for an hour, and the same track happens to play when it is asked again.
        now = began + 3_600_000
        await("being asked again") { controller.casting.value?.heardAtMillis == now }
        now += 5_000
        controller.stop()

        await("the play") { reported.isNotEmpty() }
        assertEquals(Listened("t2", 15), reported.single())
    }

    @Test
    fun `off screen what the speaker plays is still counted as heard`() {
        castingOnKitchen()
        casting = playing(track = "t2", position = 43.0)
        await("playing") { controller.casting.value?.status?.state == CastState.Playing }
        val began = now
        controller.watch(false)
        now = began + 30_000
        await("being asked off screen") { controller.casting.value?.heardAtMillis == now }
        now += 20_000
        controller.stop()

        await("the play") { reported.isNotEmpty() }
        assertEquals(Listened("t2", 50), reported.single())
    }

    // --- Unlinking ---

    @Test
    fun `unlinked, nothing of the cast is kept`() {
        castingOnKitchen()
        controller.open()
        await("the list") { controller.speakers.value is SpeakerList.Found }

        runBlocking {
            controller.clear()
            cast.clear()
        }

        await("forgetting") { controller.casting.value == null }
        assertNull(controller.speakers.value)
        assertNull(controller.message.value)
        assertEquals(emptyList<Int>(), told)
    }

    // --- Shuffle, repeat and the queue while a speaker plays ---

    /** A server of contract level 6: the speaker takes another queue while its track plays on. */
    private fun castingOnAServerThatFollows() {
        follows = true
        kima.on("POST", "/api/cast/queue") { request ->
            val body = KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject
            body["trackIds"]?.jsonArray?.let { ids -> casting = casting.replace(Regex("\"queueLength\":\\d+"), "\"queueLength\":${ids.size}") }
            json(200, casting)
        }
        castingOnKitchen()
    }

    private fun JsonObject.ids() = this["trackIds"]?.jsonArray?.map { it.jsonPrimitive.content }

    private fun track(id: String) = QueueTrack(id = id, title = "Song $id", artistName = "Artist")

    @Test
    fun `a server that follows the queue is handed all of it, with how it repeats`() {
        phone.state.update { it.copy(repeat = Repeat.All) }
        castingOnAServerThatFollows()

        val body = sent("/api/cast/play").single()
        assertEquals(listOf("t1", "t2", "t3"), body.ids())
        assertEquals("1", body.getValue("startIndex").jsonPrimitive.content)
        assertEquals("all", body.getValue("repeat").jsonPrimitive.content)
    }

    @Test
    fun `an older server is not told how to repeat, and hears nothing of the queue afterwards`() {
        castingOnKitchen()
        assertNull(sent("/api/cast/play").single()["repeat"])

        phone.state.update { it.copy(repeat = Repeat.One, queue = it.queue + track("t4")) }
        Thread.sleep(300)

        assertTrue(kima.requestsTo("/api/cast/queue").isEmpty())
    }

    @Test
    fun `repeat that is set while a speaker plays goes to the speaker, and the queue is left alone`() {
        castingOnAServerThatFollows()

        phone.state.update { it.copy(repeat = Repeat.One) }
        await("the speaker hearing of repeat") { kima.requestsTo("/api/cast/queue").size == 1 }

        val body = sent("/api/cast/queue").single()
        assertEquals("one", body.getValue("repeat").jsonPrimitive.content)
        assertNull(body["trackIds"])
        assertEquals(1, sent("/api/cast/play").size)
    }

    @Test
    fun `a track that is added while a speaker plays goes to the speaker, and a play button is still the speaker's`() {
        castingOnAServerThatFollows()

        phone.state.update { it.copy(queue = it.queue + track("t4")) }
        await("the speaker getting the queue") { kima.requestsTo("/api/cast/queue").size == 1 }

        val body = sent("/api/cast/queue").single()
        assertEquals(listOf("t1", "t2", "t3", "t4"), body.ids())
        assertNull(body["repeat"])
        await("the queue being taken in") { controller.casting.value?.status?.queueLength == 4 }

        // The speaker's track played on: nothing was started anew, and a headset's button pauses it.
        phone.pressPlay()
        await("the button reaching the speaker") { kima.requestsTo("/api/cast/control").isNotEmpty() }
        assertEquals("pause", sent("/api/cast/control").single().getValue("action").jsonPrimitive.content)
        assertEquals(1, sent("/api/cast/play").size)
    }

    @Test
    fun `shuffle that is switched on while a speaker plays goes on from its track, and keeps its order when a track is added`() {
        phone.state.update { it.copy(queue = listOf("t1", "t2", "t3", "t5", "t6").map(::track)) }
        castingOnAServerThatFollows()

        phone.state.update { it.copy(shuffle = true) }
        await("the speaker getting the shuffled queue") { kima.requestsTo("/api/cast/queue").size == 1 }
        val shuffled = sent("/api/cast/queue").single().ids()!!
        assertEquals("t2", shuffled.first())
        assertEquals(setOf("t1", "t2", "t3", "t5", "t6"), shuffled.toSet())
        assertEquals(5, shuffled.size)

        // One to play next (put right after the track this device is on), and one at the end.
        phone.state.update { it.copy(queue = it.queue.take(2) + track("t7") + it.queue.drop(2) + track("t8")) }
        await("the speaker getting the longer queue") { kima.requestsTo("/api/cast/queue").size == 2 }
        assertEquals(listOf("t2", "t7") + shuffled.drop(1) + "t8", sent("/api/cast/queue").last().ids())

        phone.state.update { it.copy(shuffle = false) }
        await("the speaker getting the queue in order") { kima.requestsTo("/api/cast/queue").size == 3 }
        assertEquals(listOf("t1", "t2", "t7", "t3", "t5", "t6", "t8"), sent("/api/cast/queue").last().ids())
    }

    @Test
    fun `another queue that is started here while a speaker plays is handed over, not sent as a change`() {
        castingOnAServerThatFollows()

        phone.state.update { it.copy(queue = listOf("n1", "n2").map(::track), index = 0, isPlaying = true) }
        await("the new queue reaching the speaker") { kima.requestsTo("/api/cast/play").size == 2 }
        Thread.sleep(200)

        assertEquals(listOf("n1", "n2"), sent("/api/cast/play").last().ids())
        assertTrue(kima.requestsTo("/api/cast/queue").isEmpty())
    }
}
