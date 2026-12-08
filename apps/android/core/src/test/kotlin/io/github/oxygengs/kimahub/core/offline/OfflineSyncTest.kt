package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.albumOf
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.playlistOf
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.sound
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.track
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** What is saved follows the server: playlists always, albums when the library changed. */
@RunWith(RobolectricTestRunner::class)
class OfflineSyncTest {
    private val bench = OfflineBench()
    private val offline = bench.offline
    private val sync = bench.sync

    @After
    fun close() = bench.close()

    private fun serve(vararg ids: String) = ids.forEach { bench.audio(it, sound(1_000, seed = it.hashCode())) }

    private fun asked(path: String) = bench.kima.requestsTo(path).size

    @Test
    fun `a saved playlist is read again every time and follows what the server has`() = runBlocking {
        serve("a", "b", "c")
        offline.savePlaylist(playlistOf("p", "a", "b"))
        bench.downloader.runQueue()
        val kicks = bench.kicks.get()
        bench.playlist("p", "c", "b", name = "Renamed")

        assertEquals(Outcome.Ok(Unit), sync.run())

        assertEquals(listOf("c", "b"), offline.tracksOf("playlist/p").map { it.id })
        assertEquals("Renamed", offline.groups.first().single().title)
        assertEquals(SavedState.QUEUED, bench.state("c"))
        assertEquals("there is something new to fetch", kicks + 1, bench.kicks.get())
        assertNull("what the playlist dropped leaves the device", bench.row("a"))
        assertNull(bench.files.finished("a"))
        assertEquals(SavedState.DONE, bench.state("b"))
        assertEquals(bench.clock, bench.db.groups().get("playlist/p")!!.checkedAt)

        sync.run()
        sync.run()
        assertEquals(3, asked("/api/playlists/p"))
        assertEquals("nothing new, nothing to start", kicks + 1, bench.kicks.get())
        assertEquals("no album is saved, so the revision is of no interest", 0, asked("/api/library/revision"))
    }

    @Test
    fun `a playlist deleted on the server is no longer kept, except for tracks something else needs`() = runBlocking {
        serve("a", "b", "c")
        bench.revision("r1")
        bench.album("al", "b", "c")
        offline.savePlaylist(playlistOf("p", "a", "b"))
        offline.saveAlbum(albumOf("al", "b", "c"))
        bench.downloader.runQueue()

        // The stand-in server answers 404 for a playlist it was not given.
        assertEquals(Outcome.Ok(Unit), sync.run())

        assertEquals(listOf("album/al"), offline.groups.first().map { it.key })
        assertNull(bench.row("a"))
        assertNull(bench.files.finished("a"))
        assertNotNull(bench.files.finished("b"))
        assertNotNull(bench.files.finished("c"))
    }

    @Test
    fun `a playlist of somebody else's that is no longer shared is no longer kept, and does not hold up the rest`() = runBlocking {
        serve("a", "b")
        bench.revision("r1")
        bench.album("al", "b")
        offline.savePlaylist(playlistOf("p", "a"))
        offline.saveAlbum(albumOf("al", "b"))
        bench.downloader.runQueue()
        bench.kima.on("GET", "/api/playlists/p") { FakeServer.json(403, """{"error":"Access denied"}""") }

        assertEquals(Outcome.Ok(Unit), sync.run())

        assertEquals(listOf("album/al"), offline.groups.first().map { it.key })
        assertNull(bench.files.finished("a"))
        assertNotNull(bench.files.finished("b"))
        assertEquals("the albums were still compared", 1, asked("/api/library/revision"))
    }

    @Test
    fun `saved albums are read again only when the library revision changed`() = runBlocking {
        bench.revision("r1")
        bench.album("al", "a", "b")
        offline.saveAlbum(albumOf("al", "a"))

        // Never compared since it was saved: read once, whatever the revision.
        sync.run()
        assertEquals(1, asked("/api/library/albums/al"))
        assertEquals(listOf("a", "b"), offline.tracksOf("album/al").map { it.id })

        sync.run()
        sync.run()
        assertEquals(1, asked("/api/library/albums/al"))
        assertEquals(3, asked("/api/library/revision"))

        bench.revision("r2")
        bench.album("al", "b")
        sync.run()
        assertEquals(2, asked("/api/library/albums/al"))
        assertEquals(listOf("b"), offline.tracksOf("album/al").map { it.id })
        assertNull(bench.row("a"))

        sync.run()
        assertEquals(2, asked("/api/library/albums/al"))
    }

    @Test
    fun `a server too old to give a revision has its albums read every time`() = runBlocking {
        bench.album("al", "a")
        offline.saveAlbum(albumOf("al", "a"))

        assertEquals(Outcome.Ok(Unit), sync.run())
        assertEquals(Outcome.Ok(Unit), sync.run())

        assertEquals(2, asked("/api/library/albums/al"))
    }

