package io.github.oxygengs.kimahub.core.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.testConnections
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.last
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Likes against a stand-in server that keeps them as the real one does. */
@RunWith(RobolectricTestRunner::class)
class LikesTest {
    private val kima = FakeServer()
    private val cache = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LibraryCache::class.java)
        .allowMainThreadQueries().build()
    private var clock = 1_000_000L
    private val api = testConnections().open(kima.address, key = { "the-key" }).api
    private val likes = Likes(cache, { api }) { clock }
    private val onServer = CopyOnWriteArraySet<String>()

    private fun serve(vararg trackIds: String) {
        kima.on("GET", "/api/library/liked/ids") { json(200, """{"ids":[${onServer.joinToString(",") { "\"$it\"" }}],"total":${onServer.size}}""") }
        for (id in trackIds) {
            kima.on("PUT", "/api/library/tracks/$id/like") {
                onServer += id
                json(200, """{"trackId":"$id","liked":true,"likedAt":"2026-01-01T12:00:00.000Z"}""")
            }
            kima.on("DELETE", "/api/library/tracks/$id/like") {
                onServer -= id
                json(200, """{"trackId":"$id","liked":false,"likedAt":null}""")
            }
        }
    }

    @After
    fun close() {
        cache.close()
        kima.close()
    }

    @Test
    fun `the hearts are unknown until asked, then what the server says`() = runBlocking {
        onServer += "a"
        serve("a", "b")
        assertNull(likes.ids.value)

        assertTrue(likes.load() is Outcome.Ok)

        assertEquals(setOf("a"), likes.ids.value)
    }

    @Test
    fun `liking tells the server, and so does taking it back`() = runBlocking {
        serve("a", "b")
        likes.load()

        assertEquals(Outcome.Ok(true), likes.set("b", true))
        assertEquals(setOf("b"), likes.ids.value)
        assertEquals(setOf("b"), onServer.toSet())

        assertEquals(Outcome.Ok(false), likes.set("b", false))
        assertEquals(emptySet<String>(), likes.ids.value)
        assertTrue(onServer.isEmpty())
    }

    @Test
    fun `a like the server could not be told is taken back on the screen`() = runBlocking {
        serve("a")
        likes.load()
        kima.on("PUT", "/api/library/tracks/a/like") { json(500, """{"error":"Failed to like track"}""") }

        val answer = likes.set("a", true)

        assertEquals(500, ((answer as Outcome.Failed).failure as Failure.Http).status)
        assertEquals(emptySet<String>(), likes.ids.value)
    }

    @Test
    fun `the heart turns at once, before the server has answered`() = runBlocking {
        serve("a")
        likes.load()
        val arrived = CountDownLatch(1)
        val release = CountDownLatch(1)
        kima.on("PUT", "/api/library/tracks/a/like") {
            arrived.countDown()
            release.await(10, TimeUnit.SECONDS)
            onServer += "a"
            json(200, """{"trackId":"a","liked":true,"likedAt":"2026-01-01T12:00:00.000Z"}""")
        }

        val writing = async(Dispatchers.IO) { likes.set("a", true) }
        withContext(Dispatchers.IO) { assertTrue(arrived.await(10, TimeUnit.SECONDS)) }
        assertEquals(setOf("a"), likes.ids.value)
        // A refresh that lands in between does not put the heart back: the server does not know yet.
        likes.load(force = true)
        assertEquals(setOf("a"), likes.ids.value)

        release.countDown()
        assertEquals(Outcome.Ok(true), writing.await())
        assertEquals(setOf("a"), likes.ids.value)
    }

    @Test
    fun `a quick like and unlike ends as the last of the two, on the screen and on the server`() = runBlocking {
        serve("a")
        likes.load()
        // The first runs here up to its request to the server, so that it is the first for certain;
        // two coroutines merely started one after the other may run in either order.
        val first = async(Dispatchers.IO, start = CoroutineStart.UNDISPATCHED) { likes.set("a", true) }
        val second = async(Dispatchers.IO) { likes.set("a", false) }
        first.await()
        second.await()

        assertEquals(emptySet<String>(), likes.ids.value)
        assertFalse("a" in onServer)
    }

    @Test
    fun `hearts are remembered for the next start, and a server that is away does not empty them`() = runBlocking {
        onServer += "a"
        serve("a")
        likes.load()
        clock += Likes.FRESH_MILLIS + 1
        val gone = FakeServer()
        val unreachable = testConnections().open(gone.address, key = { "the-key" }).api
        gone.close()

        val later = Likes(cache, { unreachable }) { clock }
        val answer = later.load()

        assertTrue((answer as Outcome.Failed).failure is Failure.Unreachable)
        assertEquals(setOf("a"), later.ids.value)
    }

    @Test
    fun `asking again within half a minute does not go to the server`() = runBlocking {
        serve("a")
        likes.load()
        likes.load()
        clock += Likes.FRESH_MILLIS + 1
        likes.load()

        assertEquals(2, kima.requestsTo("/api/library/liked/ids").size)
    }

    @Test
    fun `the liked list is read page by page and renewed after a like`() = runBlocking {
        serve("t0")
        kima.on("GET", "/api/library/liked") { request ->
            val offset = request.url.queryParameter("offset")!!.toInt()
            val limit = request.url.queryParameter("limit")!!.toInt()
            val tracks = (offset until minOf(offset + limit, 230)).joinToString(",") { """{"id":"t$it","title":"Track $it","duration":180,"album":{"id":"al","title":"Album","artist":{"id":"ar","name":"Artist"}}}""" }
            json(200, """{"tracks":[$tracks],"total":230,"offset":$offset,"limit":$limit}""")
        }

        val listed = likes.tracks().last()
        assertEquals(230, listed.value!!.size)
        assertEquals("Artist", listed.value!!.first().artistName)
        assertEquals(listOf("0", "100", "200"), kima.requestsTo("/api/library/liked").map { it.url.queryParameter("offset") })

        // Within its freshness the list comes from the cache; a like makes it stale at once.
        likes.tracks().last()
        assertEquals(3, kima.requestsTo("/api/library/liked").size)
        likes.set("t0", false)
        likes.tracks().last()
        assertEquals(6, kima.requestsTo("/api/library/liked").size)
    }

    @Test
    fun `unlinking the device forgets the hearts`() = runBlocking {
        onServer += "a"
        serve("a")
        likes.load()

        likes.clear()

        assertNull(likes.ids.value)
    }

}
