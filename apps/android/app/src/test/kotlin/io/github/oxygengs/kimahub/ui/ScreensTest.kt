package io.github.oxygengs.kimahub.ui

import android.Manifest
import android.app.Application
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.printToString
import androidx.compose.ui.unit.dp
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.lifecycle.SavedStateHandle
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import coil3.ImageLoader
import coil3.SingletonImageLoader
import coil3.annotation.DelicateCoilApi
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import io.github.oxygengs.kimahub.InviteInbox
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.DeviceLinker
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.auth.PasswordSignIn
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Vibe
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.selfSigned
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.SavedGroupView
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.updates.ReleaseFeed
import io.github.oxygengs.kimahub.player.FlowMode
import io.github.oxygengs.kimahub.player.PlaybackLog
import io.github.oxygengs.kimahub.player.PlaybackSettings
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.player.Repeat
import io.github.oxygengs.kimahub.player.SleepTimer
import io.github.oxygengs.kimahub.ui.common.Capabilities
import io.github.oxygengs.kimahub.ui.common.CoverUrls
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.LocalCoverUrls
import io.github.oxygengs.kimahub.ui.common.LocalLikedIds
import io.github.oxygengs.kimahub.ui.common.LocalNetworkGate
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.LocalSavedTracks
import io.github.oxygengs.kimahub.ui.common.LocalTrackMenu
import io.github.oxygengs.kimahub.ui.common.LocalWideLayout
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.common.TrackDownload
import io.github.oxygengs.kimahub.ui.common.TrackMenuActions
import io.github.oxygengs.kimahub.ui.common.TrackMenuSheet
import io.github.oxygengs.kimahub.ui.common.TrackMenuState
import io.github.oxygengs.kimahub.ui.connect.ConnectMemory
import io.github.oxygengs.kimahub.ui.connect.ConnectScreen
import io.github.oxygengs.kimahub.ui.connect.ConnectStep
import io.github.oxygengs.kimahub.ui.connect.ConnectViewModel
import io.github.oxygengs.kimahub.ui.detail.AlbumScreen
import io.github.oxygengs.kimahub.ui.detail.AlbumViewModel
import io.github.oxygengs.kimahub.ui.detail.ArtistScreen
import io.github.oxygengs.kimahub.ui.detail.ArtistViewModel
import io.github.oxygengs.kimahub.ui.detail.PlaylistScreen
import io.github.oxygengs.kimahub.ui.detail.PlaylistViewModel
import io.github.oxygengs.kimahub.ui.home.HomeScreen
import io.github.oxygengs.kimahub.ui.home.HomeViewModel
import io.github.oxygengs.kimahub.ui.library.LibraryScreen
import io.github.oxygengs.kimahub.ui.library.LibraryViewModel
import io.github.oxygengs.kimahub.ui.listen.LikedScreen
import io.github.oxygengs.kimahub.ui.listen.LikedViewModel
import io.github.oxygengs.kimahub.ui.listen.MixScreen
import io.github.oxygengs.kimahub.ui.listen.MixViewModel
import io.github.oxygengs.kimahub.ui.listen.RadioScreen
import io.github.oxygengs.kimahub.ui.listen.RadioViewModel
import io.github.oxygengs.kimahub.ui.listen.SimilarScreen
import io.github.oxygengs.kimahub.ui.listen.SimilarViewModel
import io.github.oxygengs.kimahub.ui.offline.DownloadsContent
import io.github.oxygengs.kimahub.ui.offline.DownloadsState
import io.github.oxygengs.kimahub.ui.offline.OfflineSettingsViewModel
import io.github.oxygengs.kimahub.ui.offline.WaitingReason
import io.github.oxygengs.kimahub.ui.player.MiniPlayer
import io.github.oxygengs.kimahub.ui.player.PlayerScreen
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.player.toTrack
import io.github.oxygengs.kimahub.ui.playlists.PlaylistActionsViewModel
import io.github.oxygengs.kimahub.ui.playlists.PlaylistPicker
import io.github.oxygengs.kimahub.ui.search.SearchScreen
import io.github.oxygengs.kimahub.ui.search.SearchViewModel
import io.github.oxygengs.kimahub.ui.settings.NotificationCheckViewModel
import io.github.oxygengs.kimahub.ui.settings.SettingsScreen
import io.github.oxygengs.kimahub.ui.settings.SettingsViewModel
import io.github.oxygengs.kimahub.ui.settings.UpdateViewModel
import io.github.oxygengs.kimahub.ui.shell.NoConnectionBar
import io.github.oxygengs.kimahub.ui.theme.KimaTheme
import io.github.oxygengs.kimahub.work.NotificationCheck
import io.github.oxygengs.kimahub.work.UpdateCheck
import io.github.oxygengs.kimahub.core.updates.UpdateDownload
import io.github.oxygengs.kimahub.update.UpdateInstaller
import io.github.oxygengs.kimahub.update.PackageFacts
import io.github.oxygengs.kimahub.update.AndroidPackages
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Every screen, drawn for real against a stand-in server: what must be on it is checked, and a picture
 * of it is saved (build/outputs/screenshots) to look at without a device. [PHONE] is a phone held
 * upright, [UNFOLDED] a foldable opened up.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@OptIn(DelicateCoilApi::class)
class ScreensTest {
    @get:Rule
    val compose = createComposeRule()

    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val servers = mutableListOf<FakeServer>()
    private val server = kima()
    private val cache = Room.inMemoryDatabaseBuilder(context, LibraryCache::class.java).allowMainThreadQueries().build()
    private val connection = testConnections().open(server.address, key = { "the-key" })
    private val library = Library(cache, { connection.api })
    private val listening = Listening(cache, { connection.api })
    private val likes = Likes(cache, { connection.api })
    private val notices = Notices()
    private val stack by lazy { OfflineStack(context, folder.root, scope) { connection } }
    private val phone by lazy { PlayerConnection(context) }
    private val castController by lazy { castFor(connection, phone, notices, scope) }
    private val player by lazy { PlayerViewModel(phone, library, listening, likes, SleepTimer(), FlowMode(), notices, stack.offline, stack.connectivity, playbackSettings, castController) }
    private val playbackSettings by lazy { PlaybackSettings(PreferenceDataStoreFactory.create(scope = scope) { File(folder.root, "player.preferences_pb") }, scope) }
    private val sessions by lazy {
        SessionRepository(CredentialStore(File(folder.root, "link.bin"), MemorySecretBox()), testConnections(), { emptySet() }, scope).also { runBlocking { it.start() } }
    }

