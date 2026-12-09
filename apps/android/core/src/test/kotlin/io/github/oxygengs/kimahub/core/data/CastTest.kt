package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.CastRefusal
import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.testConnections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The remote control for a speaker, against the server's own examples. */
class CastTest {
    private val kima = FakeServer()
    private var api: KimaApi? = testConnections().open(kima.address, key = { "the-key" }).api
    private var now = 1_000L
    private val cast = Cast({ api }, { "http://192.168.1.10:3030" }, { now })

    @After
    fun close() = kima.close()

    private fun sent(path: String) = KimaJson.parseToJsonElement(kima.requestsTo(path).last().body!!.utf8()).jsonObject

    @Test
    fun `the speakers are asked for with where this phone is, and looked for again when asked`() = runBlocking {
        kima.fixture("GET", "/api/cast/devices", "cast.devices")

        val found = (cast.speakers(near = "192.168.1.10") as Outcome.Ok).value
        assertEquals(listOf("Kitchen", "Living Room TV", "Soundbar", "Speaker 192.168.1.21"), found.map { it.name })
        val first = kima.requestsTo("/api/cast/devices").last().url
        assertNull("Not looked for again unless asked", first.queryParameter("refresh"))
        assertEquals("192.168.1.10", first.queryParameter("near"))

        cast.speakers(refresh = true)
        val second = kima.requestsTo("/api/cast/devices").last().url
        assertEquals("1", second.queryParameter("refresh"))
        assertNull("A phone that is not on Wi-Fi names no address", second.queryParameter("near"))
    }

    @Test
    fun `no speaker found is an empty list, and a server that does not answer is a failure`() = runBlocking {
        kima.fixture("GET", "/api/cast/devices", "cast.devices.none")
        assertEquals(emptyList<Any>(), (cast.speakers() as Outcome.Ok).value)

        kima.on("GET", "/api/cast/devices") { FakeServer.json(500, """{"error":"boom"}""") }
        assertTrue(cast.speakers() is Outcome.Failed)
    }

    @Test
    fun `handing over a queue sends the tracks, the place and the address the speaker fetches from`() = runBlocking {
        kima.fixture("POST", "/api/cast/play", "cast.play")

        val answer = cast.play("contract-speaker-1", listOf("contract-track-3", "contract-track-1", "contract-track-2"), startIndex = 1, positionSeconds = 0.5)

        assertEquals(Fixtures.file("cast.play").getValue("request").jsonObject.getValue("body"), sent("/api/cast/play"))
        val status = (answer as CastAnswer.Done).status
        assertEquals(CastState.Buffering, status.state)
        assertEquals("contract-track-1", status.track?.id)
        // What was answered is what is known from now on, with the moment it was heard.
        assertEquals(status, cast.reading.value?.status)
        assertEquals(1_000L, cast.reading.value?.atMillis)
    }

    @Test
    fun `a queue longer than the server takes is sent from the track that plays on`() = runBlocking {
        kima.fixture("POST", "/api/cast/play", "cast.play")
        val long = (0 until 2_500).map { "t$it" }

        cast.play("s", long, startIndex = 600)
        var body = sent("/api/cast/play")
        assertEquals(1_000, body.getValue("trackIds").jsonArray.size)
        assertEquals("t600", body.getValue("trackIds").jsonArray.first().jsonPrimitive.content)
        assertEquals("0", body.getValue("startIndex").jsonPrimitive.content)

        // Near the end there are fewer than a thousand left: the ones before fill the request.
        cast.play("s", long, startIndex = 2_400)
        body = sent("/api/cast/play")
        assertEquals(1_000, body.getValue("trackIds").jsonArray.size)
        assertEquals("t1500", body.getValue("trackIds").jsonArray.first().jsonPrimitive.content)
        assertEquals("900", body.getValue("startIndex").jsonPrimitive.content)

        // Nothing to send is not sent.
        val before = kima.requestsTo("/api/cast/play").size
        assertEquals(CastAnswer.Refused(CastRefusal.NothingCastable), cast.play("s", emptyList()))
        assertEquals(before, kima.requestsTo("/api/cast/play").size)
    }

    @Test
    fun `why a cast did not start is told by the server's code`() = runBlocking {
        for ((fixture, why) in listOf(
            "cast.play.device-gone" to CastRefusal.SpeakerGone,
            "cast.play.nothing-castable" to CastRefusal.NothingCastable,
            "cast.play.unreachable" to CastRefusal.SpeakerUnreachable,
            "cast.play.invalid" to CastRefusal.Other,
        )) {
            kima.fixture("POST", "/api/cast/play", fixture)
            assertEquals(fixture, CastAnswer.Refused(why), cast.play("s", listOf("t")))
        }
        assertNull("A refusal says nothing about what is being cast", cast.reading.value)

        kima.on("POST", "/api/cast/play") { FakeServer.json(502, """{"error":"The speaker refused","code":"CAST_SPEAKER_REFUSED"}""") }
        assertEquals(CastAnswer.Refused(CastRefusal.SpeakerRefused), cast.play("s", listOf("t")))
    }

    @Test
    fun `an answer that is not Kima's own is a failure, not a refusal by the speaker`() = runBlocking {
        // A proxy in front of the server answers 502 in its own words while the server restarts.
        kima.on("POST", "/api/cast/play") { MockResponse.Builder().code(502).body("<html>Bad Gateway</html>").build() }
        val answer = cast.play("s", listOf("t"))
        assertEquals(502, ((answer as CastAnswer.Failed).failure as Failure.Http).status)

        kima.on("GET", "/api/cast/status") { FakeServer.json(503, """{"error":"Starting"}""") }
        assertTrue(cast.refresh() is CastAnswer.Failed)
    }

