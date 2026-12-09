package io.github.oxygengs.kimahub.ui

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.printToString
import androidx.compose.ui.unit.dp
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import coil3.ImageLoader
import coil3.SingletonImageLoader
import coil3.annotation.DelicateCoilApi
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import io.github.oxygengs.kimahub.core.data.Audiobooks
import io.github.oxygengs.kimahub.core.data.Discovery
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Notifications
import io.github.oxygengs.kimahub.core.data.Podcasts
import io.github.oxygengs.kimahub.core.data.Vibe
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import io.github.oxygengs.kimahub.player.FlowMode
import io.github.oxygengs.kimahub.player.PlaybackSettings
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.SleepTimer
import io.github.oxygengs.kimahub.ui.common.Capabilities
import io.github.oxygengs.kimahub.ui.common.CoverUrls
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.LocalCoverUrls
import io.github.oxygengs.kimahub.ui.common.LocalLikedIds
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.LocalSavedTracks
import io.github.oxygengs.kimahub.ui.common.LocalTrackMenu
import io.github.oxygengs.kimahub.ui.common.LocalWideLayout
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.common.TrackMenuActions
import io.github.oxygengs.kimahub.ui.common.TrackMenuSheet
import io.github.oxygengs.kimahub.ui.common.TrackMenuState
import io.github.oxygengs.kimahub.ui.connect.Message
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.theme.KimaTheme
import java.io.File
import java.util.Collections
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.rules.TemporaryFolder

/**
 * What the screen tests of podcasts, audiobooks, notifications and the rest share: the stand-in server
 * with [DemoServer]'s collection, the app's objects around it, and the ways to draw a screen, wait for
 * it and save a picture of it (build/outputs/screenshots), as [ScreensTest] does.
 */
@OptIn(DelicateCoilApi::class)
abstract class ScreenHarness {
    @get:Rule
    val compose = createComposeRule()

    @get:Rule
    val folder = TemporaryFolder()

    protected val context: Context = ApplicationProvider.getApplicationContext()
    protected val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    protected val server = FakeServer().also { DemoServer.fill(it) }
    protected val cache: LibraryCache = Room.inMemoryDatabaseBuilder(context, LibraryCache::class.java).allowMainThreadQueries().build()
    protected val connection = testConnections().open(server.address, key = { "the-key" })
    protected val library = Library(cache, { connection.api })
    protected val listening = Listening(cache, { connection.api })
    private val likes = Likes(cache, { connection.api })
    protected val notices = Notices()

    /** The account of a server of contract level 4 with everything; changed by the tests that need less. */
    @Volatile
    protected var account = Account(
        userId = "contract-user",
        username = "contract-listener",
        canRequestAlbums = true,
        apiLevel = 4,
        capabilities = setOf("likes", "lyrics", "vibe", "podcasts", "audiobooks", "notifications", "discover", "releaseRadar"),
    )

    protected val stack by lazy { OfflineStack(context, folder.root, scope) { connection } }
    protected val places by lazy { SpokenProgress({ connection.api }, stack.outbox) }
    protected val podcasts by lazy { Podcasts(cache, { connection.api }, places, onUnsubscribed = stack.offline::removeEpisodesOf) }
    protected val audiobooks by lazy { Audiobooks(cache, { connection.api }, { account }, places) }
    protected val notifications by lazy { Notifications({ connection.api }, PreferenceDataStoreFactory.create(scope = scope) { File(folder.root, "told.preferences_pb") }) }
    protected val vibe = Vibe { connection.api }
    protected val discovery by lazy { Discovery(cache, { connection.api }, { account }) }
    private val playbackSettings by lazy { PlaybackSettings(PreferenceDataStoreFactory.create(scope = scope) { File(folder.root, "player.preferences_pb") }, scope) }
    private val phone by lazy { PlayerConnection(context) }
    protected val castController by lazy { castFor(connection, phone, notices, scope) }
    protected val player by lazy {
        PlayerViewModel(phone, library, listening, likes, SleepTimer(), FlowMode(), notices, stack.offline, stack.connectivity, playbackSettings, castController)
    }

    /** Everything the server of these tests has, as the app sees it. */
    protected val everything get() = Capabilities.of(account)

    private val trackMenu = TrackMenuState()

    /** What the menu of a track was asked to do. */
    protected val chosen: MutableList<String> = Collections.synchronizedList(mutableListOf())

    /** What the app said at the bottom of the screen, as the resource of each message. */
    protected val told: MutableList<Message> = Collections.synchronizedList(mutableListOf())

    @Before
    fun decodePicturesOnTheMainThread() {
        // See ScreensTest: Robolectric's picture decoder only works on the main thread.
        SingletonImageLoader.setUnsafe(ImageLoader.Builder(context).decoderCoroutineContext(Dispatchers.Main.immediate).build())
        scope.launch { notices.messages.collect { told += it } }
    }

    @After
    fun tearDown() {
        SingletonImageLoader.get(context).shutdown()
        SingletonImageLoader.reset()
        scope.finish()
        stack.close()
        cache.close()
        server.close()
    }

    protected fun string(id: Int, vararg arguments: Any): String = context.getString(id, *arguments)

    protected fun plural(id: Int, count: Int): String = context.resources.getQuantityString(id, count, count)

