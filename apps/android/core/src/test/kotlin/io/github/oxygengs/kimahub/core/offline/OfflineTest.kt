package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.albumOf
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.playlistOf
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.sound
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.track
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Saving and removing, and what the screens and the player are told about it. */
@RunWith(RobolectricTestRunner::class)
class OfflineTest {
    private val bench = OfflineBench()
    private val offline = bench.offline

    @After
    fun close() = bench.close()

    private fun serve(vararg ids: String) = ids.forEach { bench.audio(it, sound(1_000, seed = it.hashCode())) }

    @Test
    fun `saving an album queues its playable tracks in order and asks for the download to start`() = runBlocking {
        val album = albumOf("al", "a", "b").let { it.copy(tracks = it.tracks + track("broken", playable = false)) }

        assertEquals(SaveResult.Saved, offline.saveAlbum(album))

        assertEquals(1, bench.kicks.get())
        assertEquals(listOf(track("a"), track("b")), offline.tracksOf("album/al"))
        assertEquals(listOf(SavedState.QUEUED, SavedState.QUEUED, null), listOf("a", "b", "broken").map { bench.state(it) })
        assertEquals("a", bench.db.tracks().nextQueued()!!.trackId)
        assertTrue(offline.isSaved("album/al").first())
        assertFalse(offline.isSaved("album/other").first())
        val group = offline.groups.first().single()
        assertEquals("album/al", group.key)
        assertEquals(GroupKind.ALBUM, group.kind)
        assertEquals("al", group.refId)
        assertEquals("Album al", group.title)
        assertEquals("Artist", group.subtitle)
        assertEquals("cover-al", group.coverArt)
        assertEquals(listOf(2, 0, 0), listOf(group.tracks, group.done, group.failed))
        assertEquals(0L, group.bytes)
        bench.awaitShown("a", SavedState.QUEUED)
        assertNull(offline.trackStates.value["broken"])
    }

    @Test
    fun `the list of saved things shows how far each is`() = runBlocking {
        serve("a", "b")
        offline.saveAlbum(albumOf("al", "a", "b"))
        offline.savePlaylist(playlistOf("p", "b", "c"))

        bench.downloader.runQueue()

        val groups = offline.groups.first().associateBy { it.key }
        assertEquals(setOf("album/al", "playlist/p"), groups.keys)
        assertTrue(groups.getValue("album/al").complete)
        assertEquals(2_000L, groups.getValue("album/al").bytes)
        val playlist = groups.getValue("playlist/p")
        assertEquals("Playlist p", playlist.title)
        assertEquals("listener", playlist.subtitle)
        assertEquals(listOf(2, 1, 0, 1), listOf(playlist.tracks, playlist.done, playlist.failed, playlist.gone))
        assertEquals(1_000L, playlist.bytes)
        assertEquals("a track two groups share is on disk once", 2_000L, offline.bytesUsed.first())
    }

    @Test
    fun `saving again what is saved fetches nothing twice`() = runBlocking {
        serve("a", "b")
        offline.saveAlbum(albumOf("al", "a", "b"))
        bench.downloader.runQueue()

        assertEquals(SaveResult.Saved, offline.saveAlbum(albumOf("al", "a", "b")))

        assertEquals(1, bench.kicks.get())
        assertEquals(SavedState.DONE, bench.state("a"))
        assertEquals(1, offline.groups.first().size)
    }

    @Test
    fun `a track that two saved things share stays when one of them is removed`() = runBlocking {
        serve("a", "b", "c")
        offline.saveAlbum(albumOf("al", "a", "b"))
        offline.savePlaylist(playlistOf("p", "b", "c"))
        bench.downloader.runQueue()

        offline.remove("album/al")

        assertNull(bench.row("a"))
        assertNull(bench.files.finished("a"))
        assertEquals(SavedState.DONE, bench.state("b"))
        assertNotNull(bench.files.finished("b"))
        bench.awaitShown("a", null)
        assertNull(offline.localFile("a"))
        assertNotNull(offline.localFile("b"))
        assertEquals(listOf("playlist/p"), offline.groups.first().map { it.key })

        offline.remove("playlist/p")

        assertTrue(bench.files.ids().isEmpty())
        assertTrue(bench.db.tracks().ids().isEmpty())
        assertEquals(0L, offline.bytesUsed.first())
    }

