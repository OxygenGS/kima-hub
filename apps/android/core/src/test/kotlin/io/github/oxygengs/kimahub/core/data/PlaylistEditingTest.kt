package io.github.oxygengs.kimahub.core.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.testConnections
import kotlinx.coroutines.flow.last
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Changing playlists: what is asked of the server, and that the saved copies do not go stale. */
@RunWith(RobolectricTestRunner::class)
class PlaylistEditingTest {
    private val kima = FakeServer()
    private val cache = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LibraryCache::class.java)
        .allowMainThreadQueries().build()
    private val api = testConnections().open(kima.address, key = { "the-key" }).api
    private val library = Library(cache, { api }) { 1_000_000L }

    @After
    fun close() {
        cache.close()
        kima.close()
    }

    private fun serveReads() {
        kima.fixture("GET", "/api/playlists", "playlists.list")
        kima.fixture("GET", "/api/playlists/contract-playlist-1", "playlists.detail")
    }

    private fun reads(path: String) = kima.requests.count { it.method == "GET" && it.url.encodedPath == path }

    @Test
    fun `a new playlist is made with a trimmed name, and the list is asked for again`() = runBlocking {
        serveReads()
        kima.fixture("POST", "/api/playlists", "playlists.create")
        library.playlists().last()

        assertEquals(Outcome.Ok("contract-playlist-new"), library.createPlaylist("  Evening "))

        assertEquals("""{"name":"Evening"}""", kima.requests.last { it.method == "POST" }.body!!.utf8())
        library.playlists().last()
        assertEquals(2, reads("/api/playlists"))
    }

    @Test
    fun `renaming and deleting outdate both the list and the playlist's own page`() = runBlocking {
        serveReads()
        kima.fixture("PUT", "/api/playlists/contract-playlist-1", "playlists.update")
        kima.fixture("DELETE", "/api/playlists/contract-playlist-1", "playlists.delete")
        library.playlists().last()
        library.playlist("contract-playlist-1").last()

        assertEquals(Outcome.Ok(Unit), library.renamePlaylist("contract-playlist-1", "Late evening"))
        library.playlists().last()
        library.playlist("contract-playlist-1").last()
        assertEquals(2, reads("/api/playlists"))
        assertEquals(2, reads("/api/playlists/contract-playlist-1"))

        assertEquals(Outcome.Ok(Unit), library.deletePlaylist("contract-playlist-1"))
        library.playlists().last()
        assertEquals(3, reads("/api/playlists"))
    }

    @Test
    fun `adding tracks says how many were new and how many were there already`() = runBlocking {
        kima.fixture("POST", "/api/playlists/p/items", "playlists.add-tracks")

        val answer = library.addToPlaylist("p", listOf("contract-track-4", "contract-track-1", "contract-track-4"))

        assertEquals(Outcome.Ok(PlaylistAddition(added = 2, alreadyThere = 1)), answer)
        // The same track twice in one go is asked once.
        assertEquals("""{"trackIds":["contract-track-4","contract-track-1"]}""", kima.requestsTo("/api/playlists/p/items").single().body!!.utf8())
    }

    @Test
    fun `a whole library's worth of tracks goes in requests of a thousand, in order`() = runBlocking {
        kima.on("POST", "/api/playlists/p/items") { request ->
            val count = KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject.getValue("trackIds").jsonArray.size
            json(200, """{"added":$count,"duplicated":false,"duplicates":0,"rejected":[]}""")
        }

        val answer = library.addToPlaylist("p", (0 until 2300).map { "t$it" })

        assertEquals(Outcome.Ok(PlaylistAddition(added = 2300)), answer)
        assertEquals(listOf(1000, 1000, 300), kima.requestsTo("/api/playlists/p/items").map { KimaJson.parseToJsonElement(it.body!!.utf8()).jsonObject.getValue("trackIds").jsonArray.size })
    }

    @Test
    fun `a playlist filled by rules refuses, with the server's code`() = runBlocking {
        kima.fixture("POST", "/api/playlists/smart/items", "playlists.read-only")

        val failure = (library.addToPlaylist("smart", listOf("contract-track-1")) as Outcome.Failed).failure as Failure.Http

        assertEquals(409, failure.status)
        assertEquals("SMART_PLAYLIST_READ_ONLY", failure.code)
    }

    @Test
    fun `removing is by track, moving is by entry`() = runBlocking {
        serveReads()
        kima.fixture("DELETE", "/api/playlists/contract-playlist-1/items/contract-track-4", "playlists.remove-track")
        kima.fixture("PATCH", "/api/playlists/contract-playlist-1/items/item-2/move", "playlists.move-item")
        library.playlist("contract-playlist-1").last()

        assertEquals(Outcome.Ok(Unit), library.removeFromPlaylist("contract-playlist-1", "contract-track-4"))
        assertEquals(Outcome.Ok(Unit), library.movePlaylistItem("contract-playlist-1", "item-2", afterItemId = null))
        assertEquals(Outcome.Ok(Unit), library.movePlaylistItem("contract-playlist-1", "item-2", afterItemId = "item-9"))

        val moves = kima.requests.filter { it.method == "PATCH" }.map { it.body!!.utf8() }
        assertEquals(listOf("""{"afterItemId":null}""", """{"afterItemId":"item-9"}"""), moves)
        library.playlist("contract-playlist-1").last()
        assertEquals(2, reads("/api/playlists/contract-playlist-1"))
    }

    @Test
    fun `a change that the server refused leaves the saved copy alone`() = runBlocking {
        serveReads()
        kima.on("PUT", "/api/playlists/contract-playlist-1") { json(403, """{"error":"Not your playlist"}""") }
        library.playlist("contract-playlist-1").last()

        assertTrue(library.renamePlaylist("contract-playlist-1", "Mine now") is Outcome.Failed)

        library.playlist("contract-playlist-1").last()
        assertEquals(1, reads("/api/playlists/contract-playlist-1"))
    }
}
