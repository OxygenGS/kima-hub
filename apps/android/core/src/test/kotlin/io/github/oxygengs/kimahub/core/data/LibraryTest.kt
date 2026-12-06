package io.github.oxygengs.kimahub.core.data

import androidx.paging.LoadType
import androidx.paging.PagingState
import androidx.paging.RemoteMediator
import androidx.paging.testing.asSnapshot
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.testConnections
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.last
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The library against a stand-in server, with the real cache database in memory. */
@RunWith(RobolectricTestRunner::class)
@OptIn(androidx.paging.ExperimentalPagingApi::class)
class LibraryTest {
    private val kima = FakeServer()
    private val cache = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LibraryCache::class.java)
        .allowMainThreadQueries().build()
    private var clock = 1_000_000L
    private var signedIn = true
    private val api = testConnections().open(kima.address, key = { "the-key" }).api
    private val library = Library(cache, { api.takeIf { signedIn } }) { clock }

    /** A server with [count] tracks, answering any page of them. */
    private fun serveTracks(count: Int, prefix: String = "Track") {
        kima.on("GET", "/api/library/tracks") { request ->
            val limit = request.url.queryParameter("limit")!!.toInt()
            val offset = request.url.queryParameter("offset")!!.toInt()
            val tracks = (offset until minOf(offset + limit, count)).joinToString(",") { i ->
                """{"id":"t$i","title":"$prefix ${"%04d".format(i)}","duration":200,"album":{"id":"al","title":"Album","artist":{"id":"ar","name":"Artist"}}}"""
            }
            json(200, """{"tracks":[$tracks],"total":$count,"offset":$offset,"limit":$limit}""")
        }
    }

    private fun trackRequests() = kima.requestsTo("/api/library/tracks").map { it.url.queryParameter("offset")!!.toInt() to it.url.queryParameter("limit")!!.toInt() }

    @After
    fun close() {
        cache.close()
        kima.close()
    }

    private suspend fun load(list: String, type: LoadType): RemoteMediator.MediatorResult =
        library.mediator(list).load(type, PagingState(emptyList(), null, library.pagingConfig(list), 0))

    private suspend fun opens(list: String) = library.mediator(list).initialize() == RemoteMediator.InitializeAction.LAUNCH_INITIAL_REFRESH

    private suspend fun cachedTracks() = library.tracksFrom(0, Int.MAX_VALUE)

    private fun ended(result: RemoteMediator.MediatorResult) = (result as RemoteMediator.MediatorResult.Success).endOfPaginationReached

    @Test
    fun `a long list is fetched a page at a time, each page after the last`() = runBlocking {
        serveTracks(450)
        assertTrue("A list never seen is fetched when opened", opens(Library.TRACKS))
        assertFalse(ended(load(Library.TRACKS, LoadType.REFRESH)))
        assertEquals(200, cachedTracks().size)
        assertFalse(ended(load(Library.TRACKS, LoadType.APPEND)))
        assertTrue(ended(load(Library.TRACKS, LoadType.APPEND)))
        assertEquals(listOf(0 to 200, 200 to 200, 400 to 200), trackRequests())

        val all = cachedTracks()
        assertEquals((0 until 450).map { "t$it" }, all.map { it.id })
        assertEquals("Track 0449", all.last().title)
        assertEquals("Artist", all.first().artistName)
    }

    @Test
    fun `a stored page renews the list on screen, also one that has not finished its first read`() = runBlocking {
        serveTracks(450)
        val notReadYet = library.source(Library.TRACKS)()
        val otherList = library.source(Library.ALBUMS)()
        load(Library.TRACKS, LoadType.REFRESH)
        // Checked at once and not after a wait: the database's own notice comes later, and never reaches a
        // list that has not finished its first read. Such a list would stay as empty as it was read.
        assertTrue(notReadYet.invalid)
        assertFalse("A list whose entries did not change is left alone", otherList.invalid)

        val next = library.source(Library.TRACKS)()
        load(Library.TRACKS, LoadType.APPEND)
        assertTrue("The same holds for a following page", next.invalid)
    }

    @Test
    fun `nothing is asked past the end of a list`() = runBlocking {
        serveTracks(200)
        assertTrue(ended(load(Library.TRACKS, LoadType.REFRESH)))
        val asked = kima.requests.size
        assertTrue(ended(load(Library.TRACKS, LoadType.APPEND)))
        assertTrue(ended(load(Library.TRACKS, LoadType.PREPEND)))
        assertEquals(asked, kima.requests.size)
    }

    @Test
    fun `an empty library is an empty list, not an error`() = runBlocking {
        serveTracks(0)
        assertTrue(ended(load(Library.TRACKS, LoadType.REFRESH)))
        assertTrue(cachedTracks().isEmpty())
        assertTrue(library.tracks().asSnapshot().isEmpty())
    }

    @Test
    fun `opening the list again shortly after asks nothing`() = runBlocking {
        serveTracks(120)
        load(Library.TRACKS, LoadType.REFRESH)
        clock += Library.LIST_FRESH_MILLIS - 1
        assertFalse(opens(Library.TRACKS))
        clock += 2
        assertTrue("After that the list is fetched again when opened", opens(Library.TRACKS))
    }

    @Test
    fun `a refreshed list replaces the old one whole`() = runBlocking {
        serveTracks(320)
        load(Library.TRACKS, LoadType.REFRESH)
        load(Library.TRACKS, LoadType.APPEND)
        serveTracks(80, prefix = "Renamed")
        assertTrue(ended(load(Library.TRACKS, LoadType.REFRESH)))
        val now = cachedTracks()
        assertEquals(80, now.size)
        assertTrue(now.all { it.title.startsWith("Renamed") })
    }

    @Test
    fun `when the server cannot be reached the previous state stays`() = runBlocking {
        serveTracks(120)
        load(Library.TRACKS, LoadType.REFRESH)
        kima.on("GET", "/api/library/tracks") { json(503, """{"error":"down"}""") }
        val failed = load(Library.TRACKS, LoadType.REFRESH) as RemoteMediator.MediatorResult.Error
        assertEquals(Failure.Http(503, "down"), (failed.throwable as LoadFailed).failure)
        assertEquals(120, cachedTracks().size)
        assertEquals("Track 0000", cachedTracks().first().title)
    }

    @Test
    fun `a page that fails while scrolling keeps what was loaded`() = runBlocking {
        serveTracks(450)
        load(Library.TRACKS, LoadType.REFRESH)
        kima.close()
        val failed = load(Library.TRACKS, LoadType.APPEND) as RemoteMediator.MediatorResult.Error
        assertTrue((failed.throwable as LoadFailed).failure is Failure.Unreachable)
        assertEquals(200, cachedTracks().size)
    }

    @Test
    fun `the screen's list shows what the cache holds, in order`() = runBlocking {
        serveTracks(450)
        load(Library.TRACKS, LoadType.REFRESH)
        load(Library.TRACKS, LoadType.APPEND)
        load(Library.TRACKS, LoadType.APPEND)
        val shown = library.tracks().asSnapshot { appendScrollWhile { true } }
        assertEquals((0 until 450).map { "t$it" }, shown.map { it.id })
    }

    @Test
    fun `artists and albums are read from the server's own answers`() = runBlocking {
        kima.fixture("GET", "/api/library/artists", "library.artists")
        kima.fixture("GET", "/api/library/albums", "library.albums")
        assertTrue(ended(load(Library.ARTISTS, LoadType.REFRESH)))
        assertTrue(ended(load(Library.ALBUMS, LoadType.REFRESH)))
        assertEquals(listOf("limit=100&offset=0&sortBy=name"), kima.requestsTo("/api/library/artists").map { it.url.encodedQuery })
        assertEquals(listOf("Aurora Fields", "Émile & the Quiet"), library.artists().asSnapshot().map { it.name })
        assertEquals(listOf("First Light", "Low Tide (EP)", "Stille Nacht"), library.albums().asSnapshot().map { it.title })
    }

    @Test
    fun `what plays on after a tapped track comes from the cached list`() = runBlocking {
        serveTracks(300)
        load(Library.TRACKS, LoadType.REFRESH)
        assertEquals(listOf("t150", "t151", "t152"), library.tracksFrom(position = 150, limit = 3).map { it.id })
        assertEquals("Only what has been loaded can be queued", 50, library.tracksFrom(position = 150, limit = 500).size)
        assertEquals(listOf("t150", "t151"), library.tracksFrom(trackId = "t150", limit = 2).map { it.id })
        assertTrue("A track the cache no longer holds starts nothing", library.tracksFrom(trackId = "gone", limit = 2).isEmpty())
    }

    @Test
    fun `album, artist and playlist pages come from the server's own answers`() = runBlocking {
        kima.fixture("GET", "/api/library/albums/contract-album-1", "library.album")
        kima.fixture("GET", "/api/library/artists/contract-artist-1/overview", "library.artist-overview")
        kima.fixture("GET", "/api/playlists", "playlists.list")
        kima.fixture("GET", "/api/playlists/contract-playlist-1", "playlists.detail")
        assertEquals(3, library.album("contract-album-1").last().value!!.tracks.size)
        assertEquals(2, library.artist("contract-artist-1").last().value!!.albums.size)
        assertEquals("Morning", library.playlists().last().value!!.single().name)
        assertEquals(2, library.playlist("contract-playlist-1").last().value!!.tracks.size)
    }

    @Test
    fun `an album page opens from the cache when the server is gone`() = runBlocking {
        kima.fixture("GET", "/api/library/albums/contract-album-1", "library.album")
        library.album("contract-album-1").last()
        clock += 86_400_000
        kima.close()
        val states = library.album("contract-album-1").toList()
        assertEquals("First Light", states.first().value!!.album.title)
        assertTrue(states.first().refreshing)
        assertEquals("First Light", states.last().value!!.album.title)
        assertTrue(states.last().failure is Failure.Unreachable)
    }

    @Test
    fun `a page that does not exist says so`() = runBlocking {
        kima.fixture("GET", "/api/library/albums/no-such-album", "error.not-found")
        val state = library.album("no-such-album").last()
        assertNull(state.value)
        assertEquals(Failure.Http(404, "Album not found"), state.failure)
    }

    @Test
    fun `hidden playlists are left out`() = runBlocking {
        val one = Fixtures.body("playlists.list").removePrefix("[").removeSuffix("]")
        kima.on("GET", "/api/playlists") { json(200, "[$one,${one.replace("contract-playlist-1", "p2").replace("\"isHidden\":false", "\"isHidden\":true")}]") }
        assertEquals(listOf("contract-playlist-1"), library.playlists().last().value!!.map { it.id })
    }

    @Test
    fun `unlinking forgets everything`() = runBlocking {
        serveTracks(120)
        kima.fixture("GET", "/api/library/albums/contract-album-1", "library.album")
        load(Library.TRACKS, LoadType.REFRESH)
        library.album("contract-album-1").last()
        library.clear()
        assertEquals(0, cache.lists().count(Library.TRACKS))
        assertNull(cache.lists().state(Library.TRACKS))
        assertNull(cache.documents().get("album/contract-album-1"))
    }

    @Test
    fun `without a link nothing is asked`() = runBlocking {
        signedIn = false
        val state = library.album("contract-album-1").last()
        assertEquals(Failure.Http(401), state.failure)
        assertTrue(kima.requests.isEmpty())
        assertEquals(Loaded<Nothing>(null, refreshing = true), library.playlists().first())
    }
}
