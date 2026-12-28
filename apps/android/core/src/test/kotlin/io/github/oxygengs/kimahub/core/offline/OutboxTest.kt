package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * What was done without a connection, sent to a stand-in server that keeps likes, plays and playlists
 * the way the real one does: a second identical request changes nothing.
 */
@RunWith(RobolectricTestRunner::class)
class OutboxTest {
    private val bench = OfflineBench()
    private val outbox = bench.outbox
    private val kima = bench.kima

    private val liked = CopyOnWriteArraySet<String>()
    private val plays = CopyOnWriteArrayList<String>()
    private val inPlaylist = CopyOnWriteArrayList<String>()

    /** How many of the next answers get lost on the way back, after the server did its work. */
    private val answersToLose = AtomicInteger()

    @After
    fun close() = bench.close()

    private fun MockResponse.orLost(): MockResponse =
        if (answersToLose.getAndUpdate { maxOf(0, it - 1) } > 0) MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() else this

    private fun serveLikes(vararg trackIds: String) {
        for (id in trackIds) {
            kima.on("PUT", "/api/library/tracks/$id/like") {
                liked += id
                json(200, """{"trackId":"$id","liked":true,"likedAt":"2026-01-01T12:00:00.000Z"}""").orLost()
            }
            kima.on("DELETE", "/api/library/tracks/$id/like") {
                liked -= id
                json(200, """{"trackId":"$id","liked":false,"likedAt":null}""").orLost()
            }
        }
    }

    /** Counts a play once per track and moment, as the server does. */
    private fun servePlays() {
        kima.on("POST", "/api/plays") { request ->
            val body = KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject
            val play = "${body.getValue("trackId").jsonPrimitive.content}@${body.getValue("playedAt").jsonPrimitive.content}"
            val answer = if (play in plays) {
                json(200, """{"recorded":false,"reason":"duplicate"}""")
            } else {
                plays += play
                json(200, """{"recorded":true,"playId":"play-${plays.size}"}""")
            }
            answer.orLost()
        }
    }

    private fun servePlaylist(id: String) {
        kima.on("POST", "/api/playlists/$id/items") { request ->
            val ids = KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject.getValue("trackIds").jsonArray.map { it.jsonPrimitive.content }
            val new = ids.filter { it !in inPlaylist }
            inPlaylist += new
            json(200, """{"added":${new.size},"duplicates":${ids.size - new.size},"skipped":0}""").orLost()
        }
        kima.otherwise { request ->
            val prefix = "/api/playlists/$id/items/"
            if (request.method != "DELETE" || !request.url.encodedPath.startsWith(prefix)) return@otherwise null
            val track = request.url.encodedPath.removePrefix(prefix)
            if (inPlaylist.remove(track)) json(200, """{"success":true,"removed":1}""").orLost() else json(404, """{"error":"Track not in playlist"}""")
        }
    }

    private fun sent(): List<String> = kima.requests.map { "${it.method} ${it.url.encodedPath}" }

    private suspend fun waiting(): List<OutboxEntry> = bench.db.outbox().all()

    @Test
    fun `a like and an unlike made offline are one request, the later of the two`() = runBlocking {
        serveLikes("a")
        outbox.likeLater("a", true)
        outbox.likeLater("a", false)
        assertEquals(1, outbox.size.first())

        assertEquals(Outcome.Ok(Unit), outbox.flush())

        assertEquals(listOf("DELETE /api/library/tracks/a/like"), sent())
        assertTrue(liked.isEmpty())
        assertEquals(0, outbox.size.first())
    }

    @Test
    fun `changing one's mind about one track leaves the others alone`() = runBlocking {
        serveLikes("a", "b")
        outbox.likeLater("a", false)
        outbox.likeLater("b", true)
        outbox.likeLater("a", true)

        outbox.flush()

        assertEquals(listOf("PUT /api/library/tracks/b/like", "PUT /api/library/tracks/a/like"), sent())
        assertEquals(setOf("a", "b"), liked.toSet())
    }