    @Test
    fun `commands are sent as the server takes them, and the answer is what is known`() = runBlocking {
        kima.fixture("POST", "/api/cast/control", "cast.control")

        val paused = (cast.command(CastCommand.Pause) as CastAnswer.Done).status
        assertEquals("""{"action":"pause"}""", sent("/api/cast/control").toString())
        assertEquals(CastState.Paused, paused.state)
        assertEquals(12.0, cast.reading.value!!.status.positionSeconds, 0.0)

        for (command in CastCommand.entries) {
            cast.command(command)
            assertEquals(command.name.lowercase(), sent("/api/cast/control").getValue("action").jsonPrimitive.content)
            assertFalse("value" in sent("/api/cast/control"))
        }
        cast.seekTo(42.5)
        assertEquals("""{"action":"seek","value":42.5}""", sent("/api/cast/control").toString())
        cast.seekTo(-3.0)
        assertEquals("""{"action":"seek","value":0.0}""", sent("/api/cast/control").toString())
        cast.volume(1.7)
        assertEquals("""{"action":"volume","value":1.0}""", sent("/api/cast/control").toString())
    }

    @Test
    fun `a command when nothing is cast any more brings the status along`() = runBlocking {
        kima.fixture("GET", "/api/cast/status", "cast.status")
        kima.fixture("POST", "/api/cast/control", "cast.control.not-casting")
        cast.refresh()
        assertTrue(cast.reading.value!!.status.active)

        val answer = cast.command(CastCommand.Pause) as CastAnswer.Refused

        assertEquals(CastRefusal.NotCasting, answer.why)
        assertFalse(answer.status!!.active)
        assertFalse("What the refusal says is taken over", cast.reading.value!!.status.active)
    }

    @Test
    fun `stopping answers also when nothing was cast`() = runBlocking {
        kima.fixture("POST", "/api/cast/stop", "cast.stop")
        assertFalse((cast.stop() as CastAnswer.Done).status.active)
        assertFalse(cast.reading.value!!.status.active)
    }

    @Test
    fun `a question asked while a cast starts does not undo the answer that it started`() = runBlocking {
        // Starting takes the server many seconds; asked meanwhile, it still says that nothing is cast.
        val playArrived = CountDownLatch(1)
        val statusAnswered = CountDownLatch(1)
        kima.on("POST", "/api/cast/play") {
            playArrived.countDown()
            statusAnswered.await(10, TimeUnit.SECONDS)
            FakeServer.json(Fixtures.status("cast.play"), Fixtures.body("cast.play"))
        }
        kima.fixture("GET", "/api/cast/status", "cast.status.idle")

        val play = async(Dispatchers.IO) { cast.play("contract-speaker-1", listOf("contract-track-1")) }
        assertTrue(playArrived.await(10, TimeUnit.SECONDS))
        val asked = cast.refresh()
        statusAnswered.countDown()

        assertFalse("The question itself is answered", (asked as CastAnswer.Done).status.active)
        assertTrue((play.await() as CastAnswer.Done).status.active)
        assertTrue("What the start answered is what is known", cast.reading.value!!.status.active)
    }

    @Test
    fun `a question from before a cast started does not undo it when its answer comes late`() = runBlocking {
        val statusArrived = CountDownLatch(1)
        val played = CountDownLatch(1)
        kima.on("GET", "/api/cast/status") {
            statusArrived.countDown()
            played.await(10, TimeUnit.SECONDS)
            FakeServer.json(Fixtures.status("cast.status.idle"), Fixtures.body("cast.status.idle"))
        }
        kima.fixture("POST", "/api/cast/play", "cast.play")

        val asked = async(Dispatchers.IO) { cast.refresh() }
        assertTrue(statusArrived.await(10, TimeUnit.SECONDS))
        assertTrue((cast.play("contract-speaker-1", listOf("contract-track-1")) as CastAnswer.Done).status.active)
        played.countDown()
        asked.await()

        assertTrue(cast.reading.value!!.status.active)
        // And a question asked after it is taken over again.
        kima.fixture("GET", "/api/cast/status", "cast.status.idle")
        cast.refresh()
        assertFalse(cast.reading.value!!.status.active)
    }

    @Test
    fun `a server that cannot be reached leaves what was known as it is`() = runBlocking {
        kima.fixture("GET", "/api/cast/status", "cast.status")
        cast.refresh()
        now = 3_000L
        kima.on("GET", "/api/cast/status") { MockResponse.Builder().onResponseStart(SocketEffect.ShutdownConnection).build() }

        val answer = cast.refresh()

        assertTrue((answer as CastAnswer.Failed).failure is Failure.Unreachable)
        assertTrue(cast.reading.value!!.status.active)
        assertEquals("Still as old as it is", 1_000L, cast.reading.value!!.atMillis)
    }

    @Test
    fun `unlinked, nothing is asked and nothing is known`() = runBlocking {
        kima.fixture("GET", "/api/cast/status", "cast.status")
        cast.refresh()

        cast.clear()
        api = null

        assertNull(cast.reading.value)
        val before = kima.requests.size
        assertTrue(cast.refresh() is CastAnswer.Failed)
        assertTrue(cast.speakers() is Outcome.Failed)
        assertTrue(cast.play("s", listOf("t")) is CastAnswer.Failed)
        assertEquals(before, kima.requests.size)
    }
}