    @Test
    fun `only a finished download is offered to the player`() = runBlocking {
        serve("a")
        offline.saveTrack(track("a"))
        offline.saveTrack(track("b"))
        bench.files.part("b").writeBytes(sound(10))
        bench.awaitShown("b", SavedState.QUEUED)

        assertNull(offline.localFile("a"))
        assertNull(offline.localFile("b"))
        assertNull(offline.localFile("never-saved"))
        assertNull(offline.localFile("../../etc/passwd"))

        bench.downloader.runQueue()
        bench.awaitShown("a", SavedState.DONE)
        assertEquals(1_000L, offline.localFile("a")!!.length())
        assertNull(offline.localFile("b"))
    }

    @Test
    fun `nothing is saved of something without a playable track, or with an id that cannot name a file`() = runBlocking {
        assertEquals(SaveResult.NothingToSave, offline.saveTrack(track("a", playable = false)))
        assertEquals(SaveResult.NothingToSave, offline.saveAlbum(albumOf("empty")))
        assertEquals(SaveResult.NothingToSave, offline.saveTrack(track("../outside")))

        assertTrue(offline.groups.first().isEmpty())
        assertEquals(0, bench.kicks.get())
    }

    @Test
    fun `a track the server did not have is asked for again when the person saves it again`() = runBlocking {
        offline.saveTrack(track("a"))
        bench.downloader.runQueue()
        assertEquals(SavedState.GONE, bench.state("a"))

        serve("a")
        offline.saveTrack(track("a"))

        assertEquals(SavedState.QUEUED, bench.state("a"))
        assertEquals(2, bench.kicks.get())
    }

    @Test
    fun `when the permission is taken away the downloads go, and what waits to be sent stays`() = runBlocking {
        serve("a", "b")
        offline.saveAlbum(albumOf("al", "a", "b"))
        offline.savePlaylist(playlistOf("p", "b", "c"))
        bench.downloader.runQueue()
        bench.outbox.likeLater("a", true)
        bench.outbox.playLater("a", 200, 5_000)
        assertNotNull(bench.files.finished("a"))

        // Nothing happens as long as the account may.
        offline.enforcePermission()
        assertNotNull(bench.files.finished("a"))

        bench.account = Account(userId = "u", username = "listener", canKeepOffline = false)
        offline.enforcePermission()

        assertTrue(bench.files.ids().isEmpty())
        assertEquals(0L, bench.files.bytesUsed())
        assertTrue(bench.db.tracks().ids().isEmpty())
        assertTrue(offline.groups.first().isEmpty())
        assertTrue(offline.downloadedTracks().isEmpty())
        bench.awaitShown("a", null)
        assertNull(offline.localFile("a"))
        assertEquals(2, bench.outbox.size.first())

        val kicks = bench.kicks.get()
        assertEquals(SaveResult.NotAllowed, offline.saveAlbum(albumOf("al", "a", "b")))
        assertEquals(SaveResult.NotAllowed, offline.savePlaylist(playlistOf("p", "b")))
        assertEquals(SaveResult.NotAllowed, offline.saveTrack(track("a")))
        assertTrue(offline.groups.first().isEmpty())
        assertEquals(kicks, bench.kicks.get())
        assertEquals(QueueResult.Finished, bench.downloader.runQueue())
    }

    @Test
    fun `unlinking the device removes everything, also what waited to be sent`() = runBlocking {
        serve("a")
        offline.saveTrack(track("a"))
        offline.saveTrack(track("b"))
        bench.downloader.runQueue()
        bench.files.part("b").writeBytes(sound(10))
        bench.outbox.likeLater("a", true)
        bench.outbox.playlistAddLater("p", listOf("a"))

        offline.clear()

        assertTrue(bench.files.ids().isEmpty())
        assertTrue(bench.db.tracks().ids().isEmpty())
        assertTrue(offline.groups.first().isEmpty())
        assertEquals(0, bench.outbox.size.first())
        assertTrue(bench.db.outbox().all().isEmpty())
        bench.awaitShown("a", null)
        assertNull(offline.localFile("a"))
    }

    @Test
    fun `saving works again after everything was removed`() = runBlocking {
        serve("a")
        offline.saveTrack(track("a"))
        bench.downloader.runQueue()
        offline.clear()

        assertEquals(SaveResult.Saved, offline.saveTrack(track("a")))
        assertEquals(QueueResult.Finished, bench.downloader.runQueue())

        assertNotNull(bench.files.finished("a"))
    }
}
