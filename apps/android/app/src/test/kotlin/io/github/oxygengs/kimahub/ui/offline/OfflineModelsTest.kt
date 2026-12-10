package io.github.oxygengs.kimahub.ui.offline

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Podcasts
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.OutboxKind
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import io.github.oxygengs.kimahub.player.FlowMode
import io.github.oxygengs.kimahub.player.PlaybackSettings
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.SleepTimer
import io.github.oxygengs.kimahub.ui.DemoServer
import io.github.oxygengs.kimahub.ui.OfflineStack
import io.github.oxygengs.kimahub.ui.castFor
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.common.TrackDownload
import io.github.oxygengs.kimahub.ui.detail.AlbumViewModel
import io.github.oxygengs.kimahub.ui.detail.PlaylistViewModel
import io.github.oxygengs.kimahub.ui.finish
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.playlists.PlaylistActionsViewModel
import io.github.oxygengs.kimahub.ui.podcasts.EpisodePlaces
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.last
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * What the pages do about offline listening, without drawing them: the download of an album, a page
 * without a connection, changes that wait to be sent, and an account that may not keep music.
 */
@RunWith(RobolectricTestRunner::class)
@OptIn(ExperimentalCoroutinesApi::class)
class OfflineModelsTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val main = Executors.newSingleThreadExecutor()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val server = FakeServer().also { DemoServer.fill(it) }
    private val connection = testConnections().open(server.address, key = { "the-key" })
    private val caches = mutableListOf<LibraryCache>()
    private val models = mutableListOf<ViewModel>()
    private val stack by lazy { OfflineStack(context, folder.root, scope) { connection } }
    private val notices by lazy { Notices(stack.connectivity) }
    private val told = CopyOnWriteArrayList<Int>()
    private var library = library()

    private fun library(): Library {
        val cache = Room.inMemoryDatabaseBuilder(context, LibraryCache::class.java).allowMainThreadQueries().build().also { caches += it }
        return Library(cache, { connection.api })
    }

    @Before
    fun setUp() {
        Dispatchers.setMain(main.asCoroutineDispatcher())
        scope.launch(Dispatchers.Unconfined) { notices.messages.collect { told += it.text } }
    }

    @After
    fun tearDown() {
        models.forEach { it.finish() }
        scope.finish()
        stack.close()
        caches.forEach { it.close() }
        server.close()
        Dispatchers.resetMain()
        main.shutdownNow()
    }

    private fun await(what: String, condition: suspend () -> Boolean) = runBlocking {
        val deadline = System.currentTimeMillis() + 15_000
        while (!condition()) {
            if (System.currentTimeMillis() > deadline) throw AssertionError("Timed out waiting for $what. Told: $told")
            Thread.sleep(20)
        }
    }

    private fun album(id: String = "al3") = AlbumViewModel(library, stack.offline, notices, SavedStateHandle(mapOf("id" to id))).also { models += it }

    private fun playlist(id: String = "long") =
        PlaylistViewModel(library, notices, stack.offline, stack.outbox, stack.connectivity, SavedStateHandle(mapOf("id" to id))).also { models += it }

    private fun player(): PlayerViewModel {
        val phone = PlayerConnection(context)
        return PlayerViewModel(
            phone, library, Listening(caches.first(), { connection.api }), Likes(caches.first(), { connection.api }), SleepTimer(), FlowMode(), notices, stack.offline, stack.connectivity,
            PlaybackSettings(PreferenceDataStoreFactory.create(scope = scope) { File(folder.root, "player.preferences_pb") }, scope),
            castFor(connection, phone, notices, scope),
        ).also { models += it }
    }

    private fun AlbumViewModel.loaded() = await("the album") { album.state.value.value != null && !album.state.value.refreshing }

    private fun PlaylistViewModel.loaded() = await("the playlist") { playlist.state.value.value != null && !playlist.state.value.refreshing }

    private fun kept() = runBlocking { stack.db.outbox().all() }

    @Test
    fun `the download of an album goes from offered, over counting, to downloaded, and back when removed`() {
        val model = album()
        model.loaded()
        assertEquals(DownloadState.NotSaved, downloadState(true, model.download.value))

        model.download()
        await("the album to be saved") { model.download.value != null }
        // One of the ten tracks has no file on the server: it is not asked for, and not counted.
        assertEquals(DownloadState.Progress(done = 0, tracks = 9), downloadState(true, model.download.value))

        assertEquals(QueueResult.Finished, runBlocking { stack.downloader.runQueue() })
        await("every track to have arrived") { downloadState(true, model.download.value) == DownloadState.Downloaded }

        model.removeDownload()
        await("the download to be gone") { model.download.value == null }
        assertEquals(emptySet<String>(), stack.files.ids())
    }

    @Test
    fun `a track that failed leaves the album incomplete, not downloaded`() {
        val model = album()
        model.loaded()
        model.download()
        await("the album to be saved") { model.download.value != null }
        runBlocking {
            // Given up on, as the downloader does after its attempts; the others arrive.
            stack.db.tracks().settle("t3-0", SavedState.FAILED, "server")
            stack.downloader.runQueue()
        }
        await("the count to follow") { model.download.value?.let { it.failed == 1 && it.done == 8 } == true }
        assertEquals(DownloadState.Incomplete(done = 8, tracks = 9), downloadState(true, model.download.value))
    }

    @Test
    fun `without a connection and without a copy from earlier, a downloaded album is shown from the downloads`() {
        album().apply {
            loaded()
            download()
        }
        await("the album to be saved") { stack.offline.groups.first().isNotEmpty() }
        runBlocking { stack.downloader.runQueue() }
        // As after the saved pages were cleared: the cache knows nothing, and the server is gone.
        library = library()
        server.close()
        stack.goOffline()

        val model = album()
        model.loaded()

        val shown = model.album.state.value
        assertTrue("That the server was not reached is still known: ${shown.failure}", shown.failure is Failure.Unreachable)
        assertEquals("Nocturnes for an Empty Room", shown.value?.album?.title)
        assertEquals("The Paper Kites", shown.value?.album?.artistName)
        assertEquals(9, shown.value?.tracks?.size)
        assertEquals(listOf("Daybreak", "Fields", "Afterglow"), shown.value?.tracks?.take(3)?.map { it.title })
    }

    @Test
    fun `an album that is not downloaded has nothing to show without a connection`() {
        server.close()
        stack.goOffline()
        val model = album()
        await("the attempt to end") { model.album.state.value.failure != null }
        assertEquals(null, model.album.state.value.value)
    }

    @Test
    fun `without a connection only what is downloaded plays, and a tap on anything else says so`() {
        runBlocking {
            stack.offline.saveTrack(Track(id = "t1-0", title = "Daybreak"))
            stack.downloader.runQueue()
        }
        await("the track to be on the device") { stack.offline.trackStates.value["t1-0"] == SavedState.DONE }
        stack.goOffline()
        val player = player()
        val here = Track(id = "t1-0", title = "Daybreak")
        val away = Track(id = "t1-1", title = "Fields")

        player.play(listOf(here, away), start = away)
        assertEquals(listOf(R.string.offline_not_downloaded), told.toList())

        told.clear()
        player.play(listOf(here, away), start = here)
        player.shuffle(listOf(here, away))
        assertEquals("What is on the device plays without a word", emptyList<Int>(), told.toList())

        player.shuffle(listOf(away))
        player.startFlow()
        assertEquals(listOf(R.string.offline_not_downloaded, R.string.offline_needs_connection), told.toList())
    }

    @Test
    fun `a track taken out of a playlist without a connection is gone from the page, waits in the outbox, and is said to wait`() {
        val model = playlist()
        model.loaded()
        val before = model.playlist.state.value.value!!
        server.close()
        stack.goOffline()

        model.remove(index = 2)

        await("the change to be kept for later") { kept().isNotEmpty() }
        val entry = kept().single()
        assertEquals(OutboxKind.PLAYLIST_REMOVE, entry.kind)
        assertEquals("long", entry.playlistId)
        assertEquals(before.tracks[2].id, entry.trackId)
        assertEquals(before.tracks.map { it.id } - before.tracks[2].id, model.playlist.state.value.value?.tracks?.map { it.id })
        await("the message") { told.contains(R.string.offline_pending_changes) }
        // The page is opened again, still without a connection: the change is still there.
        val again = runBlocking { library.playlist("long").last() }
        assertEquals(8, again.value?.tracks?.size)
    }

    @Test
    fun `a new name, another order and deleting need a connection, and change nothing without one`() {
        val model = playlist()
        model.loaded()
        val before = model.playlist.state.value.value
        stack.goOffline()
        server.requests.clear()

        model.rename("Other")
        model.move(0, 1)
        model.delete {}

        assertEquals(List(3) { R.string.offline_needs_connection }, told.toList())
        assertEquals(before, model.playlist.state.value.value)
        assertEquals(emptyList<Any>(), server.requests.toList())
        assertEquals(emptyList<Any>(), kept())
    }

    @Test
    fun `a track put in a playlist without a connection waits in the outbox and is on the page when it is opened`() {
        playlist().loaded()
        stack.goOffline()
        server.requests.clear()
        val model = PlaylistActionsViewModel(library, notices, stack.outbox, stack.connectivity).also { models += it }
        val playlist = io.github.oxygengs.kimahub.core.model.Playlist(id = "long", name = "Onderweg", isOwner = true)

        model.add(playlist, listOf(Track(id = "t9-9", title = "Brand New")))

        await("the change to be kept for later") { kept().isNotEmpty() }
        assertEquals(OutboxKind.PLAYLIST_ADD to "t9-9", kept().single().let { it.kind to it.trackId })
        await("the message") { told.contains(R.string.offline_pending_changes) }
        assertEquals("Brand New", runBlocking { library.playlist("long").first().value?.tracks?.last()?.title })
        assertTrue("Nothing was asked of the playlist itself", server.requests.none { it.url.encodedPath.endsWith("/items") })
    }

    @Test
    fun `a removal the server could not be asked about is kept as well, although the app thought it had a connection`() {
        val model = playlist()
        model.loaded()
        server.close()

        model.remove(index = 0)

        await("the change to be kept for later") { kept().isNotEmpty() }
        assertEquals(OutboxKind.PLAYLIST_REMOVE, kept().single().kind)
        assertEquals(8, runBlocking { library.playlist("long").first().value?.tracks?.size })
    }

    @Test
    fun `an account that may not keep music is offered nothing, and asking all the same changes nothing`() {
        stack.account = stack.account.copy(canKeepOffline = false)
        val shell = OfflineViewModel(stack.offline, stack.covers, stack.connectivity, notices).also { models += it }
        val track = Track(id = "t1-0", title = "Daybreak")
        assertEquals(TrackDownload.Hidden, shell.download(track, mayKeep = false))

        val model = album()
        model.loaded()
        model.download()
        shell.save(track)

        await("both to be refused") { told.count { it == R.string.offline_not_allowed } == 2 }
        assertEquals(emptyList<Any>(), runBlocking { stack.offline.groups.first() })
    }

    @Test
    fun `the menu of a track offers the download, then removing it, and says so of a track that came with its album`() {
        val shell = OfflineViewModel(stack.offline, stack.covers, stack.connectivity, notices).also { models += it }
        val single = Track(id = "t1-0", title = "Daybreak")
        assertEquals(TrackDownload.Offer, shell.download(single, mayKeep = true))

        shell.save(single)
        await("the track to be saved") { shell.download(single, true) == TrackDownload.Remove }

        album().apply {
            loaded()
            download()
        }
        val ofAlbum = Track(id = "t3-1", title = "Fields")
        await("the album to be saved") { shell.download(ofAlbum, true) == TrackDownload.WithOthers }

        shell.remove(single)
        await("the track to be offered again") { shell.download(single, true) == TrackDownload.Offer }
        assertNotNull(runBlocking { stack.db.groups().get(GroupKind.ALBUM.key("al3")) })
    }

    @Test
    fun `the downloads page says why what waits is not moving`() {
        val model = DownloadsViewModel(stack.offline, stack.settings, stack.downloader, stack.files, stack.work, stack.connectivity, stack.outbox, EpisodePlaces(Podcasts(caches.first(), { connection.api }), SpokenProgress({ connection.api }, stack.outbox))).also { models += it }
        scope.launch { model.state.collect {} }
        runBlocking { stack.offline.saveTrack(Track(id = "t1-0", title = "Daybreak")) }
        await("the track to be listed") { model.state.value.groups?.size == 1 }

        // Wi-Fi only is the default; the phone is on mobile data.
        stack.connectivity.networkChanged(network = "mobile", validated = true, unmetered = false)
        await("waiting for Wi-Fi") { model.state.value.reason == WaitingReason.Wifi }

        stack.goOffline()
        await("waiting for a connection") { model.state.value.reason == WaitingReason.Connection }

        stack.connectivity.networkChanged(network = "wifi", validated = true, unmetered = true)
        runBlocking { stack.settings.setLimitBytes(1) }
        stack.work.downloadEnded(runBlocking { stack.downloader.runQueue() })
        await("the limit to be the reason") { model.state.value.reason == WaitingReason.StorageLimit }

        stack.freeBytes = 1024
        runBlocking { stack.settings.setLimitBytes(null) }
        stack.work.downloadEnded(runBlocking { stack.downloader.runQueue() })
        await("the device to be the reason") { model.state.value.reason == WaitingReason.DeviceFull }

        stack.freeBytes = 64L * 1024 * 1024 * 1024
        stack.work.downloadEnded(runBlocking { stack.downloader.runQueue() })
        await("nothing to wait any more") { model.state.value.reason == null && model.state.value.groups?.single()?.complete == true }
        // The space in use is read from the database apart from the list, and may come a moment later.
        await("the space in use to be counted") { model.state.value.usedBytes > 0 }
        assertEquals(DemoServer.STREAM_BYTES.toLong(), model.state.value.usedBytes)
    }
}
