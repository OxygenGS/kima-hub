package io.github.oxygengs.kimahub.core.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.OfflineBench
import io.github.oxygengs.kimahub.core.offline.OutboxKind
import java.util.concurrent.CopyOnWriteArraySet
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Hearts set without a connection: they stay, and reach the server later. */
@RunWith(RobolectricTestRunner::class)
class LikesLaterTest {
    private val bench = OfflineBench()
    private val kima = bench.kima
    private val cache = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LibraryCache::class.java)
        .allowMainThreadQueries().build()
    private var clock = 1_000_000L

    /** A server that was there once and is not now. */
    private val away: KimaApi = OfflineBench().let { other ->
        other.connection.api.also { other.close() }
    }

    @Volatile
    private var online = true
    private val likes = Likes(cache, { if (online) bench.connection.api else away }, later = bench.outbox) { clock }
    private val onServer = CopyOnWriteArraySet<String>()

    init {
        kima.on("GET", "/api/library/liked/ids") { json(200, """{"ids":[${onServer.joinToString(",") { "\"$it\"" }}],"total":${onServer.size}}""") }
        for (id in listOf("a", "b")) {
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
        bench.close()
    }

    @Test
    fun `a heart set without a connection stays, outlives what the server says, and is sent later`() = runBlocking {
        onServer += "b"
        likes.load()
        online = false

        assertEquals(Outcome.Ok(true), likes.set("a", true))
        assertEquals(Outcome.Ok(false), likes.set("b", false))

        assertEquals(setOf("a"), likes.ids.value)
        assertEquals(2, bench.outbox.size.first())

        // Back online, but nothing sent yet: the server still says the opposite of both.
        online = true
        clock += Likes.FRESH_MILLIS + 1
        assertEquals(Outcome.Ok(Unit), likes.load())
        assertEquals(setOf("a"), likes.ids.value)

        assertEquals(Outcome.Ok(Unit), bench.outbox.flush())
        assertEquals(setOf("a"), onServer.toSet())
        assertEquals(0, bench.outbox.size.first())
        assertEquals(Outcome.Ok(Unit), likes.load(force = true))
        assertEquals(setOf("a"), likes.ids.value)
    }

    @Test
    fun `hearts that wait are shown again after the app was closed, with no server in reach`() = runBlocking {
        onServer += "b"
        likes.load()
        online = false
        likes.set("a", true)
        likes.set("b", false)

        val restarted = Likes(cache, { away }, later = bench.outbox) { clock }
        val answer = restarted.load()

        assertTrue((answer as Outcome.Failed).failure is Failure.Unreachable)
        assertEquals(setOf("a"), restarted.ids.value)
    }

    @Test
    fun `changing one's mind offline leaves one change waiting`() = runBlocking {
        likes.load()
        online = false

        likes.set("a", true)
        likes.set("a", false)

        assertTrue(likes.ids.value!!.isEmpty())
        assertEquals(listOf(OutboxKind.UNLIKE), bench.db.outbox().all().map { it.kind })
    }

    @Test
    fun `a change the server refuses is still taken back, and not kept for later`() = runBlocking {
        likes.load()
        kima.on("PUT", "/api/library/tracks/a/like") { json(500, """{"error":"Failed to like track"}""") }

        val answer = likes.set("a", true)

        assertEquals(500, ((answer as Outcome.Failed).failure as Failure.Http).status)
        assertTrue(likes.ids.value!!.isEmpty())
        assertEquals(0, bench.outbox.size.first())
    }

    @Test
    fun `a change that reaches the server makes an older one that still waits pointless`() = runBlocking {
        likes.load()
        online = false
        likes.set("a", false)
        online = true

        assertEquals(Outcome.Ok(true), likes.set("a", true))
        assertEquals(0, bench.outbox.size.first())
        bench.outbox.flush()

        assertEquals(setOf("a"), onServer.toSet())
        assertEquals(setOf("a"), likes.ids.value)
    }
}