    private val playing = PlayerState(
        connected = true,
        queue = listOf("Daybreak", "Fields (Morning Version)", "Paper Boats", "Salt", "Wide Open", "Noorderlicht", "Half Past Nine", "Les Heures").mapIndexed { index, title ->
            QueueTrack(id = "q$index", title = title, artistName = "Aurora Fields", albumTitle = "Nocturnes for an Empty Room", albumId = "al3", coverArt = "native:albums/al3.png", durationSeconds = 185 + index * 21)
        },
        index = 2, isPlaying = true, durationMillis = 227_000, shuffle = true, repeat = Repeat.All, hasPrevious = true, hasNext = true,
    )

    private fun kima(certificate: okhttp3.tls.HeldCertificate? = null) = FakeServer(certificate).also {
        servers += it
        DemoServer.fill(it)
    }

    /**
     * Robolectric's stand-in for Android's picture decoder only works on the main thread (off it, the
     * whole test process dies now and then), so pictures are decoded there in these tests. On a device
     * the app decodes them in the background, as Coil does by default.
     */
    @Before
    fun decodePicturesOnTheMainThread() {
        SingletonImageLoader.setUnsafe(ImageLoader.Builder(context).decoderCoroutineContext(Dispatchers.Main.immediate).build())
    }

    @After
    fun tearDown() {
        // Pictures still being read belong to this test's Android; they must not outlive it.
        SingletonImageLoader.get(context).shutdown()
        SingletonImageLoader.reset()
        // Waited for: what still writes to the downloads must be done before they are closed.
        scope.finish()
        stack.close()
        cache.close()
        servers.forEach { it.close() }
        github.close()
    }

    private fun string(id: Int, vararg arguments: Any) = context.getString(id, *arguments)

    private val everything = Capabilities(likes = true, lyrics = true, vibe = true, sharedQueue = true)
    private val trackMenu = TrackMenuState()

    /** What the menu of a track was asked to do, for the tests that open it. */
    private val chosen = mutableListOf<String>()

    private fun show(
        capabilities: Capabilities = everything,
        liked: Set<String> = setOf("t0-1", "t3-2", "t1-0"),
        offline: Boolean = false,
        content: @Composable () -> Unit,
    ) = compose.setContent {
        KimaTheme {
            BoxWithConstraints(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                val covers = CoverUrls { reference, pixels -> connection.coverUrl(reference, pixels).toString() }
                CompositionLocalProvider(
                    LocalCoverUrls provides covers,
                    LocalWideLayout provides (maxWidth >= 600.dp),
                    LocalCapabilities provides capabilities,
                    LocalLikedIds provides liked,
                    LocalTrackMenu provides trackMenu,
                    LocalSavedTracks provides stack.offline.trackStates.collectAsState().value,
                    LocalOffline provides offline,
                ) {
                    content()
                    TrackMenuSheet(
                        trackMenu,
                        TrackMenuActions(
                            liked = { it.id in liked },
                            onLike = { chosen += "like ${it.id}" },
                            onPlayNext = { chosen += "next ${it.id}" },
                            onAddToQueue = { chosen += "queue ${it.id}" },
                            onAddToPlaylist = { chosen += "playlist ${it.id}" },
                            onAlbum = { chosen += "album $it" },
                            onArtist = { chosen += "artist $it" },
                            onSimilar = { chosen += "similar ${it.id}" },
                            onFlow = { chosen += "flow ${it.id}" },
                            download = { if (capabilities.keepOffline) TrackDownload.Offer else TrackDownload.Hidden },
                            onDownload = { chosen += "download ${it.id}" },
                        ),
                    )
                }
            }
        }
    }

    private fun awaitText(text: String) = try {
        compose.waitUntil(15_000) { compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }
    } catch (late: ComposeTimeoutException) {
        val asked = servers.flatMap { it.requests }.joinToString("\n") { "${it.method} ${it.url.encodedPath}?${it.url.encodedQuery.orEmpty()}" }
        throw AssertionError("\"$text\" did not appear. On screen:\n${compose.onRoot().printToString()}\nAsked of the server:\n$asked", late)
    }

    private fun awaitRequest(method: String) = try {
        // A request that waits for the answer to an earlier one is only sent once that answer has been handed
        // over on the main thread, which here only moves when it is asked to.
        compose.waitUntil(15_000) {
            compose.waitForIdle()
            server.requests.any { it.method == method }
        }
    } catch (late: ComposeTimeoutException) {
        val asked = server.requests.joinToString("\n") { "${it.method} ${it.url.encodedPath}" }
        throw AssertionError("No $method was sent. On screen:\n${compose.onRoot().printToString()}\nAsked of the server:\n$asked", late)
    }

    /** Waits until the pictures asked for have arrived and been drawn, then saves what is on screen. */
    private fun save(name: String) {
        var before = -1
        var quiet = 0
        while (quiet < 3) {
            Thread.sleep(120)
            compose.waitForIdle()
            val now = servers.sumOf { it.requests.size }
            if (now == before) quiet++ else quiet = 0
            before = now
        }
        val directory = File(System.getProperty("kima.screenshots") ?: "build/outputs/screenshots").apply { mkdirs() }
        compose.onRoot().captureRoboImage(File(directory, "$name.png").path)
    }

    /** As [save], for what is drawn over the page in a window of its own: a menu, a question. */
    private fun saveWindow(name: String) {
        compose.waitForIdle()
        Thread.sleep(300)
        compose.waitForIdle()
        val directory = File(System.getProperty("kima.screenshots") ?: "build/outputs/screenshots").apply { mkdirs() }
        captureScreenRoboImage(File(directory, "$name.png").path)
    }

    private fun connect(): ConnectViewModel {
        val memory = object : ConnectMemory {
            override var lastServer: String? = null
        }
        return ConnectViewModel(ServerProbe(testConnections()), testConnections(), DeviceLinker(), PasswordSignIn(), sessions, memory, InviteInbox(), LocalNetworkGate(sdk = 35, granted = { true })) { "Honor Magic V5" }
    }

    private fun ConnectViewModel.await(what: (ConnectStep) -> Boolean) = compose.waitUntil(15_000) {
        // Answers from the server are handed over on the main thread, which only moves when it is asked to.
        compose.waitForIdle()
        what(state.value.step) && !state.value.busy
    }

