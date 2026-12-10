package io.github.oxygengs.kimahub.player

import android.content.Context
import android.os.Bundle
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaBrowser
import androidx.media3.session.MediaConstants
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.SessionError
import androidx.media3.test.utils.TestExoPlayerBuilder
import androidx.media3.test.utils.robolectric.RobolectricUtil
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.google.common.util.concurrent.ListenableFuture
import io.github.oxygengs.kimahub.core.data.Audiobooks
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Podcasts
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineDb
import io.github.oxygengs.kimahub.core.offline.OfflineFiles
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SavedState
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The library as a car sees it: a media browser connected to a session that answers with the real tree,
 * which reads the real stores, which ask the stand-in server. What is checked is what arrives on the
 * browser's side.
 */
@RunWith(RobolectricTestRunner::class)
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class CarBrowseTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val kima = FakeKima()
    private val served = FakeLibrary(kima)
    private val base = ConnectionFactory.baseClient().newBuilder().retryOnConnectionFailure(false).build()
    private val connection = ConnectionFactory(base, ClientIdentity("test")).open(ServerAddress.of(kima.server.url("/")), key = { THE_KEY })

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val background = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val cache = Room.inMemoryDatabaseBuilder(context, LibraryCache::class.java).allowMainThreadQueries().build()
    private val db = Room.inMemoryDatabaseBuilder(context, OfflineDb::class.java).allowMainThreadQueries().build()
    private val settings by lazy { OfflineSettings(PreferenceDataStoreFactory.create(scope = background) { File(folder.root, "offline.preferences_pb") }, background) }
    private val files by lazy { OfflineFiles(File(folder.root, "offline")) { 64L * 1024 * 1024 * 1024 } }
    private val offline by lazy { Offline(db, files, settings, { account }, background) }
    private val downloader by lazy { Downloader(db, files, settings, { connection }, retryPauseMillis = 0) }

    private var account: Account? = Account(userId = "u", username = "listener", apiLevel = 4, capabilities = setOf("likes", "podcasts", "audiobooks"))
    private var noConnection = false
    private var trusted = true
    private var kept = SavedQueue()

    private val covers by lazy { CarCovers("test.covers", File(folder.root, "car-covers"), File(folder.root, "names"), { connection }) }
    private val tree by lazy {
        BrowseTree(
            account = { account },
            offline = { noConnection },
            library = Library(cache, { connection.api }),
            listening = Listening(cache, { connection.api }),
            likes = Likes(cache, { connection.api }),
            podcasts = Podcasts(cache, { connection.api }),
            audiobooks = Audiobooks(cache, { connection.api }, { account }),
            saved = offline,
            labels = { it.name },
            covers = { covers.uriFor(it) },
            continuing = { kept.tracks.getOrNull(kept.index) },
        )
    }
    private val player by lazy { TestExoPlayerBuilder(context).build() }
    private val session by lazy {
        MediaLibrarySession.Builder(context, SpokenSessionPlayer(player), object : BrowseCallback(tree, scope, { trusted }, { kept }, { notes += it }) {}).build()
    }
    private val notes = java.util.concurrent.CopyOnWriteArrayList<String>()
    private val found = ArrayList<Pair<String, Int>>()
    private val browser by lazy {
        val listener = object : MediaBrowser.Listener {
            override fun onSearchResultChanged(browser: MediaBrowser, query: String, itemCount: Int, params: LibraryParams?) {
                found += query to itemCount
            }
        }
        MediaBrowser.Builder(context, session.token).setListener(listener).buildAsync().await()
    }

    @After
    fun close() {
        runCatching { browser.release() }
        session.release()
        player.release()
        scope.cancel()
        background.cancel()
        cache.close()
        db.close()
        kima.close()
    }

    private fun <T> ListenableFuture<T>.await(): T {
        RobolectricUtil.runMainLooperUntil { isDone }
        return get()
    }

    private fun children(parent: String, page: Int = 0, pageSize: Int = Int.MAX_VALUE): List<MediaItem> {
        val result = browser.getChildren(parent, page, pageSize, null).await()
        assertEquals("Listing $parent", LibraryResult.RESULT_SUCCESS, result.resultCode)
        return result.value!!
    }

    private fun ids(parent: String) = children(parent).map { it.mediaId }

    private fun titles(parent: String) = children(parent).map { it.mediaMetadata.title.toString() }

    /** Chooses [mediaId] as a car does, and gives the queue that came of it. */
    private fun choose(mediaId: String): List<String> {
        return handOver(MediaItem.Builder().setMediaId(mediaId).build())
    }

    private fun queue() = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaId }

    /**
     * Hands [item] to the session and waits for what the service makes of it: it notes that it found a
     * queue, found nothing, or refused, and a queue it found is then put in the player.
     */
    private fun handOver(item: MediaItem): List<String> {
        val before = queue()
        val noted = notes.size
        browser.setMediaItem(item)
        browser.prepare()
        RobolectricUtil.runMainLooperUntil { notes.size > noted }
        if (" entries to play" in notes.last()) RobolectricUtil.runMainLooperUntil { queue() != before || queue().size == notes.last().substringAfter("car: ").substringBefore(" ").toInt() && player.playbackState != Player.STATE_IDLE }
        org.robolectric.shadows.ShadowLooper.idleMainLooper()
        return queue()
    }

    /** Puts an album on the device, the way the app does: saved, then fetched by the downloader. */
    private fun download(album: Int, vararg numbers: Int) = runBlocking {
        val tracks = numbers.map { Track(id = "al${album}t$it", title = "Track $it of album $album", albumId = "al$album", durationSeconds = FakeKima.SECONDS) }
        offline.saveAlbum(AlbumDetail(Album(id = "al$album", title = "Album $album", artistName = "Artist"), tracks))
        assertEquals(QueueResult.Finished, downloader.runQueue())
        withTimeout(10_000) { offline.trackStates.first { states -> tracks.all { states[it.id] == SavedState.DONE } } }
    }

    @Test
    fun `the root shows every branch the account has`() {
        val root = browser.getLibraryRoot(null).await()

        assertEquals(LibraryResult.RESULT_SUCCESS, root.resultCode)
        assertEquals(BrowseIds.ROOT, root.value!!.mediaId)
        assertEquals(true, root.params!!.extras.getBoolean("android.media.browse.SEARCH_SUPPORTED"))
        assertEquals(listOf("Home", "Playlists", "Albums", "Artists", "Podcasts", "Audiobooks", "Downloads"), titles(BrowseIds.ROOT))
        assertTrue(children(BrowseIds.ROOT).all { it.mediaMetadata.isBrowsable == true && it.mediaMetadata.isPlayable == false })
    }

    @Test
    fun `a car with four tabs gets three, and the lists one level down`() {
        val asked = LibraryParams.Builder().setExtras(Bundle().apply { putInt(MediaConstants.EXTRAS_KEY_ROOT_CHILDREN_LIMIT, 4) }).build()
        val root = browser.getLibraryRoot(asked).await()

        assertEquals(BrowseIds.ROOT_COMPACT, root.value!!.mediaId)
        assertEquals(listOf("Home", "Library", "Downloads"), titles(BrowseIds.ROOT_COMPACT))
        assertEquals(listOf("Playlists", "Albums", "Artists", "Podcasts", "Audiobooks"), titles(BrowseIds.LIBRARY))
    }

    @Test
    fun `albums come in the pages that are asked for, as tiles with a picture of the app's own`() {
        val first = children(BrowseIds.ALBUMS, page = 0, pageSize = 50)
        val third = children(BrowseIds.ALBUMS, page = 2, pageSize = 50)
        val beyond = children(BrowseIds.ALBUMS, page = 3, pageSize = 50)

        assertEquals((0 until 50).map { "browse/album/al$it" }, first.map { it.mediaId })
        assertEquals((100 until 130).map { "browse/album/al$it" }, third.map { it.mediaId })
        assertEquals(emptyList<MediaItem>(), beyond)
        assertEquals("Album 000", first.first().mediaMetadata.title)
        assertEquals("Artist 0", first.first().mediaMetadata.artist)
        val folder = children(BrowseIds.ROOT).first { it.mediaId == BrowseIds.ALBUMS }
        assertEquals(MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM, folder.mediaMetadata.extras!!.getInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE))
        val picture = first.first().mediaMetadata.artworkUri!!
        assertEquals("content", picture.scheme)
        assertEquals("test.covers", picture.authority)
        assertFalse("The address of a picture says nothing about the server", picture.toString().contains(kima.server.hostName) || picture.toString().contains(THE_KEY) || picture.toString().contains("cover-al0"))
    }

    @Test
    fun `a car that does not ask in pages gets the whole list, a hundred per request to the server`() {
        assertEquals(130, children(BrowseIds.ALBUMS).size)
        assertEquals(listOf("100", "100"), kima.requests.filter { it.url.encodedPath == "/api/library/albums" }.map { it.url.queryParameter("limit") })
    }

    @Test
    fun `an artist opens into albums, an album into its tracks, without the ones whose file is lost`() {
        served.missing += "al1t2"

        assertEquals(listOf("browse/artist/ar0", "browse/artist/ar1", "browse/artist/ar2"), ids(BrowseIds.ARTISTS))
        assertEquals(listOf("browse/album/al1", "browse/album/al4", "browse/album/al7", "browse/album/al10", "browse/album/al13"), ids("browse/artist/ar1"))
        val tracks = children("browse/album/al1")
        assertEquals(listOf("play/album/al1/al1t1", "play/album/al1/al1t3"), tracks.map { it.mediaId })
        assertTrue(tracks.all { it.mediaMetadata.isPlayable == true && it.mediaMetadata.isBrowsable == false })
        assertEquals("Track 1 of album 1", tracks.first().mediaMetadata.title)
    }

    @Test
    fun `playlists start with the liked songs, and each opens into its tracks`() {
        assertEquals(listOf(BrowseIds.LIKED, "browse/playlist/pl1", "browse/playlist/pl2"), ids(BrowseIds.PLAYLISTS))
        assertEquals(listOf("play/playlist/pl1/al0t1", "play/playlist/pl1/al1t1", "play/playlist/pl1/al2t1", "play/playlist/pl1/al3t1"), ids("browse/playlist/pl1"))
        assertEquals(listOf("play/liked/al5t1", "play/liked/al6t1"), ids(BrowseIds.LIKED))
    }

    @Test
    fun `home has the artists played last and the mixes, and going on when there is a queue`() {
        assertEquals(listOf("browse/artist/ar1", "browse/artist/ar2", "browse/mix/mix1"), ids(BrowseIds.HOME))
        assertEquals(listOf("play/mix/mix1/al1t1", "play/mix/mix1/al2t1"), ids("browse/mix/mix1"))
        val mix = children(BrowseIds.HOME).last()
        assertEquals("Mixes", mix.mediaMetadata.extras!!.getString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE))

        kept = SavedQueue(listOf(QueueTrack("al3t1", "Kept track", artistName = "Someone")), 0, 1_500)

        val first = children(BrowseIds.HOME).first()
        assertEquals(BrowseIds.RESUME, first.mediaId)
        assertEquals("Kept track · Someone", first.mediaMetadata.subtitle)
    }

    @Test
    fun `podcasts open into episodes, also beyond the first page, and say how far each was heard`() {
        assertEquals(listOf("browse/podcast/pod1"), ids(BrowseIds.PODCASTS))
        val first = children("browse/podcast/pod1", page = 0, pageSize = 20)
        val last = children("browse/podcast/pod1", page = 2, pageSize = 25)

        assertEquals((0 until 20).map { "play/episode/pod1/ep$it" }, first.map { it.mediaId })
        assertEquals((50 until 60).map { "play/episode/pod1/ep$it" }, last.map { it.mediaId })
        val heard = first[2].mediaMetadata.extras!!
        assertEquals(MediaConstants.EXTRAS_VALUE_COMPLETION_STATUS_PARTIALLY_PLAYED, heard.getInt(MediaConstants.EXTRAS_KEY_COMPLETION_STATUS))
        assertEquals(0.5, heard.getDouble(MediaConstants.EXTRAS_KEY_COMPLETION_PERCENTAGE), 0.001)
        assertEquals(60, children("browse/podcast/pod1").size)
    }

    @Test
    fun `audiobooks list the one that was started first`() {
        val books = children(BrowseIds.AUDIOBOOKS)

        assertEquals(listOf("play/book/bk2", "play/book/bk1"), books.map { it.mediaId })
        assertEquals("ContinueListening", books.first().mediaMetadata.extras!!.getString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE))
    }

    @Test
    fun `a server without podcasts and audiobooks has neither branch, and asking for one all the same is refused`() {
        account = account!!.copy(capabilities = setOf("likes"))

        assertEquals(listOf("Home", "Playlists", "Albums", "Artists", "Downloads"), titles(BrowseIds.ROOT))
        assertEquals(SessionError.ERROR_BAD_VALUE, browser.getChildren(BrowseIds.PODCASTS, 0, 10, null).await().resultCode)
        assertEquals(SessionError.ERROR_BAD_VALUE, browser.getChildren(BrowseIds.AUDIOBOOKS, 0, 10, null).await().resultCode)
        assertEquals(emptyList<String>(), choose("play/book/bk1"))
        assertEquals(emptyList<String>(), choose("play/episode/pod1/ep1"))
    }

    @Test
    fun `a server below level four has neither, whatever flags it names`() {
        account = account!!.copy(apiLevel = 3)

        assertEquals(listOf("Home", "Playlists", "Albums", "Artists", "Downloads"), titles(BrowseIds.ROOT))
    }

    @Test
    fun `an account that may not keep music has no downloads branch`() {
        account = account!!.copy(canKeepOffline = false)

        assertFalse("Downloads" in titles(BrowseIds.ROOT))
        assertEquals(SessionError.ERROR_BAD_VALUE, browser.getChildren(BrowseIds.DOWNLOADS, 0, 10, null).await().resultCode)
    }

    @Test
    fun `a device that is not linked shows one line that says so, and plays nothing`() {
        account = null

        assertEquals(listOf("NotLinked"), titles(BrowseIds.ROOT))
        assertEquals(SessionError.ERROR_BAD_VALUE, browser.getChildren(BrowseIds.ALBUMS, 0, 10, null).await().resultCode)
        assertEquals(emptyList<String>(), choose(BrowseIds.NOT_LINKED))
        assertEquals(emptyList<String>(), choose("play/album/al1/al1t1"))
    }

    @Test
    fun `downloads list what is on the device, and only the tracks that are`() {
        download(2, 1, 3)
        runBlocking { offline.saveTrack(Track(id = "al9t1", title = "Single", durationSeconds = FakeKima.SECONDS)) }
        assertEquals(QueueResult.Finished, runBlocking { downloader.runQueue() })
        runBlocking { withTimeout(10_000) { offline.trackStates.first { it["al9t1"] == SavedState.DONE } } }
        // Wanted and not fetched yet: it is not on the device.
        runBlocking { offline.saveTrack(Track(id = "al9t2", title = "Waiting", durationSeconds = FakeKima.SECONDS)) }

        assertEquals(setOf("browse/saved/album/al2", "play/kept/al9t1"), ids(BrowseIds.DOWNLOADS).toSet())
        assertEquals(listOf("play/saved/album/al2/al2t1", "play/saved/album/al2/al2t3"), ids("browse/saved/album/al2"))
        assertEquals(listOf("al2t1", "al2t3"), choose("play/saved/album/al2/al2t3"))
        assertEquals(1, player.currentMediaItemIndex)
    }

    @Test
    fun `without a connection only what is on the device is offered`() {
        download(2, 1, 3)
        kept = SavedQueue(listOf(QueueTrack("al2t1", "Kept track")), 0, 0)
        val before = kima.requests.size
        noConnection = true

        assertEquals(listOf("browse/saved/album/al2"), ids(BrowseIds.ALBUMS))
        assertEquals(emptyList<String>(), ids(BrowseIds.ARTISTS))
        assertEquals(emptyList<String>(), ids(BrowseIds.PLAYLISTS))
        assertEquals(emptyList<String>(), ids(BrowseIds.AUDIOBOOKS))
        assertEquals(emptyList<String>(), ids(BrowseIds.PODCASTS))
        assertEquals(listOf(BrowseIds.RESUME), ids(BrowseIds.HOME))
        assertEquals(listOf("play/saved/album/al2/al2t1", "play/saved/album/al2/al2t3"), ids("browse/saved/album/al2"))
        // An album that was listed while there was a connection: only what is on the device plays.
        assertEquals(listOf("al2t1", "al2t3"), choose("play/album/al2/al2t3"))
        assertEquals(emptyList<String>(), choose("play/album/al5/al5t1").filter { it.startsWith("al5") })
        assertEquals("Nothing was asked of the server", before, kima.requests.size)
    }

    @Test
    fun `without a connection a downloaded episode is listed and plays`() {
        val episode = Episode(id = "ep7", podcastId = "pod1", title = "Episode 7", podcastTitle = "Show", durationSeconds = FakeKima.SECONDS)
        runBlocking { offline.saveEpisode(episode) }
        assertEquals(QueueResult.Finished, runBlocking { downloader.runQueue() })
        runBlocking { withTimeout(10_000) { offline.trackStates.first { it[SpokenIds.episode("ep7")] == SavedState.DONE } } }
        noConnection = true

        assertEquals(listOf("play/episode/pod1/ep7"), ids(BrowseIds.PODCASTS))
        assertEquals(listOf("play/episode/pod1/ep7"), ids(BrowseIds.DOWNLOADS))
        assertEquals(listOf(SpokenIds.episode("ep7")), choose("play/episode/pod1/ep7"))
    }

    @Test
    fun `a search is announced when it is done and read in pages`() {
        browser.search("album four", null).await()
        RobolectricUtil.runMainLooperUntil { found.isNotEmpty() }

        assertEquals(listOf("album four" to 4), found)
        val all = browser.getSearchResult("album four", 0, 10, null).await().value!!
        assertEquals(listOf("play/found/album%20four/al4t1", "play/found/album%20four/al4t2", "browse/album/al4", "browse/artist/ar1"), all.map { it.mediaId })
        assertEquals(listOf("browse/album/al4", "browse/artist/ar1"), browser.getSearchResult("album four", 1, 2, null).await().value!!.map { it.mediaId })
        assertEquals("One search on the server for all of it", 1, kima.requests.count { it.url.encodedPath == "/api/search" })
        // A found track plays with the other found tracks after it.
        assertEquals(listOf("al4t1", "al4t2"), choose("play/found/album%20four/al4t2"))
        assertEquals(1, player.currentMediaItemIndex)
    }

    @Test
    fun `without a connection a search looks through the downloaded tracks`() {
        download(2, 1, 3)
        noConnection = true

        assertEquals(listOf("play/found/track%203/al2t3"), browser.getSearchResult("track 3", 0, 10, null).await().value!!.map { it.mediaId })
    }

    @Test
    fun `a track chosen in an album plays the album from there`() {
        assertEquals(listOf("al7t1", "al7t2", "al7t3"), choose("play/album/al7/al7t2"))

        assertEquals(1, player.currentMediaItemIndex)
        val entry = player.getMediaItemAt(1)
        assertEquals("Track 2 of album 7", entry.mediaMetadata.title)
        assertEquals("A queue entry is loaded by the app's own address", "kimahub://track/al7t2", entry.localConfiguration!!.uri.toString())
        assertEquals("al7", entry.toQueueTrack().albumId)
    }

    @Test
    fun `an album, a playlist and a mix chosen as a whole play from the top, an artist as a station`() {
        assertEquals(listOf("al7t1", "al7t2", "al7t3"), choose("browse/album/al7"))
        assertEquals(0, player.currentMediaItemIndex)
        assertEquals(listOf("al0t1", "al1t1", "al2t1", "al3t1"), choose("play/playlist/pl1/al2t1"))
        assertEquals(2, player.currentMediaItemIndex)
        assertEquals(listOf("al1t1", "al2t1"), choose("browse/mix/mix1"))
        assertEquals(listOf("al9t1", "al8t2", "al7t3"), choose("browse/artist/ar1"))
        assertEquals("artist", kima.requests.last { it.url.encodedPath == "/api/library/radio" }.url.queryParameter("type"))
    }

    @Test
    fun `an episode plays from where the account stopped`() {
        children("browse/podcast/pod1", 0, 20)

        assertEquals(listOf(SpokenIds.episode("ep2")), choose("play/episode/pod1/ep2"))
        assertEquals(2_000L, player.currentPosition)
        assertEquals(MediaKind.Episode, player.currentMediaItem!!.kind)
        assertEquals("kimahub://episode/pod1/ep2", player.currentMediaItem!!.localConfiguration!!.uri.toString())
    }

    @Test
    fun `an episode that was listed before the app restarted is found again`() {
        // Nothing was listed in this run: the car kept the id.
        assertEquals(listOf(SpokenIds.episode("ep3")), choose("play/episode/pod1/ep3"))
    }

    @Test
    fun `a book plays from where the account stopped, in the right file, with shuffle off`() {
        player.shuffleModeEnabled = true
        player.repeatMode = Player.REPEAT_MODE_ALL

        assertEquals(listOf(SpokenIds.bookFile("bk2", 1), SpokenIds.bookFile("bk2", 2)), choose("play/book/bk2"))

        // Five seconds into a book whose first file is four long.
        assertEquals(1, player.currentMediaItemIndex)
        assertEquals(1_000L, player.currentPosition)
        assertFalse(player.shuffleModeEnabled)
        assertEquals(Player.REPEAT_MODE_OFF, player.repeatMode)
    }

    @Test
    fun `in a book the car's next and previous skip, as on the phone`() {
        choose("play/book/bk1")
        assertEquals(0L, player.currentPosition)

        assertTrue(browser.isCommandAvailable(Player.COMMAND_SEEK_TO_NEXT))
        browser.seekToNext()
        RobolectricUtil.runMainLooperUntil { player.currentMediaItemIndex == 1 }

        // Thirty seconds on in a book of eight: its end, which is in the second file.
        assertEquals(1, player.currentMediaItemIndex)
        browser.seekToPrevious()
        RobolectricUtil.runMainLooperUntil { player.currentMediaItemIndex == 0 }
        assertEquals(0, player.currentMediaItemIndex)
    }

    @Test
    fun `going on plays the queue that was kept, at its place`() {
        kept = SavedQueue(listOf(QueueTrack("al3t1", "One"), QueueTrack("al3t2", "Two")), 1, 1_500)

        assertEquals(listOf("al3t1", "al3t2"), choose(BrowseIds.RESUME))
        assertEquals(1, player.currentMediaItemIndex)
        assertEquals(1_500L, player.currentPosition)
    }

    private fun say(words: String): List<String> {
        return handOver(MediaItem.Builder().setRequestMetadata(MediaItem.RequestMetadata.Builder().setSearchQuery(words).build()).build())
    }

    @Test
    fun `asked by voice for an artist by name, that artist's station plays`() {
        assertEquals(listOf("al9t1", "al8t2", "al7t3"), say("artist 2"))
        val asked = kima.requests.last { it.url.encodedPath == "/api/library/radio" }.url
        assertEquals("artist" to "ar2", asked.queryParameter("type") to asked.queryParameter("value"))
    }

    @Test
    fun `asked by voice for anything else, the tracks that were found play`() {
        assertEquals(listOf("al4t1", "al4t2"), say("something"))
    }

    @Test
    fun `asked by voice to just play, the queue goes on, and without one a station of everything starts`() {
        assertEquals(listOf("al9t1", "al8t2", "al7t3"), say(""))
        assertEquals("all", kima.requests.last { it.url.encodedPath == "/api/library/radio" }.url.queryParameter("type"))

        player.clearMediaItems()
        kept = SavedQueue(listOf(QueueTrack("al3t1", "One")), 0, 700)
        assertEquals(listOf("al3t1"), say(""))
        assertEquals(700L, player.currentPosition)
    }

    @Test
    fun `asked by voice for what nothing matches, nothing changes`() {
        choose("play/album/al7/al7t1")

        assertEquals(listOf("al7t1", "al7t2", "al7t3"), say("nothing"))
    }

    @Test
    fun `an entry of the queue handed over by its own id still goes the usual way`() {
        browser.setMediaItems(listOf(QueueTrack("t1", "One").toMediaItem(), QueueTrack("t2", "Two").toMediaItem()), 1, 0)
        RobolectricUtil.runMainLooperUntil { player.mediaItemCount == 2 }

        assertEquals("t2", player.currentMediaItem!!.mediaId)
    }

    @Test
    fun `a caller that is not trusted is refused the library, and cannot play from it`() {
        trusted = false

        assertEquals(SessionError.ERROR_PERMISSION_DENIED, browser.getLibraryRoot(null).await().resultCode)
        assertEquals(SessionError.ERROR_PERMISSION_DENIED, browser.getChildren(BrowseIds.ROOT, 0, 10, null).await().resultCode)
        assertEquals(SessionError.ERROR_PERMISSION_DENIED, browser.getItem(BrowseIds.ALBUMS).await().resultCode)
        assertEquals(SessionError.ERROR_PERMISSION_DENIED, browser.search("album", null).await().resultCode)
        assertEquals(SessionError.ERROR_PERMISSION_DENIED, browser.getSearchResult("album", 0, 10, null).await().resultCode)
        assertEquals(emptyList<String>(), choose("play/album/al7/al7t1"))
        assertEquals(emptyList<String>(), say("album"))
        assertEquals("Nothing was asked of the server for it", 0, kima.requests.size)
    }

    @Test
    fun `a folder can be asked for by its id`() {
        assertEquals("Albums", browser.getItem(BrowseIds.ALBUMS).await().value!!.mediaMetadata.title)
        assertEquals("Album 007", browser.getItem("browse/album/al7").await().value!!.mediaMetadata.title)
        assertEquals(SessionError.ERROR_BAD_VALUE, browser.getItem("browse/nowhere").await().resultCode)
        assertNull(browser.getItem("al7t1").await().value)
        assertNotNull(browser.getItem(BrowseIds.ROOT).await().value)
    }

    @Test
    fun `a server that fails leaves a folder empty, not broken`() {
        served.failing["/api/playlists"] = 500
        served.failing["/api/library/albums"] = 500

        assertEquals(listOf(BrowseIds.LIKED), ids(BrowseIds.PLAYLISTS))
        assertEquals(emptyList<String>(), ids(BrowseIds.ALBUMS))
    }

    private companion object {
        const val THE_KEY = "the-device-key"
    }
}