    @Test
    fun `an album deleted on the server is no longer kept`() = runBlocking {
        serve("a")
        bench.revision("r1")
        offline.saveAlbum(albumOf("al", "a"))
        bench.downloader.runQueue()

        assertEquals(Outcome.Ok(Unit), sync.run())

        assertTrue(offline.groups.first().isEmpty())
        assertTrue(bench.files.ids().isEmpty())
    }

    @Test
    fun `a track that turned out to be gone leaves the album that no longer has it`() = runBlocking {
        serve("b")
        bench.revision("r1")
        bench.album("al", "a", "b")
        offline.saveAlbum(albumOf("al", "a", "b"))
        sync.run()
        bench.downloader.runQueue()
        assertEquals(SavedState.GONE, bench.state("a"))

        // The revision is the one already seen, but the missing track says the album is not what it was.
        bench.album("al", "b")
        assertEquals(Outcome.Ok(Unit), sync.run())

        assertNull(bench.row("a"))
        assertEquals(listOf("b"), offline.tracksOf("album/al").map { it.id })
        assertTrue(offline.groups.first().single().complete)
    }

    @Test
    fun `a gone track the server still lists is not asked for again on every comparison`() = runBlocking {
        bench.playlist("p", "a")
        offline.savePlaylist(playlistOf("p", "a"))
        bench.downloader.runQueue()
        val kicks = bench.kicks.get()

        sync.run()

        assertEquals(SavedState.GONE, bench.state("a"))
        assertEquals(kicks, bench.kicks.get())
    }

    @Test
    fun `a single saved track that is gone from the server is no longer kept`() = runBlocking {
        serve("b")
        offline.saveTrack(track("a"))
        offline.saveTrack(track("b"))
        bench.downloader.runQueue()

        assertEquals(Outcome.Ok(Unit), sync.run())

        assertEquals(listOf("track/b"), offline.groups.first().map { it.key })
        assertNull(bench.row("a"))
    }

    @Test
    fun `a downloaded track whose file the server lost keeps playing from the device`() = runBlocking {
        serve("a")
        offline.savePlaylist(playlistOf("p", "a"))
        bench.downloader.runQueue()
        bench.kima.on("GET", "/api/playlists/p") {
            json(200, """{"id":"p","name":"Playlist p","items":[{"id":"i","type":"track","rank":"a","track":{"id":"a","title":"Track a","missingSince":"2026-01-01T00:00:00.000Z"}}]}""")
        }

        sync.run()

        assertEquals(SavedState.DONE, bench.state("a"))
        assertNotNull(bench.files.finished("a"))
    }

    @Test
    fun `without a connection nothing is changed and the failure is told`() = runBlocking {
        serve("a")
        offline.savePlaylist(playlistOf("p", "a"))
        offline.saveAlbum(albumOf("al", "a"))
        bench.downloader.runQueue()
        bench.kima.close()

        val answer = sync.run()

        assertTrue((answer as Outcome.Failed).failure is Failure.Unreachable)
        assertEquals(2, offline.groups.first().size)
        assertNotNull(bench.files.finished("a"))
    }

    @Test
    fun `a server in trouble removes nothing either`() = runBlocking {
        serve("a")
        offline.savePlaylist(playlistOf("p", "a"))
        bench.downloader.runQueue()
        bench.kima.on("GET", "/api/playlists/p") { json(500, """{"error":"Failed"}""") }

        val answer = sync.run()

        assertEquals(500, ((answer as Outcome.Failed).failure as Failure.Http).status)
        assertEquals(1, offline.groups.first().size)
        assertNotNull(bench.files.finished("a"))
    }

    @Test
    fun `a comparison that stopped half way reads the albums again the next time`() = runBlocking {
        bench.revision("r1")
        bench.album("one", "a")
        bench.album("two", "b")
        offline.saveAlbum(albumOf("one", "a"))
        offline.saveAlbum(albumOf("two", "b"))
        sync.run()
        bench.revision("r2")
        bench.kima.on("GET", "/api/library/albums/two") { json(503, """{"error":"Busy"}""") }

        assertTrue(sync.run() is Outcome.Failed)
        bench.album("two", "b", "c")
        assertEquals(Outcome.Ok(Unit), sync.run())

        assertEquals(listOf("b", "c"), offline.tracksOf("album/two").map { it.id })
    }

    @Test
    fun `the permission is looked at first, and without it everything saved goes`() = runBlocking {
        serve("a")
        bench.playlist("p", "a")
        offline.savePlaylist(playlistOf("p", "a"))
        bench.downloader.runQueue()
        bench.account = Account(userId = "u", username = "listener", canKeepOffline = false)

        assertEquals(Outcome.Ok(Unit), sync.run())

        assertTrue(offline.groups.first().isEmpty())
        assertTrue(bench.files.ids().isEmpty())
        assertEquals(0, asked("/api/playlists/p"))
    }

    @Test
    fun `a device that is not linked has nothing to compare with`() = runBlocking {
        offline.saveTrack(track("a"))
        bench.linked = false

        assertEquals(401, ((sync.run() as Outcome.Failed).failure as Failure.Http).status)
    }
}