    @Test
    fun `when the answer is lost the entry is sent again, and its effect is there once`() = runBlocking {
        serveLikes("a")
        servePlays()
        servePlaylist("p")
        val later: List<suspend () -> Unit> = listOf(
            { outbox.likeLater("a", true) },
            { outbox.playLater("a", 200, 1_767_268_800_000) },
            { outbox.playlistAddLater("p", listOf("a")) },
        )

        // Each of the three is handled by the server, and its answer is dropped on the way back once.
        for (doLater in later) {
            doLater()
            answersToLose.set(1)
            val answer = outbox.flush()
            assertTrue((answer as Outcome.Failed).failure is Failure.Unreachable)
            assertEquals("the entry stays until the server has answered it", 1, waiting().single().attempts)
            assertEquals(Outcome.Ok(Unit), outbox.flush())
            assertEquals(0, outbox.size.first())
        }

        assertEquals(0, outbox.size.first())
        assertEquals(setOf("a"), liked.toSet())
        assertEquals("the second report was answered as a duplicate", listOf("a@2026-01-01T12:00:00Z"), plays.toList())
        assertEquals(listOf("a"), inPlaylist.toList())
        assertEquals(2, sent().count { it == "PUT /api/library/tracks/a/like" })
        assertEquals(2, sent().count { it == "POST /api/plays" })
        assertEquals(2, sent().count { it == "POST /api/playlists/p/items" })
    }

    @Test
    fun `a play says how long and when, and one the server does not count is done with all the same`() = runBlocking {
        servePlays()
        plays += "a@2026-01-01T12:00:00Z"
        outbox.playLater("a", 200, 1_767_268_800_000)
        outbox.playLater("b", 31, 1_767_268_860_000)

        assertEquals(Outcome.Ok(Unit), outbox.flush())

        assertEquals(0, outbox.size.first())
        assertEquals(listOf("a@2026-01-01T12:00:00Z", "b@2026-01-01T12:01:00Z"), plays.toList())
        assertEquals("""{"trackId":"b","secondsListened":31,"playedAt":"2026-01-01T12:01:00Z"}""", kima.requests.last().body!!.utf8())
    }

    @Test
    fun `a play the server refuses for good is not sent for ever`() = runBlocking {
        val answers = mutableListOf(json(404, """{"recorded":false,"reason":"unknown-track"}"""), json(400, """{"error":"Too long ago"}"""))
        kima.on("POST", "/api/plays") { answers.removeAt(0) }
        outbox.playLater("gone", 200, 5_000)
        outbox.playLater("ancient", 200, 6_000)

        assertEquals(Outcome.Ok(Unit), outbox.flush())

        assertEquals(2, sent().size)
        assertEquals(0, outbox.size.first())
    }

    @Test
    fun `an entry the server fails on every time is given up, so what waits behind it is sent`() = runBlocking {
        serveLikes("b")
        kima.on("PUT", "/api/library/tracks/a/like") { json(500, """{"error":"Failed to like track"}""") }
        outbox.likeLater("a", true)
        outbox.likeLater("b", true)

        repeat(7) { assertTrue(outbox.flush() is Outcome.Failed) }
        assertEquals("Still waiting, in order", 2, outbox.size.first())

        assertEquals(Outcome.Ok(Unit), outbox.flush())
        assertEquals(listOf("b"), liked.toList())
        assertEquals(0, outbox.size.first())
    }

    @Test
    fun `a server in trouble keeps the entry and everything behind it for later`() = runBlocking {
        serveLikes("b")
        kima.on("PUT", "/api/library/tracks/a/like") { json(500, """{"error":"Failed to like track"}""") }
        outbox.likeLater("a", true)
        outbox.likeLater("b", true)

        val answer = outbox.flush()

        assertEquals(500, ((answer as Outcome.Failed).failure as Failure.Http).status)
        assertEquals(listOf("PUT /api/library/tracks/a/like"), sent())
        assertEquals(listOf(1, 0), waiting().map { it.attempts })

        serveLikes("a")
        assertEquals(Outcome.Ok(Unit), outbox.flush())
        assertEquals(setOf("a", "b"), liked.toSet())
        assertEquals(0, outbox.size.first())
    }

    @Test
    fun `what can never be done is dropped and does not hold up the rest`() = runBlocking {
        serveLikes("b")
        servePlaylist("p")
        kima.on("POST", "/api/playlists/theirs/items") { json(403, """{"error":"Not your playlist","code":"PLAYLIST_READ_ONLY"}""") }
        outbox.likeLater("deleted", true)
        outbox.playlistAddLater("theirs", listOf("a"))
        outbox.playlistAddLater("deleted-playlist", listOf("a"))
        outbox.playlistRemoveLater("p", "never-there")
        outbox.likeLater("b", true)

        assertEquals(Outcome.Ok(Unit), outbox.flush())

        assertEquals(5, sent().size)
        assertEquals(0, outbox.size.first())
        assertEquals(setOf("b"), liked.toSet())
    }

