package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.albumOf
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.playlistOf
import io.github.oxygengs.kimahub.core.offline.OfflineBench.Companion.sound
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The covers of what is saved are on the device with it, and leave with it. */
@RunWith(RobolectricTestRunner::class)
class OfflineCoversTest {
    private val bench = OfflineBench()
    private val folder: File = Files.createTempDirectory("kima-covers").toFile()
    private val root = File(folder, "covers")
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val covers = OfflineCovers(bench.db, root, { if (bench.linked) bench.connection else null }, scope)

    @After
    fun close() {
        scope.cancel()
        bench.close()
        folder.deleteRecursively()
    }

    private fun picture(reference: String) = sound(2_000, seed = reference.hashCode())

    private fun servePictures(status: Int = 200) = bench.kima.on("GET", "/api/library/cover-art") { request ->
        val reference = request.url.queryParameter("url").orEmpty()
        MockResponse.Builder().code(status).addHeader("Content-Type", "image/jpeg").body(Buffer().write(picture(reference))).build()
    }

    private fun asked() = bench.kima.requestsTo("/api/library/cover-art")

    private suspend fun awaitSaved(count: Int) {
        withTimeout(10_000) { covers.saved.first { it.size == count } }
    }

    private fun albumWithTrackCovers() = albumOf("al", "a", "b").let { album ->
        album.copy(tracks = album.tracks.mapIndexed { index, track -> track.copy(coverArt = if (index == 0) "cover-al" else "cover-of-b") })
    }

    @Test
    fun `saving an album fetches its cover and those of its tracks, each once and in one size`() = runBlocking {
        servePictures()
        bench.offline.saveAlbum(albumWithTrackCovers())
        awaitSaved(2)

        assertEquals(setOf("cover-al", "cover-of-b"), asked().map { it.url.queryParameter("url") }.toSet())
        assertEquals(2, asked().size)
        assertTrue(asked().all { it.url.queryParameter("size") == "640" && it.headers["X-API-Key"] == "the-key" })
        assertArrayEquals(picture("cover-al"), covers.file("cover-al")!!.readBytes())
        assertArrayEquals(picture("cover-of-b"), covers.file("cover-of-b")!!.readBytes())
        assertNull(covers.file("cover-of-something-else"))
        assertTrue("Nothing but whole pictures is left in the folder", root.list().orEmpty().none { it.endsWith(".part") })

        // Looking again asks for nothing that is already there.
        covers.sync()
        assertEquals(2, asked().size)
    }

    @Test
    fun `a reference never becomes part of a path`() = runBlocking {
        servePictures()
        val wild = "../../outside/../x.png?a=b"
        bench.offline.saveAlbum(albumOf("al", "a").let { it.copy(album = it.album.copy(coverArt = wild)) })
        awaitSaved(1)

        val file = covers.file(wild)!!
        assertEquals(root.canonicalFile, file.canonicalFile.parentFile)
        assertTrue(Regex("[0-9a-f]{32}").matches(file.name))
        assertEquals(OfflineCovers.name(wild), file.name)
    }

    @Test
    fun `removing what was saved removes its covers, and keeps those something else still needs`() = runBlocking {
        servePictures()
        bench.offline.saveAlbum(albumWithTrackCovers())
        bench.offline.savePlaylist(playlistOf("p", "b").let { list -> list.copy(tracks = list.tracks.map { it.copy(coverArt = "cover-of-b") }) })
        awaitSaved(2)

        bench.offline.remove("album/al")
        awaitSaved(1)
        assertNull(covers.file("cover-al"))
        assertNotNull(covers.file("cover-of-b"))
        assertEquals(1, root.list().orEmpty().size)

        bench.offline.remove("playlist/p")
        awaitSaved(0)
        assertEquals(0, root.list().orEmpty().size)
    }

    @Test
    fun `without the permission the covers go with the downloads`() = runBlocking {
        servePictures()
        bench.offline.saveAlbum(albumWithTrackCovers())
        awaitSaved(2)

        bench.account = Account(userId = "u", username = "listener", canKeepOffline = false)
        bench.offline.enforcePermission()

        awaitSaved(0)
        assertNull(covers.file("cover-al"))
        assertEquals(0, root.list().orEmpty().size)
    }

    @Test
    fun `unlinking the device forgets every cover`() = runBlocking {
        servePictures()
        bench.offline.saveAlbum(albumWithTrackCovers())
        awaitSaved(2)

        covers.clear()

        assertEquals(emptySet<String>(), covers.saved.value)
        assertTrue(!root.exists())
    }

    @Test
    fun `a cover that could not be fetched is fetched the next time, and one the server refuses is left out`() = runBlocking {
        bench.linked = false
        bench.offline.saveAlbum(albumWithTrackCovers())
        covers.sync()
        assertEquals(0, asked().size)
        assertEquals(emptySet<String>(), covers.saved.value)

        bench.linked = true
        bench.kima.on("GET", "/api/library/cover-art") { request ->
            if (request.url.queryParameter("url") == "cover-al") MockResponse.Builder().code(404).build()
            else MockResponse.Builder().code(200).body(Buffer().write(picture("cover-of-b"))).build()
        }
        covers.sync()

        assertNull(covers.file("cover-al"))
        assertNotNull(covers.file("cover-of-b"))
    }

    @Test
    fun `covers that are on the device are known again after the app was closed`() = runBlocking {
        servePictures()
        bench.offline.saveAlbum(albumWithTrackCovers())
        awaitSaved(2)
        bench.kima.close()

        val again = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        try {
            val later = OfflineCovers(bench.db, root, { bench.connection }, again)
            withTimeout(10_000) { later.saved.first { it.size == 2 } }
            assertArrayEquals(picture("cover-al"), later.file("cover-al")!!.readBytes())
        } finally {
            again.cancel()
        }
    }
}
