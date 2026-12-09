package io.github.oxygengs.kimahub.player

import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.testConnections
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** A player that only remembers what it was told, in place of the real one. */
internal class FakeLocal : LocalQueue {
    var queue = SharedQueue(emptyList(), 0, false)
    var positionMillis = 0L
    var playing = false
    val adoptions = mutableListOf<Pair<SharedQueue, Long>>()

    fun plays(ids: List<String>, index: Int = 0, positionMillis: Long = 0, shuffle: Boolean = queue.shuffle) {
        queue = SharedQueue(ids.map(::track), index, shuffle)
        this.positionMillis = positionMillis
        playing = true
    }

    val ids get() = queue.tracks.map { it.id }

    /** False while this device holds a podcast episode or an audiobook. */
    var shareable = true

    override fun snapshot() = LocalSnapshot(queue, positionMillis, playing, shareable)

    override fun adopt(queue: SharedQueue, positionMillis: Long) {
        this.queue = queue
        this.positionMillis = positionMillis
        playing = false
        adoptions += queue to positionMillis
    }

    override fun seekTo(positionMillis: Long) {
        this.positionMillis = positionMillis
    }

    override fun setShuffle(on: Boolean) {
        queue = queue.copy(shuffle = on)
    }
}

private fun track(id: String) = QueueTrack(id = id, title = "Title $id", artistName = "Artist", albumTitle = "Album", albumId = "al", artistId = "ar", coverArt = "native:$id.png", durationSeconds = 200)

/**
 * The queue an account shares between its devices, with a server that keeps it the way the real one
 * does and one or two devices that follow it.
 */
class QueueSyncTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val server = SharedQueueServer()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private var follow = true

    private inner class Device(val name: String, var api: KimaApi? = testConnections().open(server.address, key = { "the-key" }).api) {
        val local = FakeLocal()
        val store = QueueStore(File(folder.root, name))
        var sync = start()

        fun start() = QueueSync(api = { api }, local = local, store = store, deviceName = { name }, enabled = { follow }, scope = scope, io = Dispatchers.Unconfined, settleMillis = 0)

        /** As after the app was closed and opened again: only what is on disk is still known. */
        fun restart() {
            sync = start()
        }
    }

    private val phone by lazy { Device("Phone") }
    private val tablet by lazy { Device("Tablet") }

    @After
    fun close() {
        scope.cancel()
        server.close()
    }

    private fun web(ids: List<String>, index: Int, shuffle: Boolean = false, type: String = "track", position: Long? = null) {
        val entries = ids.joinToString(",") { """{"id":"$it","title":"Title $it","duration":200,"artist":{"id":"ar","name":"Artist"},"album":{"id":"al","title":"Album","coverArt":"native:$it.png"}}""" }
        val text = """{"playbackType":"$type","trackId":${if (type == "track") "\"${ids[index]}\"" else "null"},"queue":[$entries],"currentIndex":$index,"isShuffle":$shuffle,"position":${position ?: 0},"changedBy":null}"""
        server.put(KimaJson.parseToJsonElement(text).jsonObject)
    }

    private val abc = listOf("a", "b", "c")

    @Test
    fun `what plays here is saved once in full, and after that as a few numbers`() = runBlocking {
        phone.local.plays(abc, index = 0)
        phone.sync.localChanged()
        phone.sync.save()

        assertEquals(abc, server.queueIds)
        assertEquals("a", server.text("trackId"))
        assertEquals("Phone", server.text("changedBy"))
        assertTrue("The first save sends the tracks", server.saves.last()["queue"] is JsonArray)
        assertFalse("There is nothing to base it on yet", "baseUpdatedAt" in server.saves.last())

        val first = server.updatedAt
        phone.local.plays(abc, index = 1, positionMillis = 12_000)
        phone.sync.save()

        val small = server.saves.last()
        assertFalse("The same tracks are not sent again", "queue" in small)
        assertEquals(first, small.getValue("baseUpdatedAt").let { (it as kotlinx.serialization.json.JsonPrimitive).content })
        assertEquals(abc, server.queueIds)
        assertEquals(1L, server.number("currentIndex"))
        assertEquals(12_000L, server.number("position"))
    }

    @Test
    fun `nothing changed means nothing is sent`() = runBlocking {
        phone.local.plays(abc, index = 0, positionMillis = 5_000)
        phone.sync.save()
        phone.local.positionMillis = 6_500
        phone.sync.save()
        phone.sync.save()

        assertEquals(1, server.saves.size)
    }

    @Test
    fun `a device that opens takes over what another device was playing, at the same second`() = runBlocking {
        web(abc, index = 1, position = 83_000)

        phone.sync.look().join()

        assertEquals(abc, phone.local.ids)
        assertEquals(1, phone.local.queue.index)
        assertEquals(83_000L, phone.local.positionMillis)
        assertFalse("It is put ready, not started", phone.local.playing)
        assertEquals("Title b", phone.local.queue.tracks[1].title)
        assertEquals("native:b.png", phone.local.queue.tracks[1].coverArt)
        assertTrue("Taking over is not a change to send back", server.saves.isEmpty())
    }

    @Test
    fun `a device's own save coming back as an event is not looked up`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()
        val reads = server.reads.size

        phone.sync.remoteChanged(server.updatedAt).join()

        assertEquals(reads, server.reads.size)
    }

    @Test
    fun `when another device chooses something else, this one stops and follows`() = runBlocking {
        phone.local.plays(abc, index = 0)
        phone.sync.save()

        tablet.sync.look().join()
        tablet.local.plays(listOf("x", "y"), index = 1, positionMillis = 7_000)
        tablet.sync.save()
        phone.sync.remoteChanged(server.updatedAt).join()

        assertEquals(listOf("x", "y"), phone.local.ids)
        assertEquals(1, phone.local.queue.index)
        assertEquals(7_000L, phone.local.positionMillis)
        assertFalse(phone.local.playing)
        assertEquals("Tablet", server.text("changedBy"))
    }

    @Test
    fun `two devices change different things at once - the second to save loses, and merges`() = runBlocking {
        phone.local.plays(abc, index = 0)
        phone.sync.save()
        tablet.sync.look().join()
        assertEquals(abc, tablet.local.ids)

        // The phone moves on to the next track; the tablet, which has not heard of that, switches shuffle on.
        phone.local.plays(abc, index = 1, positionMillis = 3_000)
        phone.sync.save()
        tablet.local.setShuffle(true)
        tablet.sync.save()

        // The tablet's save was refused once, then it took the phone's track and kept its own shuffle.
        assertEquals(1, tablet.local.queue.index)
        assertEquals(3_000L, tablet.local.positionMillis)
        assertTrue(tablet.local.queue.shuffle)
        assertEquals(1L, server.number("currentIndex"))
        assertEquals("b", server.text("trackId"))
        assertTrue(server.shuffle)
        assertEquals(abc, server.queueIds)

        // And the phone hears of the shuffle without losing its place.
        phone.sync.remoteChanged(server.updatedAt).join()
        assertTrue(phone.local.queue.shuffle)
        assertEquals(1, phone.local.queue.index)
        assertTrue(phone.local.playing)
        assertTrue(phone.local.adoptions.isEmpty())
    }

    @Test
    fun `two devices choose different music at once - the last one to save keeps its choice`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()
        tablet.sync.look().join()

        phone.local.plays(listOf("p", "q"))
        phone.sync.save()
        tablet.local.plays(listOf("x", "y", "z"), index = 2)
        tablet.sync.save()

        assertEquals(listOf("x", "y", "z"), server.queueIds)
        assertEquals("z", server.text("trackId"))
        assertEquals(listOf("x", "y", "z"), tablet.local.ids)
        assertTrue(tablet.local.playing)

        phone.sync.remoteChanged(server.updatedAt).join()
        assertEquals(listOf("x", "y", "z"), phone.local.ids)
        assertFalse(phone.local.playing)
    }

    @Test
    fun `a change made here while the server could not be reached is still the newer one after a restart`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()
        val reachable = phone.api
        phone.api = null

        // Offline: another album is started, and the app is closed before the server was told.
        phone.local.plays(listOf("m", "n"), index = 1)
        phone.sync.save()
        assertEquals(abc, server.queueIds)
        web(abc, index = 2)

        phone.api = reachable
        phone.restart()
        phone.sync.look().join()

        assertEquals(listOf("m", "n"), phone.local.ids)
        assertEquals(listOf("m", "n"), server.queueIds)
        assertEquals("n", server.text("trackId"))
    }

    @Test
    fun `after a restart with nothing changed anywhere, one small question is all`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()
        val saves = server.saves.size

        phone.restart()
        phone.sync.look().join()

        assertEquals(server.updatedAt, server.reads.last().url.queryParameter("since"))
        assertEquals(saves, server.saves.size)
        assertTrue(phone.local.adoptions.isEmpty())
    }

    @Test
    fun `the same track on a device that is silent moves to where the other device got to`() = runBlocking {
        phone.local.plays(abc, index = 1, positionMillis = 10_000)
        phone.sync.save()
        phone.local.playing = false

        web(abc, index = 1, position = 95_000)
        phone.sync.look().join()

        assertEquals(95_000L, phone.local.positionMillis)
        assertTrue("The queue was not replaced for that", phone.local.adoptions.isEmpty())
    }

    @Test
    fun `a device that is playing is not moved inside its own track`() = runBlocking {
        phone.local.plays(abc, index = 1, positionMillis = 10_000)
        phone.sync.save()

        web(abc, index = 1, position = 95_000)
        phone.sync.look().join()

        assertEquals(10_000L, phone.local.positionMillis)
        assertTrue(phone.local.playing)
    }

    @Test
    fun `a podcast on another device is left alone, until music is chosen here`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()
        phone.local.playing = false
        web(listOf("episode"), index = 0, type = "podcast")

        phone.sync.look().join()

        assertEquals(abc, phone.local.ids)
        assertEquals("podcast", server.text("playbackType"))
        assertEquals(1, server.saves.size)

        phone.local.plays(listOf("x"))
        phone.sync.localChanged()
        phone.sync.save()

        assertEquals("track", server.text("playbackType"))
        assertEquals(listOf("x"), server.queueIds)
    }

    @Test
    fun `a queue that was cleared elsewhere is not brought back by a device that only looks`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()
        phone.local.playing = false
        server.put(null)

        phone.sync.look().join()

        assertNull(server.row)
        assertEquals(abc, phone.local.ids)

        // Pressing play here is a choice, and starts the shared queue again.
        phone.local.plays(abc, index = 2)
        phone.sync.localChanged()
        phone.sync.save()
        assertEquals("c", server.text("trackId"))
    }

    @Test
    fun `of a queue longer than the phone holds, the part around the playing track is taken and the rest is left on the server`() = runBlocking {
        val long = (0 until 5_000).map { "t$it" }
        web(long, index = 3_000, position = 1_000)
        val small = Device("Small").also {
            it.sync = QueueSync(api = { it.api }, local = it.local, store = it.store, deviceName = { "Small" }, enabled = { true }, scope = scope, io = Dispatchers.Unconfined, settleMillis = 0, maxQueue = 1_000)
        }

        small.sync.look().join()

        assertEquals(1_000, small.local.ids.size)
        assertEquals("t3000", small.local.queue.tracks[small.local.queue.index].id)
        assertEquals("t2900", small.local.ids.first())

        // Going to the next track says so in the server's own numbering, without sending a shortened queue.
        small.local.plays(small.local.ids, index = small.local.queue.index + 1)
        small.sync.save()

        assertFalse("queue" in server.saves.last())
        assertEquals(3_001L, server.number("currentIndex"))
        assertEquals("t3001", server.text("trackId"))
        assertEquals(5_000, server.queueIds.size)
    }

    @Test
    fun `a server that cannot be reached is tried again with the next change, and the music is not touched`() = runBlocking {
        val gone = FakeServer()
        val away = testConnections().open(gone.address, key = { "the-key" }).api
        gone.close()
        val reachable = phone.api
        phone.api = away

        phone.local.plays(abc, index = 1)
        phone.sync.save()
        phone.sync.look().join()
        assertTrue(phone.local.playing)
        assertNull(server.row)

        phone.api = reachable
        phone.sync.save()
        assertEquals(abc, server.queueIds)
        assertEquals(1L, server.number("currentIndex"))
    }

    @Test
    fun `switched off, nothing is asked and nothing is told`() = runBlocking {
        follow = false
        web(abc, index = 1)

        phone.sync.look().join()
        phone.local.plays(listOf("x"))
        phone.sync.localChanged()
        phone.sync.save()

        assertTrue(server.reads.isEmpty())
        assertTrue(server.saves.isEmpty())
        assertEquals(listOf("x"), phone.local.ids)
    }

    @Test
    fun `unlinking forgets what was agreed with the server`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()

        phone.store.forget()
        phone.sync.reset()

        assertEquals(SyncMark(), phone.store.readMark())
    }

    @Test
    fun `an empty player has nothing to say`() = runBlocking {
        phone.sync.localChanged()
        phone.sync.save()

        assertTrue(server.saves.isEmpty())
    }

    @Test
    fun `the last state is still saved when the player goes away`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()
        phone.local.plays(abc, index = 2, positionMillis = 44_000)
        phone.local.playing = false

        val after = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        phone.sync.close(after)
        after.coroutineContext[kotlinx.coroutines.Job]!!.children.forEach { it.join() }

        assertEquals(2L, server.number("currentIndex"))
        assertEquals(44_000L, server.number("position"))
    }

    @Test
    fun `what a device saves is what the web app reads as a queue`() = runBlocking {
        phone.local.plays(listOf("a"))
        phone.sync.save()

        val entry = (server.row!!.getValue("queue") as JsonArray).single() as JsonObject
        assertEquals(
            KimaJson.parseToJsonElement("""{"id":"a","title":"Title a","duration":200,"artist":{"id":"ar","name":"Artist"},"album":{"id":"al","title":"Album","coverArt":"native:a.png"}}"""),
            entry,
        )
    }

    @Test
    fun `an episode or a book on this device is not shared, and what the account holds stays as it was`() = runBlocking {
        phone.local.plays(abc, index = 1)
        phone.sync.save()
        val agreed = phone.store.readMark()
        val saves = server.saves.size

        // A book takes the place of the music on this device.
        phone.local.plays(listOf("book-file-1", "book-file-2"))
        phone.local.shareable = false
        phone.sync.localChanged()
        phone.sync.save()
        phone.sync.tick()
        phone.local.positionMillis = 600_000
        phone.sync.save()
        val after = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        phone.sync.close(after)
        after.coroutineContext[kotlinx.coroutines.Job]!!.children.forEach { it.join() }

        assertEquals("Nothing was sent", saves, server.saves.size)
        assertEquals(abc, server.queueIds)
        assertEquals(1L, server.number("currentIndex"))
        assertEquals(agreed, phone.store.readMark())
    }

    @Test
    fun `while an episode or a book is there, what another device chooses is not taken over`() = runBlocking {
        phone.local.plays(listOf("book-file-1"))
        phone.local.shareable = false
        val reads = server.reads.size

        tablet.local.plays(listOf("x", "y"))
        tablet.sync.save()
        phone.sync.remoteChanged(server.updatedAt).join()
        phone.sync.look().join()

        assertTrue(phone.local.adoptions.isEmpty())
        assertEquals(listOf("book-file-1"), phone.local.ids)
        assertEquals("The server is not even asked", reads, server.reads.size)
    }

    @Test
    fun `music chosen here after a book is this device's newest choice, also over what another device chose meanwhile`() = runBlocking {
        phone.local.plays(abc)
        phone.sync.save()
        phone.local.plays(listOf("book-file-1"))
        phone.local.shareable = false
        phone.sync.localChanged()
        phone.sync.save()
        tablet.local.plays(listOf("x", "y"))
        tablet.sync.save()
        phone.sync.remoteChanged(server.updatedAt).join()

        // The book is over; music again.
        phone.local.plays(listOf("m", "n"), index = 1)
        phone.local.shareable = true
        phone.sync.localChanged()
        phone.sync.save()

        assertEquals(listOf("m", "n"), server.queueIds)
        assertEquals(1L, server.number("currentIndex"))
        assertEquals("Phone", server.text("changedBy"))
        assertTrue(phone.local.adoptions.isEmpty())
    }
}