    @Test
    fun `a refused key stops the sending and keeps everything`() = runBlocking {
        kima.on("PUT", "/api/library/tracks/a/like") { json(401, """{"error":"Not authenticated"}""") }
        outbox.likeLater("a", true)
        outbox.likeLater("b", true)

        assertEquals(401, ((outbox.flush() as Outcome.Failed).failure as Failure.Http).status)

        assertEquals(1, sent().size)
        assertEquals(listOf(0, 0), waiting().map { it.attempts })
    }

    @Test
    fun `nothing is sent, and nothing lost, while the device is not linked or the server is away`() = runBlocking {
        outbox.likeLater("a", true)
        bench.linked = false
        assertEquals(401, ((outbox.flush() as Outcome.Failed).failure as Failure.Http).status)

        bench.linked = true
        kima.close()
        assertTrue((outbox.flush() as Outcome.Failed).failure is Failure.Unreachable)

        assertEquals(1, outbox.size.first())
        assertEquals(1, waiting().single().attempts)
    }

    @Test
    fun `everything is sent in the order it was done`() = runBlocking {
        serveLikes("a", "b")
        servePlays()
        servePlaylist("p")
        outbox.playLater("a", 200, 1_000)
        outbox.likeLater("a", true)
        outbox.playlistAddLater("p", listOf("a", "b", "a"))
        outbox.playLater("b", 100, 2_000)
        outbox.likeLater("b", true)
        outbox.playlistRemoveLater("p", "a")
        assertEquals("the adding of a was replaced by its removal", 6, outbox.size.first())

        assertEquals(Outcome.Ok(Unit), outbox.flush())

        assertEquals(
            listOf(
                "POST /api/plays",
                "PUT /api/library/tracks/a/like",
                "POST /api/playlists/p/items",
                "POST /api/plays",
                "PUT /api/library/tracks/b/like",
                "DELETE /api/playlists/p/items/a",
            ),
            sent(),
        )
        assertEquals("added offline and removed again: only the removal was sent, and b stays", listOf("b"), inPlaylist.toList())
    }

    @Test
    fun `removing a track and adding it back sends only the adding`() = runBlocking {
        servePlaylist("p")
        inPlaylist += "a"
        outbox.playlistRemoveLater("p", "a")
        outbox.playlistAddLater("p", listOf("a"))
        outbox.playlistRemoveLater("other", "a")

        outbox.flush()

        assertEquals(listOf("POST /api/playlists/p/items", "DELETE /api/playlists/other/items/a"), sent())
        assertEquals(listOf("a"), inPlaylist.toList())
    }

    @Test
    fun `two calls at once send each entry once`() = runBlocking {
        serveLikes("a", "b", "c", "d")
        servePlays()
        for (id in listOf("a", "b", "c", "d")) {
            outbox.likeLater(id, true)
            outbox.playLater(id, 200, 1_000)
        }

        val first = async(Dispatchers.IO) { outbox.flush() }
        val second = async(Dispatchers.IO) { outbox.flush() }

        assertEquals(Outcome.Ok(Unit), first.await())
        assertEquals(Outcome.Ok(Unit), second.await())
        assertEquals(8, sent().size)
        assertEquals(4, sent().count { it == "POST /api/plays" })
        assertEquals(4, sent().distinct().count { it.endsWith("/like") })
        assertEquals(4, plays.size)
        assertNull(bench.db.outbox().oldest())
    }

    @Test
    fun `something done while a flush runs is sent too, after what came before it`() = runBlocking {
        serveLikes("a")
        kima.on("PUT", "/api/library/tracks/b/like") {
            runBlocking { outbox.likeLater("a", false) }
            json(200, """{"trackId":"b","liked":true}""")
        }
        outbox.likeLater("a", true)
        outbox.likeLater("b", true)

        assertEquals(Outcome.Ok(Unit), outbox.flush())

        assertEquals(listOf("PUT /api/library/tracks/a/like", "PUT /api/library/tracks/b/like", "DELETE /api/library/tracks/a/like"), sent())
        assertTrue(liked.isEmpty())
    }
}