    private fun ConnectViewModel.toLinkStep() {
        onAddressChange(server.address.display)
        submitAddress()
        await { it is ConnectStep.PlainHttp }
        acceptPlainHttp()
        await { it is ConnectStep.Link }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `first start asks for the server`() {
        val model = connect()
        show { ConnectScreen(model) }
        compose.onNodeWithText(string(R.string.connect_scan_qr)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.action_continue)).assertIsDisplayed()
        save("connect-address")
    }

    @Test
    @Config(qualifiers = "nl-$PHONE")
    fun `first start in Dutch`() {
        val model = connect()
        show { ConnectScreen(model) }
        compose.onNodeWithText("Doorgaan").assertIsDisplayed()
        save("connect-address-nl")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an http address is explained before it is used`() {
        val model = connect()
        show { ConnectScreen(model) }
        model.onAddressChange(server.address.display)
        model.submitAddress()
        model.await { it is ConnectStep.PlainHttp }
        compose.onNodeWithText(string(R.string.http_title)).assertIsDisplayed()
        save("connect-http")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a certificate of the owner's own is shown before it is trusted`() {
        val own = kima(selfSigned("localhost"))
        val model = connect()
        show { ConnectScreen(model) }
        model.onAddressChange(own.address.display)
        model.submitAddress()
        model.await { it is ConnectStep.Certificate }
        compose.onNodeWithText(string(R.string.cert_trust)).assertIsDisplayed()
        save("connect-certificate")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the code from the web app is asked for`() {
        val model = connect()
        show { ConnectScreen(model) }
        model.toLinkStep()
        model.onCodeChange("k7m2x9")
        compose.onNodeWithText(string(R.string.link_start)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.link_use_password)).assertIsDisplayed()
        save("connect-link")
    }

    @Test
    @Config(qualifiers = UNFOLDED)
    fun `the code is asked for on an unfolded phone`() {
        val model = connect()
        show { ConnectScreen(model) }
        model.toLinkStep()
        compose.onNodeWithText(string(R.string.link_start)).assertIsDisplayed()
        save("connect-link-unfolded")
    }

    @Test
    @Config(qualifiers = "de-$PHONE")
    fun `signing in with a password and a second factor, in German`() {
        server.fixture("POST", "/api/auth/login", "auth.login.second-factor")
        val model = connect()
        show { ConnectScreen(model) }
        model.toLinkStep()
        model.usePassword()
        model.await { it is ConnectStep.Password }
        model.signIn("contract-two-factor", "the password", null)
        model.await { it is ConnectStep.Password && it.needsSecondFactor }
        compose.onNodeWithText(string(R.string.password_second_factor)).assertIsDisplayed()
        save("connect-password-de")
    }

    private fun showLibrary(withPlayer: Boolean = false) {
        val model = LibraryViewModel(library)
        show {
            Column(Modifier.fillMaxSize()) {
                Box(Modifier.weight(1f).fillMaxWidth()) {
                    LibraryScreen(player, onAlbum = {}, onArtist = {}, onPlaylist = {}, onSettings = {}, viewModel = model)
                }
                if (withPlayer) MiniPlayer(playing, player, onOpen = {})
            }
        }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the library opens on the albums, with what is playing under it`() {
        showLibrary(withPlayer = true)
        awaitText("First Light")
        compose.onNodeWithText("Paper Boats").assertIsDisplayed()
        compose.onNodeWithContentDescription(string(R.string.nav_settings)).assertIsDisplayed()
        save("library-albums")
    }

    @Test
    @Config(qualifiers = UNFOLDED)
    fun `the albums on an unfolded phone`() {
        showLibrary(withPlayer = true)
        awaitText("First Light")
        save("library-albums-unfolded")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the other tabs of the library`() {
        showLibrary()
        awaitText("First Light")
        compose.onNodeWithText(string(R.string.library_artists)).performClick()
        awaitText("Noordzee")
        save("library-artists")
        compose.onNodeWithText(string(R.string.library_tracks)).performClick()
        awaitText("Daybreak")
        save("library-tracks")
        compose.onNodeWithText(string(R.string.library_playlists)).performClick()
        awaitText("Morning")
        save("library-playlists")
    }

    private fun showAlbum() {
        val model = AlbumViewModel(library, stack.offline, notices, SavedStateHandle(mapOf("id" to "al3")))
        show { AlbumScreen(player, onBack = {}, onArtist = {}, viewModel = model) }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an album with two discs`() {
        showAlbum()
        awaitText("Nocturnes for an Empty Room")
        compose.onNodeWithText(string(R.string.action_play_all)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.album_disc, 1)).assertIsDisplayed()
        save("album")
    }

    @Test
    @Config(qualifiers = "fr-$UNFOLDED")
    fun `an album on an unfolded phone, in French`() {
        showAlbum()
        awaitText("Nocturnes for an Empty Room")
        save("album-unfolded-fr")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an artist`() {
        val model = ArtistViewModel(library, SavedStateHandle(mapOf("id" to "contract-artist-1")))
        show { ArtistScreen(player, onBack = {}, onAlbum = {}, viewModel = model) }
        awaitText("Aurora Fields")
        compose.onNodeWithText(string(R.string.action_artist_radio)).assertIsDisplayed()
        save("artist")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a playlist`() {
        val model = PlaylistViewModel(library, notices, stack.offline, stack.outbox, stack.connectivity, SavedStateHandle(mapOf("id" to "contract-playlist-1")))
        show { PlaylistScreen(player, onBack = {}, viewModel = model) }
        awaitText("Morning")
        compose.onNodeWithText(string(R.string.action_shuffle_play)).assertIsDisplayed()
        save("playlist")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the player`() {
        show { PlayerScreen(playing, player, onClose = {}, onAlbum = {}) }
        compose.onNodeWithText("Paper Boats").assertIsDisplayed()
        compose.onNodeWithContentDescription(string(R.string.action_pause)).assertIsDisplayed()
        compose.onNodeWithContentDescription(string(R.string.action_next)).assertIsDisplayed()
        save("player")
    }

    @Test
    @Config(qualifiers = UNFOLDED)
    fun `the player on an unfolded phone shows the queue next to it`() {
        show { PlayerScreen(playing, player, onClose = {}, onAlbum = {}) }
        compose.onNodeWithText("Noorderlicht").assertIsDisplayed()
        save("player-unfolded")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `home offers ways to start listening`() {
        val model = HomeViewModel(listening)
        show { HomeScreen(player, onArtist = {}, onMix = { _, _ -> }, onLiked = {}, onRadio = {}, onSettings = {}, viewModel = model) }
        awaitText("Your 1990s Mix")
        compose.onNodeWithText(string(R.string.flow_title)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.liked_title)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.radio_title)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.mood_chill)).assertIsDisplayed()
        // A mood without tracks is not offered.
        compose.onNodeWithText(string(R.string.mood_sad)).assertDoesNotExist()
        save("home")
    }

    @Test
    @Config(qualifiers = "nl-$UNFOLDED")
    fun `home on an unfolded phone, in Dutch`() {
        val model = HomeViewModel(listening)
        show { HomeScreen(player, onArtist = {}, onMix = { _, _ -> }, onLiked = {}, onRadio = {}, onSettings = {}, viewModel = model) }
        awaitText("Your 1990s Mix")
        save("home-unfolded-nl")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a server that has not analysed its tracks offers no Flow`() {
        val model = HomeViewModel(listening)
        show(capabilities = everything.copy(vibe = false)) {
            HomeScreen(player, onArtist = {}, onMix = { _, _ -> }, onLiked = {}, onRadio = {}, onSettings = {}, viewModel = model)
        }
        awaitText("Your 1990s Mix")
        compose.onNodeWithText(string(R.string.flow_title)).assertDoesNotExist()
        compose.onNodeWithText(string(R.string.radio_title)).assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `search finds artists, albums and tracks`() {
        val model = SearchViewModel(listening, Vibe { connection.api })
        show { SearchScreen(player, onAlbum = {}, onArtist = {}, viewModel = model) }
        compose.onNodeWithText(string(R.string.search_intro)).assertIsDisplayed()
        save("search-empty")
        model.onQueryChange("fields", wait = 0)
        awaitText("Harbour")
        compose.onNodeWithText(string(R.string.library_artists)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.library_tracks)).assertIsDisplayed()
        save("search")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `search says so when nothing is found`() {
        val model = SearchViewModel(listening, Vibe { connection.api })
        show { SearchScreen(player, onAlbum = {}, onArtist = {}, viewModel = model) }
        model.onQueryChange("zzz", wait = 0)
        awaitText(string(R.string.search_nothing, "zzz"))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the liked songs`() {
        val model = LikedViewModel(likes)
        show { LikedScreen(player, onBack = {}, viewModel = model) }
        awaitText("Afterglow")
        compose.onAllNodesWithText(string(R.string.liked_title))[0].assertIsDisplayed()
        save("liked")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the menu of a track`() {
        val model = LikedViewModel(likes)
        show { LikedScreen(player, onBack = {}, viewModel = model) }
        awaitText("Afterglow")
        compose.onAllNodesWithContentDescription(string(R.string.action_menu), substring = true)[1].performClick()
        awaitText(string(R.string.action_add_to_playlist))
        compose.onNodeWithText(string(R.string.action_play_next)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.action_similar_tracks)).assertIsDisplayed()
        saveWindow("track-menu")
        compose.onNodeWithText(string(R.string.action_add_to_queue)).performClick()
        compose.waitUntil(5_000) { chosen.isNotEmpty() }
        assertEquals(listOf("queue t1-2"), chosen)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `one of the day's mixes`() {
        val model = MixViewModel(listening, SavedStateHandle(mapOf("id" to "mix0", "mood" to false)))
        show { MixScreen(player, onBack = {}, viewModel = model) }
        awaitText("Your 1990s Mix")
        compose.onNodeWithText(string(R.string.action_play_all)).assertIsDisplayed()
        save("mix")
    }

    @Test
    @Config(qualifiers = "de-$PHONE")
    fun `a mix for a mood, named in German`() {
        val model = MixViewModel(listening, SavedStateHandle(mapOf("id" to "chill", "mood" to true)))
        show { MixScreen(player, onBack = {}, viewModel = model) }
        awaitText("Daybreak")
        compose.onAllNodesWithText(string(R.string.mood_chill))[0].assertIsDisplayed()
        save("mix-mood-de")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `tracks that sound like another`() {
        val model = SimilarViewModel(listening, SavedStateHandle(mapOf("trackId" to "t0-1", "title" to "Fields")))
        show { SimilarScreen(player, onBack = {}, viewModel = model) }
        awaitText("Afterglow")
        compose.onAllNodesWithText(string(R.string.similar_title, "Fields"))[0].assertIsDisplayed()
        save("similar")
    }

    @Test
    @Config(qualifiers = TALL_PHONE)
    fun `the radio stations`() {
        val model = RadioViewModel(listening)
        show { RadioScreen(player, onBack = {}, viewModel = model) }
        awaitText("indie pop")
        compose.onNodeWithText(string(R.string.station_all)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.radio_decade, "1990")).assertIsDisplayed()
        save("radio")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a playlist is rearranged in its edit mode`() {
        // The server takes its time over the move: the removal that follows has to wait for that answer, and
        // must still be sent, and after it.
        server.on("PATCH", "/api/playlists/long/items/item0/move") {
            Thread.sleep(400)
            FakeServer.json(200, """{"success":true}""")
        }
        val model = PlaylistViewModel(library, notices, stack.offline, stack.outbox, stack.connectivity, SavedStateHandle(mapOf("id" to "long")))
        show { PlaylistScreen(player, onBack = {}, viewModel = model) }
        awaitText("Onderweg")
        compose.onNodeWithContentDescription(string(R.string.action_edit)).performClick()
        compose.waitUntil(15_000) { compose.onAllNodesWithContentDescription(string(R.string.action_move_down)).fetchSemanticsNodes().isNotEmpty() }
        save("playlist-edit")
        // The first entry goes one down: the server is told after which entry it now comes.
        compose.onAllNodesWithContentDescription(string(R.string.action_move_down))[0].performClick()
        awaitRequest("PATCH")
        val move = server.requests.first { it.method == "PATCH" }
        assertEquals("/api/playlists/long/items/item0/move", move.url.encodedPath)
        assertEquals("""{"afterItemId":"item1"}""", move.body?.utf8())
        compose.onAllNodesWithContentDescription(string(R.string.action_remove))[0].performClick()
        awaitRequest("DELETE")
        // What was second is first now, and is what goes.
        assertEquals("/api/playlists/long/items/t1-1", server.requests.first { it.method == "DELETE" }.url.encodedPath)
        assertEquals("One at a time, in the order they were made", listOf("PATCH", "DELETE"), server.requests.map { it.method }.filter { it != "GET" })
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a change to a playlist that the server refuses is undone and said`() {
        server.on("PATCH", "/api/playlists/long/items/item0/move") { FakeServer.json(403, """{"error":"Not yours"}""") }
        val told = mutableListOf<Int>()
        val listener = scope.launch(Dispatchers.Unconfined) { notices.messages.collect { told += it.text } }
        val model = PlaylistViewModel(library, notices, stack.offline, stack.outbox, stack.connectivity, SavedStateHandle(mapOf("id" to "long")))
        show { PlaylistScreen(player, onBack = {}, viewModel = model) }
        awaitText("Onderweg")
        compose.waitUntil(15_000) {
            compose.waitForIdle()
            model.playlist.state.value.value?.itemIds?.size == 9 && !model.playlist.state.value.refreshing
        }
        model.move(0, 1)
        assertEquals(listOf("item1", "item0"), model.playlist.state.value.value?.itemIds?.take(2))
        // The answer is handed over on the main thread, which only moves when it is asked to.
        compose.waitUntil(15_000) {
            compose.waitForIdle()
            told.isNotEmpty()
        }
        // The page asks the server how the playlist is, and shows that.
        compose.waitUntil(15_000) {
            compose.waitForIdle()
            model.playlist.state.value.value?.itemIds?.take(2) == listOf("item0", "item1")
        }
        listener.cancel()
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a playlist is renamed and deleted from its menu`() {
        val model = PlaylistViewModel(library, notices, stack.offline, stack.outbox, stack.connectivity, SavedStateHandle(mapOf("id" to "long")))
        show { PlaylistScreen(player, onBack = {}, viewModel = model) }
        awaitText("Onderweg")
        // The first "menu" on the page is the playlist's own, in the bar at the top; the others are the tracks'.
        compose.onAllNodesWithContentDescription(string(R.string.action_menu))[0].performClick()
        awaitText(string(R.string.action_rename))
        saveWindow("playlist-menu")
        compose.onNodeWithText(string(R.string.action_delete)).performClick()
        awaitText(string(R.string.playlist_delete_body, "Onderweg"))
        saveWindow("playlist-delete")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a track is added to a playlist of the account's own, or to a new one`() {
        val model = PlaylistActionsViewModel(library, notices, stack.outbox, stack.connectivity)
        val track = playing.queue[2].toTrack()
        var done = false
        show { if (!done) PlaylistPicker(listOf(track), model, onDone = { done = true }) }
        awaitText("Morning")
        compose.onNodeWithText(string(R.string.playlist_new)).assertIsDisplayed()
        saveWindow("playlist-picker")
        compose.onNodeWithText("Morning").performClick()
        compose.waitUntil(15_000) {
            compose.waitForIdle()
            server.requestsTo("/api/playlists/contract-playlist-1/items").isNotEmpty()
        }
        assertEquals("""{"trackIds":["q2"]}""", server.requestsTo("/api/playlists/contract-playlist-1/items").first().body?.utf8())
        // After the server's answer the saved copy of the playlist is thrown away; that is over before
        // the test's database closes.
        model.finish()
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the player shows the lyrics, and the line that is sung`() {
        show { PlayerScreen(playing, player, onClose = {}, onAlbum = {}) }
        compose.onNodeWithContentDescription(string(R.string.player_lyrics)).performClick()
        awaitText("Paper boats on the water")
        save("player-lyrics")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the sleep timer is set from the player`() {
        show { PlayerScreen(playing, player, onClose = {}, onAlbum = {}) }
        compose.onNodeWithContentDescription(string(R.string.sleep_title)).performClick()
        awaitText(string(R.string.sleep_end_of_track))
        saveWindow("sleep-timer")
        compose.onNodeWithText(string(R.string.sleep_end_of_track)).performClick()
        compose.waitUntil(5_000) { player.sleep.value != null }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the queue is edited from the player`() {
        show { PlayerScreen(playing, player, onClose = {}, onAlbum = {}) }
        compose.onNodeWithContentDescription(string(R.string.player_queue)).performClick()
        awaitText("Noorderlicht")
        compose.onNodeWithText(string(R.string.action_edit)).performClick()
        compose.waitUntil(5_000) { compose.onAllNodesWithContentDescription(string(R.string.action_move_up)).fetchSemanticsNodes().isNotEmpty() }
        save("player-queue-edit")
    }

    private fun showSettings(capabilities: Capabilities = everything) {
        runBlocking {
            sessions.adopt(Credentials(server = server.address.display, apiKey = "the-key", apiKeyId = "contract-key-1", userId = "contract-user", username = "contract-listener", deviceName = "Honor Magic V5"))
        }
        val settings = PlaybackSettings(PreferenceDataStoreFactory.create(scope = scope) { File(folder.root, "playback.preferences_pb") }, scope)
        val model = SettingsViewModel(sessions, settings, listening, PlayerConnection(context), PlaybackLog(), notices, LocalNetworkGate(sdk = 35, granted = { true }), scope)
        val offline = OfflineSettingsViewModel(stack.settings, stack.offline, scope)
        val notificationCheckModel = NotificationCheckViewModel(notificationCheck)
        val updateModel = UpdateViewModel(updateCheck, updateInstaller)
        show(capabilities) {
            SettingsScreen(onBack = {}, onLicenses = {}, onDiagnosis = {}, viewModel = model, offline = offline, notifications = notificationCheckModel, updates = updateModel)
        }
    }

    private val notificationCheck by lazy { NotificationCheck(context) }

    /** What stands in for GitHub: it has one release of the app that is newer than the app of these tests. */
    private val github by lazy {
        MockWebServer().also {
            repeat(4) { _ -> it.enqueue(MockResponse.Builder().code(200).body("""[{"tag_name":"v1.48.0"},{"tag_name":"android-v0.6.0-beta.2","draft":false,"prerelease":true}]""").build()) }
            it.start()
        }
    }
    private val updateCheck by lazy { UpdateCheck(context, ReleaseFeed("KimaHub-Android/0.6.0-beta.1", github.url("/releases")), "0.6.0-beta.1") { 1_800_000_000_000L } }

    /** Android as updating asks it: it has not allowed this app to install apps yet. Nothing is downloaded before it does. */
    private val installPackages = object : AndroidPackages {
        override fun own() = PackageFacts("io.github.oxygengs.kimahub", 6_000, null)

        override fun of(file: File): PackageFacts? = null

        override fun canInstall() = false

        override fun permissionIntent() = Intent("allow-installing")

        override fun install(file: File) = error("Not reached in these tests")
    }
    private val updateInstaller by lazy { UpdateInstaller(folder.newFolder("updates"), UpdateDownload("x", github.url("/dl"), hosts = emptySet()), installPackages, scope) }

    /** As after the day's look found a newer version. */
    private fun aNewerVersionWasFound() {
        assertTrue(runBlocking { updateCheck.lookIfDue() })
        assertEquals("0.6.0-beta.2", updateCheck.notice.value?.version)
    }

    private fun openedInTheBrowser(): String? = shadowOf(context as Application).nextStartedActivity?.takeIf { it.action == Intent.ACTION_VIEW }?.dataString

    @Test
    @Config(qualifiers = PHONE)
    fun `the settings offer the look for updates, on until it is turned off`() {
        showSettings()
        awaitText("contract-listener")
        val switch = compose.onNodeWithText(string(R.string.updates_look)).performScrollTo()
        switch.assertIsDisplayed().assertIsOn()
        compose.onNodeWithText(string(R.string.updates_look_hint), substring = true).assertIsDisplayed()
        // Nothing was found, so nothing is said or offered.
        assertTrue(compose.onAllNodesWithText(string(R.string.updates_view)).fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText(string(R.string.updates_install)).fetchSemanticsNodes().isEmpty())
        save("settings-updates")

        switch.performClick()
        compose.waitUntil(5_000) { !updateCheck.on.value }
        switch.assertIsOff()
        switch.performClick()
        compose.waitUntil(5_000) { updateCheck.on.value }
        switch.assertIsOn()
        // The screen itself asks GitHub nothing.
        assertEquals(0, github.requestCount)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the settings say which newer version exists, and lead to its page`() {
        aNewerVersionWasFound()
        showSettings()
        awaitText("contract-listener")
        compose.onNodeWithText(string(R.string.updates_available, "0.6.0-beta.2")).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(string(R.string.updates_available_hint)).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(string(R.string.updates_install)).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(string(R.string.updates_view)).performScrollTo().assertIsDisplayed()
        save("settings-update-available")

        compose.onNodeWithText(string(R.string.updates_view)).performClick()
        compose.waitForIdle()
        assertEquals("https://github.com/OxygenGS/kima-hub/releases/tag/android-v0.6.0-beta.2", openedInTheBrowser())
        // Looked at: the first page need not say it again, and the settings go on saying it.
        assertNull(updateCheck.notice.value)
        compose.onNodeWithText(string(R.string.updates_available, "0.6.0-beta.2")).assertIsDisplayed()

        // With the switch off, what was found is not said.
        compose.onNodeWithText(string(R.string.updates_look)).performClick()
        compose.waitUntil(5_000) { compose.onAllNodesWithText(string(R.string.updates_available, "0.6.0-beta.2")).fetchSemanticsNodes().isEmpty() }
        assertEquals(1, github.requestCount)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `updating asks Android's permission first, and downloads nothing before it is given`() {
        aNewerVersionWasFound()
        showSettings()
        awaitText("contract-listener")
        compose.onNodeWithText(string(R.string.updates_install)).performScrollTo().performClick()
        compose.onNodeWithText(string(R.string.updates_permission)).performScrollTo().assertIsDisplayed()
        save("settings-update-permission")
        compose.onNodeWithText(string(R.string.updates_permission_open)).performClick()
        compose.waitForIdle()
        assertEquals("allow-installing", shadowOf(context as Application).nextStartedActivity?.action)
        // Only the list of releases was asked for: no file.
        assertEquals(1, github.requestCount)

        // Not now: the button is there again.
        compose.onNodeWithText(string(R.string.updates_cancel)).performClick()
        compose.onNodeWithText(string(R.string.updates_install)).performScrollTo().assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = "nl-$TALL_PHONE")
    fun `a newer version in the settings, in Dutch`() {
        aNewerVersionWasFound()
        showSettings()
        awaitText("contract-listener")
        compose.onNodeWithText("Versie 0.6.0-beta.2 is beschikbaar").performScrollTo().assertIsDisplayed()
        save("settings-update-available-nl")
    }

    private fun showHomeWithUpdates() {
        val model = HomeViewModel(listening)
        show {
            val update by updateCheck.notice.collectAsState()
            HomeScreen(
                player, onArtist = {}, onMix = { _, _ -> }, onLiked = {}, onRadio = {}, onSettings = {}, viewModel = model,
                update = update,
                onViewUpdate = {
                    updateCheck.dismiss(it)
                    chosen += "view ${it.page}"
                },
                onDismissUpdate = updateCheck::dismiss,
            )
        }
        awaitText("Your 1990s Mix")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `home says that a newer version exists until it is put away`() {
        aNewerVersionWasFound()
        showHomeWithUpdates()
        val notice = string(R.string.updates_notice, "0.6.0-beta.2")
        compose.onNodeWithText(notice).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.updates_install)).assertIsDisplayed()
        // The rest of the page is as it is without it.
        compose.onNodeWithText(string(R.string.radio_title)).assertIsDisplayed()
        save("home-update")

        compose.onNodeWithContentDescription(string(R.string.action_close)).performClick()
        compose.waitUntil(5_000) { compose.onAllNodesWithText(notice).fetchSemanticsNodes().isEmpty() }
        assertNull(updateCheck.notice.value)
        assertEquals("The settings go on saying it", "0.6.0-beta.2", updateCheck.available.value?.version)
        assertTrue(chosen.isEmpty())
    }

    @Test
    @Config(qualifiers = "nl-$PHONE")
    fun `the notice on home starts the update, and is then done, in Dutch`() {
        aNewerVersionWasFound()
        showHomeWithUpdates()
        compose.onNodeWithText("Er is een nieuwere versie van de app: 0.6.0-beta.2").assertIsDisplayed()
        save("home-update-nl")
        compose.onNodeWithText("Bijwerken").performClick()
        compose.waitUntil(5_000) { compose.onAllNodesWithText("Bijwerken").fetchSemanticsNodes().isEmpty() }
        assertEquals(listOf("view https://github.com/OxygenGS/kima-hub/releases/tag/android-v0.6.0-beta.2"), chosen)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `home says nothing about versions when there is nothing newer`() {
        showHomeWithUpdates()
        assertTrue(compose.onAllNodesWithText(string(R.string.updates_view)).fetchSemanticsNodes().isEmpty())
        assertEquals(0, github.requestCount)
    }

    @Test
    @Config(qualifiers = TALL_PHONE)
    fun `the settings`() {
        showSettings()
        awaitText("contract-listener")
        compose.onNodeWithText(string(R.string.settings_quality_wifi)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.settings_quality_mobile)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.settings_follow_devices)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.settings_open_web)).assertIsDisplayed()
        save("settings")
    }

    @Test
    @Config(qualifiers = "es-$TALL_PHONE")
    fun `the settings in Spanish`() {
        showSettings()
        awaitText("contract-listener")
        save("settings-es")
    }

    private fun group(key: String, kind: GroupKind, title: String, subtitle: String, album: Int, tracks: Int, done: Int, failed: Int = 0, gone: Int = 0) =
        SavedGroupView(key, kind, key, title, subtitle, "native:albums/al$album.png", tracks = tracks, done = done, failed = failed, gone = gone, bytes = done * 31_400_000L)

    private val savedGroups = listOf(
        group("a", GroupKind.ALBUM, "Nocturnes for an Empty Room", "The Paper Kites", album = 3, tracks = 10, done = 10),
        group("b", GroupKind.PLAYLIST, "Onderweg", "contract-listener", album = 1, tracks = 42, done = 17),
        group("c", GroupKind.TRACK, "Noorderlicht", "Noordzee", album = 2, tracks = 1, done = 0),
    )

    private fun showDownloads(state: DownloadsState) = show { DownloadsContent(state, onBack = {}, onOpen = {}, onRemove = { chosen += "remove ${it.key}" }, onTryAgain = { chosen += "again" }) }

    @Test
    @Config(qualifiers = PHONE)
    fun `the downloads page with nothing on it says how to download`() {
        showDownloads(DownloadsState(groups = emptyList()))
        compose.onNodeWithText(string(R.string.offline_empty_title)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.offline_empty_detail)).assertIsDisplayed()
        save("downloads-empty")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the downloads page while a download runs`() {
        showDownloads(DownloadsState(groups = savedGroups, usedBytes = 847_000_000, limitBytes = 10L * 1024 * 1024 * 1024, running = true, fraction = 0.4f, pending = 3))
        compose.onNodeWithText(string(R.string.offline_notification_title)).assertIsDisplayed()
        compose.onNodeWithText(context.resources.getQuantityString(R.plurals.offline_tracks_downloaded, 42, "17", 42), substring = true).assertIsDisplayed()
        compose.onNodeWithText(context.resources.getQuantityString(R.plurals.offline_pending_count, 3, 3)).assertIsDisplayed()
        compose.onNodeWithText("10 GB", substring = true).assertIsDisplayed()
        save("downloads-running")
    }

    @Test
    @Config(qualifiers = "nl-$PHONE")
    fun `the downloads page in Dutch, waiting for Wi-Fi`() {
        showDownloads(DownloadsState(groups = savedGroups, usedBytes = 847_000_000, limitBytes = null, reason = WaitingReason.Wifi))
        compose.onNodeWithText("Wacht op wifi").assertIsDisplayed()
        save("downloads-waiting-nl")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the downloads page says in words what went wrong, and offers to try again and to remove`() {
        val troubled = listOf(
            group("a", GroupKind.ALBUM, "Nocturnes for an Empty Room", "The Paper Kites", album = 3, tracks = 10, done = 7, failed = 2, gone = 1),
            savedGroups[1],
        )
        showDownloads(DownloadsState(groups = troubled, usedBytes = 9_900_000_000, limitBytes = 10L * 1024 * 1024 * 1024, reason = WaitingReason.StorageLimit))
        compose.onNodeWithText(string(R.string.offline_failed)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.offline_gone)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.offline_storage_full)).assertIsDisplayed()
        save("downloads-failure")
        compose.onNodeWithText(string(R.string.offline_try_again)).performClick()
        compose.onAllNodesWithContentDescription(string(R.string.offline_remove_download))[0].performClick()
        compose.onNodeWithText(string(R.string.offline_remove_download_question, "Nocturnes for an Empty Room")).assertIsDisplayed()
        saveWindow("downloads-remove-question")
        compose.onNodeWithText(string(R.string.offline_remove_download)).performClick()
        compose.waitForIdle()
        assertEquals(listOf("again", "remove a"), chosen)
    }

    @Test
    @Config(qualifiers = "nl-$UNFOLDED")
    fun `the downloads page on an unfolded phone, in Dutch`() {
        showDownloads(DownloadsState(groups = savedGroups, usedBytes = 847_000_000, limitBytes = 10L * 1024 * 1024 * 1024, running = true, fraction = null))
        compose.onNodeWithText("Muziek downloaden").assertIsDisplayed()
        save("downloads-unfolded-nl")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the download of an album, from offered to downloaded`() {
        val model = AlbumViewModel(library, stack.offline, notices, SavedStateHandle(mapOf("id" to "al3")))
        show { AlbumScreen(player, onBack = {}, onArtist = {}, viewModel = model) }
        awaitText("Paper Boats")
        compose.onNodeWithText(string(R.string.offline_download)).assertIsDisplayed()
        save("album-download-offered")

        compose.onNodeWithText(string(R.string.offline_download)).performClick()
        awaitText(context.resources.getQuantityString(R.plurals.offline_tracks_downloaded, 9, "0", 9))
        save("album-download-progress")

        runBlocking { stack.downloader.runQueue() }
        awaitText(string(R.string.offline_downloaded))
        save("album-downloaded")

        compose.onNodeWithText(string(R.string.offline_downloaded)).performClick()
        compose.onNodeWithText(string(R.string.offline_remove_download_detail)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.offline_remove_download)).performClick()
        awaitText(string(R.string.offline_download))
        compose.waitUntil(5_000) { stack.files.ids().isEmpty() }
    }

    @Test
    @Config(qualifiers = "nl-$UNFOLDED")
    fun `a downloaded album on an unfolded phone, in Dutch`() {
        val model = AlbumViewModel(library, stack.offline, notices, SavedStateHandle(mapOf("id" to "al3")))
        show { AlbumScreen(player, onBack = {}, onArtist = {}, viewModel = model) }
        awaitText("Paper Boats")
        compose.onNodeWithText("Downloaden").performClick()
        awaitText("0 van 9 nummers gedownload")
        runBlocking { stack.downloader.runQueue() }
        awaitText("Gedownload")
        save("album-downloaded-unfolded-nl")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an account that may not keep music sees nothing about downloads on an album`() {
        val model = AlbumViewModel(library, stack.offline, notices, SavedStateHandle(mapOf("id" to "al3")))
        show(capabilities = everything.copy(keepOffline = false)) { AlbumScreen(player, onBack = {}, onArtist = {}, viewModel = model) }
        awaitText("Paper Boats")
        assertEquals(0, compose.onAllNodesWithText(string(R.string.offline_download)).fetchSemanticsNodes().size)
        compose.onAllNodesWithContentDescription(string(R.string.action_menu))[1].performClick()
        awaitText(string(R.string.action_play_next))
        assertEquals(0, compose.onAllNodesWithText(string(R.string.offline_download)).fetchSemanticsNodes().size)
    }

    /** An album of which the first three tracks are on the device, looked at with no connection. */
    private fun showAlbumOffline() {
        runBlocking {
            listOf("t3-0", "t3-1", "t3-2").forEach { stack.offline.saveTrack(Track(id = it, title = it)) }
            stack.downloader.runQueue()
            library.album("al3").collect {}
        }
        stack.goOffline()
        val model = AlbumViewModel(library, stack.offline, notices, SavedStateHandle(mapOf("id" to "al3")))
        show(offline = true) {
            Column(Modifier.fillMaxSize()) {
                NoConnectionBar(onShowDownloads = { chosen += "downloads" })
                AlbumScreen(player, onBack = {}, onArtist = {}, viewModel = model)
            }
        }
        awaitText("Daybreak")
    }

    @Test
    @Config(qualifiers = TALL_PHONE)
    fun `without a connection a bar says so, and tracks that are not downloaded are dimmed`() {
        showAlbumOffline()
        compose.onNodeWithText(string(R.string.offline_no_connection)).assertIsDisplayed()
        save("no-connection")
        compose.onNodeWithText(string(R.string.offline_show_downloads)).performClick()
        assertEquals(listOf("downloads"), chosen)
        val notDownloaded = SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, string(R.string.offline_not_downloaded))
        val downloaded = SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, string(R.string.offline_downloaded))
        assertEquals(3, compose.onAllNodes(downloaded).fetchSemanticsNodes().size)
        assertTrue(compose.onAllNodes(notDownloaded).fetchSemanticsNodes().size >= 3)
    }

    @Test
    @Config(qualifiers = "nl-$UNFOLDED")
    fun `without a connection, on an unfolded phone, in Dutch`() {
        showAlbumOffline()
        compose.onNodeWithText("Geen verbinding", substring = true).assertIsDisplayed()
        save("no-connection-unfolded-nl")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the offline settings`() {
        showSettings()
        awaitText("contract-listener")
        compose.onNodeWithText(string(R.string.offline_wifi_only)).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(string(R.string.offline_quality_detail)).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(string(R.string.offline_remove_all)).performScrollTo().assertIsDisplayed()
        save("settings-offline")
        compose.onNodeWithText(string(R.string.offline_limit)).performClick()
        listOf("1 GB", "5 GB", "25 GB", "50 GB", string(R.string.offline_no_limit)).forEach { compose.onNodeWithText(it).assertIsDisplayed() }
        assertEquals("The limit in use is on the row and among the choices", 2, compose.onAllNodesWithText("10 GB").fetchSemanticsNodes().size)
        saveWindow("settings-offline-limit")
        compose.onNodeWithText("25 GB").performClick()
        // Written by the settings' own thread, which the screen's clock knows nothing of: real time is waited.
        val deadline = System.currentTimeMillis() + 5_000
        while (stack.settings.limitBytes.value != 25L * 1024 * 1024 * 1024 && System.currentTimeMillis() < deadline) {
            compose.waitForIdle()
            Thread.sleep(50)
        }
        assertEquals(25L * 1024 * 1024 * 1024, stack.settings.limitBytes.value)
        compose.onNodeWithText("25 GB").assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = "nl-$UNFOLDED")
    fun `the offline settings on an unfolded phone, in Dutch`() {
        showSettings()
        awaitText("contract-listener")
        compose.onNodeWithText("Alleen via wifi downloaden").performScrollTo().assertIsDisplayed()
        save("settings-offline-unfolded-nl")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the settings of an account that may not keep music say so in one line`() {
        showSettings(everything.copy(keepOffline = false))
        awaitText("contract-listener")
        compose.onNodeWithText(string(R.string.offline_not_allowed)).performScrollTo().assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText(string(R.string.offline_wifi_only)).fetchSemanticsNodes().size)
        save("settings-offline-not-allowed")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the check for notifications is off until turned on, and only where the server has them`() {
        showSettings()
        awaitText("contract-listener")
        assertTrue(compose.onAllNodesWithText(string(R.string.notifications_background)).fetchSemanticsNodes().isEmpty())
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the check for notifications is turned on where the app may show them`() {
        showSettings(everything.copy(notifications = true))
        awaitText("contract-listener")
        val switch = compose.onNodeWithText(string(R.string.notifications_background)).performScrollTo()
        assertFalse(notificationCheck.on.value)
        // Not allowed yet: the system is asked first, and nothing is turned on before it answers.
        switch.performClick()
        compose.waitForIdle()
        assertFalse(notificationCheck.on.value)

        shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        switch.performClick()
        compose.waitUntil(5_000) { notificationCheck.on.value }
        save("settings-notifications")
        switch.performClick()
        compose.waitUntil(5_000) { !notificationCheck.on.value }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a check that was allowed once and no longer may show notifications says so`() {
        notificationCheck.set(true)
        showSettings(everything.copy(notifications = true))
        awaitText("contract-listener")
        compose.onNodeWithText(string(R.string.notifications_not_allowed)).performScrollTo().assertIsDisplayed()
    }

    private companion object {
        const val PHONE = "w412dp-h892dp-xhdpi"

        /** Taller than any phone, so that a long page is in the picture from top to bottom. */
        const val TALL_PHONE = "w412dp-h1900dp-xhdpi"
        const val UNFOLDED = "w724dp-h784dp-xhdpi"
    }
}
