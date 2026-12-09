package io.github.oxygengs.kimahub

import android.app.Application
import android.content.ComponentName
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.widget.TextView
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.inspector.WindowInspector
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.printToString
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import coil3.ImageLoader
import coil3.SingletonImageLoader
import coil3.annotation.DelicateCoilApi
import com.github.takahirom.roborazzi.captureScreenRoboImage
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.android.testing.HiltAndroidRule
import dagger.hilt.android.testing.HiltAndroidTest
import dagger.hilt.android.testing.HiltTestApplication
import dagger.hilt.android.testing.UninstallModules
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.di.KeyStorageModule
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.player.PlaybackService
import io.github.oxygengs.kimahub.player.QueueStore
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.surfaces.HomeSurfaces
import io.github.oxygengs.kimahub.surfaces.PlayerWidget
import io.github.oxygengs.kimahub.ui.DemoServer
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The whole app as it is put together on a device, against a stand-in server: only the Keystore is
 * replaced. What the tests of one screen cannot show is checked here: that every page can be reached
 * and left again, and that what one page starts arrives at another.
 */
@HiltAndroidTest
@UninstallModules(KeyStorageModule::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(application = HiltTestApplication::class, qualifiers = "w412dp-h892dp-xhdpi")
@OptIn(DelicateCoilApi::class)
class AppTest {
    @get:Rule(order = 0)
    val hilt = HiltAndroidRule(this)

    @get:Rule(order = 1)
    val compose = createEmptyComposeRule()

    @Module
    @InstallIn(SingletonComponent::class)
    object KeysInMemory {
        @Provides
        @Singleton
        fun credentialStore(@ApplicationContext context: Context) = CredentialStore(File(context.noBackupFilesDir, "link.bin"), MemorySecretBox())
    }

    @Inject lateinit var sessions: SessionRepository
    @Inject lateinit var queueStore: QueueStore
    @Inject lateinit var surfaces: HomeSurfaces
    @Inject lateinit var shortcuts: ShortcutInbox

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val server = FakeServer().also { DemoServer.fill(it, everything = true) }
    private lateinit var app: ActivityScenario<MainActivity>

    @Before
    fun linked() {
        hilt.inject()
        // No playback service on a JVM: the screens are told it cannot be reached, as when Android refuses.
        shadowOf(context as Application).declareComponentUnbindable(ComponentName(context, PlaybackService::class.java))
        // As in the tests of single screens: Robolectric decodes pictures on the main thread only.
        SingletonImageLoader.setUnsafe(ImageLoader.Builder(context).decoderCoroutineContext(Dispatchers.Main.immediate).build())
        runBlocking {
            sessions.start()
            sessions.adopt(Credentials(server = server.address.display, apiKey = "the-key", apiKeyId = "contract-key-1", userId = "contract-user", username = "contract-listener", deviceName = "Honor Magic V5"))
        }
        app = ActivityScenario.launch(MainActivity::class.java)
    }

    @After
    fun tearDown() {
        app.close()
        SingletonImageLoader.get(context).shutdown()
        SingletonImageLoader.reset()
        server.close()
    }

    private fun string(id: Int, vararg arguments: Any) = context.getString(id, *arguments)

    private fun await(what: String, condition: () -> Boolean) = try {
        compose.waitUntil(20_000) {
            // With the clock in the test's hands (see the test that types in a dialog), time passes here.
            // Otherwise the app's main thread is let run first: it only moves when asked to, and a request
            // that follows the answer to an earlier one is not sent before that answer is handed over on it.
            if (!compose.mainClock.autoAdvance) compose.mainClock.advanceTimeBy(50) else compose.waitForIdle()
            condition()
        }
    } catch (late: ComposeTimeoutException) {
        val screen = compose.onAllNodes(isRoot()).fetchSemanticsNodes().indices.joinToString("\n") { compose.onAllNodes(isRoot())[it].printToString() }
        val asked = server.requests.joinToString("\n") { "${it.method} ${it.url.encodedPath}?${it.url.encodedQuery.orEmpty()}" }
        throw AssertionError("$what did not happen. On screen:\n$screen\nAsked of the server:\n$asked", late)
    }

    private fun awaitText(text: String) = await("\"$text\"") { compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }

    private fun awaitGone(text: String) = await("\"$text\" going away") { compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isEmpty() }

    private fun tab(label: Int) = compose.onNode(hasText(string(label)) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab))

    private fun back() {
        compose.waitForIdle()
        app.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        compose.waitForIdle()
    }

    /** Lets frames pass until every window has been laid out, without the waiting that would hang. */
    private fun frames() {
        fun unsettled(): Boolean {
            fun pending(view: View): Boolean =
                (view is ViewRootForTest && view.hasPendingMeasureOrLayout) || (view is ViewGroup && (0 until view.childCount).any { pending(view.getChildAt(it)) })
            return WindowInspector.getGlobalWindowViews().any(::pending)
        }
        var settled = 0
        var passed = 0
        while (settled < 3 && passed++ < 300) {
            shadowOf(Looper.getMainLooper()).idle()
            compose.mainClock.advanceTimeByFrame()
            if (unsettled()) settled = 0 else settled++
        }
    }

    private fun picture(name: String, settle: Boolean = true) {
        if (settle) {
            compose.waitForIdle()
            Thread.sleep(400)
            compose.waitForIdle()
        }
        val directory = File(System.getProperty("kima.screenshots") ?: "build/outputs/screenshots").apply { mkdirs() }
        captureScreenRoboImage(File(directory, "$name.png").path)
    }

    @Test
    fun `the three places of the app, each with its own pile of pages`() {
        awaitText("Your 1990s Mix")
        tab(R.string.nav_home).assertIsSelected()
        picture("app-home")

        tab(R.string.nav_library).performClick()
        awaitText("Nocturnes for an Empty Room")
        tab(R.string.nav_library).assertIsSelected()
        compose.onNodeWithText("Nocturnes for an Empty Room").performClick()
        awaitText(string(R.string.action_play_all))
        picture("app-album")

        // Another place and back: the album is still open in the library.
        tab(R.string.nav_search).performClick()
        awaitText(string(R.string.search_intro))
        picture("app-search")
        tab(R.string.nav_library).performClick()
        awaitText(string(R.string.action_play_all))

        // The place that is open, tapped again: back to its first page.
        tab(R.string.nav_library).performClick()
        awaitText(string(R.string.library_playlists))
        awaitGone(string(R.string.action_play_all))

        // "Back" on the first page of a place leads home, and the bar follows.
        back()
        awaitText("Your 1990s Mix")
        tab(R.string.nav_home).assertIsSelected()
    }

    @Test
    fun `from home to a mix, a mood, the radio and the settings`() {
        awaitText("Your 1990s Mix")
        compose.onNodeWithText("Late Night").performClick()
        awaitText(string(R.string.action_play_all))
        assertTrue(server.requestsTo("/api/mixes/mix1").isNotEmpty())
        back()

        awaitText("Your 1990s Mix")
        compose.onNodeWithText(string(R.string.mood_chill)).performClick()
        await("the mood mix") { server.requestsTo("/api/mixes/mood/buckets/chill").isNotEmpty() }
        awaitText(string(R.string.action_play_all))
        back()

        awaitText("Your 1990s Mix")
        compose.onNodeWithText(string(R.string.radio_title)).performClick()
        awaitText("indie pop")
        back()

        awaitText("Your 1990s Mix")
        compose.onNodeWithContentDescription(string(R.string.nav_settings)).performClick()
        awaitText("contract-listener")
        compose.onNodeWithText(string(R.string.settings_follow_devices)).assertIsDisplayed()
        back()
        awaitText("Your 1990s Mix")
    }

    @Test
    fun `a liked track goes into a playlist, and its menu leads to what sounds like it`() {
        awaitText("Your 1990s Mix")
        compose.onNodeWithText(string(R.string.liked_title)).performClick()
        awaitText("Afterglow")

        compose.onAllNodesWithContentDescription(string(R.string.action_menu))[1].performClick()
        awaitText(string(R.string.action_add_to_playlist))
        compose.onNodeWithText(string(R.string.action_add_to_playlist)).performClick()
        awaitText("Morning")
        compose.onNodeWithText("Morning").performClick()
        awaitText(string(R.string.notice_added_to_playlist, "Morning"))
        assertEquals("""{"trackIds":["t1-2"]}""", server.requestsTo("/api/playlists/contract-playlist-1/items").single().body?.utf8())
        picture("app-added-to-playlist")

        compose.onAllNodesWithContentDescription(string(R.string.action_menu))[1].performClick()
        awaitText(string(R.string.action_similar_tracks))
        compose.onNodeWithText(string(R.string.action_similar_tracks)).performClick()
        awaitText(string(R.string.similar_title, "Afterglow"))
        assertTrue(server.requestsTo("/api/vibe/similar/t1-2").isNotEmpty())

        // And a heart from the menu is told to the server.
        await("the similar tracks") { compose.onAllNodesWithContentDescription(string(R.string.action_menu)).fetchSemanticsNodes().isNotEmpty() }
        compose.onAllNodesWithContentDescription(string(R.string.action_menu))[0].performClick()
        awaitText(string(R.string.action_play_next))
        compose.onAllNodesWithText(string(R.string.action_like))[0].performClick()
        await("the like") { server.requests.any { it.method == "PUT" && it.url.encodedPath.endsWith("/like") } }
    }

    @Test
    fun `a new playlist is named in the library and opens`() {
        awaitText("Your 1990s Mix")
        tab(R.string.nav_library).performClick()
        awaitText(string(R.string.library_playlists))
        compose.onNodeWithText(string(R.string.library_playlists)).performClick()
        awaitText(string(R.string.playlist_new))
        // A dialog with a text field in it does not come to rest by itself on a JVM (the test's own
        // waiting keeps asking for a layout that only a frame gives): while it is open, the test moves time.
        compose.mainClock.autoAdvance = false
        compose.onNodeWithText(string(R.string.playlist_new)).performClick()
        frames()
        awaitText(string(R.string.action_create))
        compose.onNode(hasSetTextAction()).performTextInput("Zondagochtend")
        frames()
        picture("app-new-playlist", settle = false)
        frames()
        compose.onNodeWithText(string(R.string.action_create)).performClick()
        frames()
        compose.mainClock.autoAdvance = true
        await("the new playlist") { server.requestsTo("/api/playlists/made-1").isNotEmpty() }
        awaitText("Zondagochtend")
        assertEquals("""{"name":"Zondagochtend"}""", server.requests.first { it.method == "POST" && it.url.encodedPath == "/api/playlists" }.body?.utf8())
    }

    @Test
    fun `search finds, and what is found opens`() {
        awaitText("Your 1990s Mix")
        tab(R.string.nav_search).performClick()
        awaitText(string(R.string.search_intro))
        compose.onNode(hasSetTextAction()).performTextInput("fields")
        awaitText("Harbour")
        assertEquals("fields", server.requestsTo("/api/search").last().url.queryParameter("q"))
        compose.onNodeWithText("Nocturnes for an Empty Room").performClick()
        awaitText(string(R.string.action_play_all))
        back()
        // The search is as it was left.
        awaitText("Harbour")
    }

    /** The app as a shortcut of its icon opens it. */
    private fun openedBy(shortcut: AppShortcut) {
        app.close()
        app = ActivityScenario.launch(Intent(context, MainActivity::class.java).setAction(shortcut.action))
    }

    @Test
    fun `the shortcut to search opens the search`() {
        openedBy(AppShortcut.Search)
        awaitText(string(R.string.search_intro))
        tab(R.string.nav_search).assertIsSelected()
    }

    @Test
    fun `the shortcut to the downloads opens them`() {
        openedBy(AppShortcut.Downloads)
        awaitText(string(R.string.offline_empty_title))
        // It is a page of the library, and "back" leaves it.
        back()
        awaitGone(string(R.string.offline_empty_title))
    }

    @Test
    fun `the shortcut to go on playing opens the app as it is, without a player to reach`() {
        openedBy(AppShortcut.Resume)
        awaitText("Your 1990s Mix")
        tab(R.string.nav_home).assertIsSelected()
    }

    @Test
    fun `a shortcut on a phone that is not linked leads to the page to link it, and is not kept for later`() {
        app.close()
        runBlocking { sessions.signOut() }
        app = ActivityScenario.launch(Intent(context, MainActivity::class.java).setAction(AppShortcut.Search.action))
        awaitText(string(R.string.connect_title))
        await("the shortcut being dropped") { shortcuts.shortcut.value == null }
    }

    @Test
    fun `the widget shows what is queued, and nothing once the phone is unlinked`() {
        queueStore.writeTracks(listOf(QueueTrack(id = "t1", title = "Harbour Lights", artistName = "The Lanterns")))
        queueStore.writePlace(index = 0, positionMillis = 0, shuffle = false, repeat = 0)
        val manager = AppWidgetManager.getInstance(context)
        val widget = shadowOf(manager).createWidget(PlayerWidget::class.java, R.layout.widget_player)
        fun title() = shadowOf(manager).getViewFor(widget).findViewById<TextView>(R.id.widget_title).text.toString()

        // Before anything is known of the player: a calm widget, not a blank one.
        assertEquals(string(R.string.widget_nothing_playing), title())

        surfaces.start()
        await("the widget following the queue") { title() == "Harbour Lights" }
        assertEquals("The Lanterns", shadowOf(manager).getViewFor(widget).findViewById<TextView>(R.id.widget_artist).text.toString())

        runBlocking { sessions.signOut() }
        await("the widget forgetting the queue") { title() == string(R.string.widget_nothing_playing) }
    }

    @Test
    fun `a tap on the notification about news opens the list, also when the app was closed`() {
        app.close()
        app = ActivityScenario.launch(Intent(context, MainActivity::class.java).setAction(io.github.oxygengs.kimahub.work.NotificationWorker.ACTION_OPEN))
        awaitText(string(R.string.notifications_title))
    }
}