    protected fun show(capabilities: Capabilities = everything, offline: Boolean = false, content: @Composable () -> Unit) = compose.setContent {
        KimaTheme {
            BoxWithConstraints(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                val covers = CoverUrls { reference, pixels -> connection.coverUrl(reference, pixels).toString() }
                CompositionLocalProvider(
                    LocalCoverUrls provides covers,
                    LocalWideLayout provides (maxWidth >= 600.dp),
                    LocalCapabilities provides capabilities,
                    LocalLikedIds provides emptySet(),
                    LocalTrackMenu provides trackMenu,
                    LocalSavedTracks provides stack.offline.trackStates.collectAsState().value,
                    LocalOffline provides offline,
                ) {
                    content()
                    TrackMenuSheet(
                        trackMenu,
                        TrackMenuActions(
                            liked = { false },
                            onLike = { chosen += "like ${it.id}" },
                            onPlayNext = { chosen += "next ${it.id}" },
                            onAddToQueue = { chosen += "queue ${it.id}" },
                            onAddToPlaylist = { chosen += "playlist ${it.id}" },
                            onAlbum = { chosen += "album $it" },
                            onArtist = { chosen += "artist $it" },
                            onSimilar = { chosen += "similar ${it.id}" },
                            onFlow = { chosen += "flow ${it.id}" },
                            onSongPath = { chosen += "path ${it.id}" },
                        ),
                    )
                }
            }
        }
    }

    protected fun awaitText(text: String) = try {
        awaitIdly { compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }
    } catch (late: ComposeTimeoutException) {
        throw AssertionError("\"$text\" did not appear. On screen:\n${compose.onRoot().printToString()}\nAsked of the server:\n${asked()}", late)
    }

    protected fun awaitLabel(label: String) = try {
        awaitIdly { compose.onAllNodesWithContentDescription(label).fetchSemanticsNodes().isNotEmpty() }
    } catch (late: ComposeTimeoutException) {
        throw AssertionError("Nothing labelled \"$label\" appeared. On screen:\n${compose.onRoot().printToString()}", late)
    }

    /**
     * Waits until [what] is true. An answer from the server is handed over on the main thread, which here
     * only moves when it is asked to: each look lets it run first.
     */
    protected fun awaitIdly(millis: Long = 15_000, what: () -> Boolean) = compose.waitUntil(millis) {
        compose.waitForIdle()
        what()
    }

    /** Waits for a request of [method] to a path for which [path] is true. */
    protected fun awaitRequest(method: String, path: (String) -> Boolean) = try {
        compose.waitUntil(15_000) {
            compose.waitForIdle()
            server.requests.any { it.method == method && path(it.url.encodedPath) }
        }
    } catch (late: ComposeTimeoutException) {
        throw AssertionError("No such $method was sent. On screen:\n${compose.onRoot().printToString()}\nAsked of the server:\n${asked()}", late)
    }

    protected fun awaitTold(text: Int) = try {
        awaitIdly { told.any { it.text == text } }
    } catch (late: ComposeTimeoutException) {
        throw AssertionError("\"${string(text)}\" was not said; said were: ${told.map { string(it.text) }}", late)
    }

    /** Waits until [entry] is among what was [chosen]. */
    protected fun awaitChosen(entry: String) = try {
        awaitIdly { entry in chosen }
    } catch (late: ComposeTimeoutException) {
        throw AssertionError("\"$entry\" was not chosen; chosen were $chosen, said were ${told.map { string(it.text) }}. On screen:\n${compose.onRoot().printToString()}\nAsked of the server:\n${asked()}", late)
    }

    /** Scrolls the page's list to what shows [text], composing it first where the list had not yet. */
    protected fun scrollTo(text: String): SemanticsNodeInteraction {
        compose.onAllNodes(hasScrollToNodeAction()).onFirst().performScrollToNode(hasText(text, substring = true))
        return compose.onNodeWithText(text, substring = true)
    }

    protected fun asked(): String = server.requests.joinToString("\n") { "${it.method} ${it.url.encodedPath}?${it.url.encodedQuery.orEmpty()}" }

    /** Waits until the pictures asked for have arrived and been drawn, then saves what is on screen. */
    protected fun save(name: String) {
        var before = -1
        var quiet = 0
        while (quiet < 3) {
            Thread.sleep(120)
            compose.waitForIdle()
            val now = server.requests.size
            if (now == before) quiet++ else quiet = 0
            before = now
        }
        val directory = File(System.getProperty("kima.screenshots") ?: "build/outputs/screenshots").apply { mkdirs() }
        compose.onRoot().captureRoboImage(File(directory, "$name.png").path)
    }

    /** As [save], for what is drawn over the page in a window of its own: a menu, a question. */
    protected fun saveWindow(name: String) {
        compose.waitForIdle()
        Thread.sleep(300)
        compose.waitForIdle()
        val directory = File(System.getProperty("kima.screenshots") ?: "build/outputs/screenshots").apply { mkdirs() }
        captureScreenRoboImage(File(directory, "$name.png").path)
    }

    companion object {
        const val PHONE = "w412dp-h892dp-xhdpi"
        const val UNFOLDED = "w724dp-h784dp-xhdpi"
    }
}
