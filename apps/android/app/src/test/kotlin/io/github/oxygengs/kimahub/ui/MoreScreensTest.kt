package io.github.oxygengs.kimahub.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.lifecycle.SavedStateHandle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.ServerEvent
import io.github.oxygengs.kimahub.ui.common.Capabilities
import io.github.oxygengs.kimahub.ui.common.LocalTrackMenu
import io.github.oxygengs.kimahub.ui.discover.DiscoverScreen
import io.github.oxygengs.kimahub.ui.discover.DiscoverViewModel
import io.github.oxygengs.kimahub.ui.discover.ReleaseRadarScreen
import io.github.oxygengs.kimahub.ui.discover.ReleaseRadarViewModel
import io.github.oxygengs.kimahub.ui.home.HomeScreen
import io.github.oxygengs.kimahub.ui.home.HomeViewModel
import io.github.oxygengs.kimahub.ui.library.LibraryScreen
import io.github.oxygengs.kimahub.ui.library.LibraryViewModel
import io.github.oxygengs.kimahub.ui.notifications.NoticeTargets
import io.github.oxygengs.kimahub.ui.notifications.NotificationsScreen
import io.github.oxygengs.kimahub.ui.notifications.NotificationsViewModel
import io.github.oxygengs.kimahub.ui.search.SearchMode
import io.github.oxygengs.kimahub.ui.search.SearchScreen
import io.github.oxygengs.kimahub.ui.search.SearchViewModel
import io.github.oxygengs.kimahub.ui.search.SongPathScreen
import io.github.oxygengs.kimahub.ui.search.SongPathViewModel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The screens of contract level 4 that are not about listening to something spoken: notifications, the
 * search by sound, the Song Path, Discover Weekly and Release Radar, and where they are reached from.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class MoreScreensTest : ScreenHarness() {
    // Notifications

    private val targets = NoticeTargets(onAlbum = { chosen += "album $it" }, onArtist = { chosen += "artist $it" }, onPlaylist = { chosen += "playlist $it" })

    private fun notificationsModel(events: () -> Flow<ServerEvent>? = { null }) = NotificationsViewModel(notifications, notices, events)

    @Test
    @Config(qualifiers = PHONE)
    fun `the notifications, those not read marked, and one opened`() {
        val shown = notificationsModel()
        show { NotificationsScreen(onBack = {}, targets = targets, viewModel = shown) }
        awaitText("Download Complete")
        compose.onNodeWithText("Playlist Ready").assertIsDisplayed()
        compose.onNodeWithText("New episodes of Het Nachtcafé").assertIsDisplayed()
        // Two are not read yet: each can be marked as read, and all at once.
        assertEquals(2, compose.onAllNodesWithContentDescription(string(R.string.notifications_mark_read)).fetchSemanticsNodes().size)
        assertEquals(3, compose.onAllNodesWithContentDescription(string(R.string.notifications_dismiss)).fetchSemanticsNodes().size)
        compose.onNodeWithContentDescription(string(R.string.notifications_mark_all_read)).assertIsDisplayed()
        save("notifications")

        compose.onNodeWithText("Download Complete").performClick()
        assertEquals(listOf("album al0"), chosen)
        // Opening one reads it.
        awaitRequest("POST") { it == "/api/notifications/n1/read" }
        awaitIdly { compose.onAllNodesWithContentDescription(string(R.string.notifications_mark_read)).fetchSemanticsNodes().size == 1 }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a notification is read or dismissed, and all of them at once`() {
        val shown = notificationsModel()
        show { NotificationsScreen(onBack = {}, targets = targets, viewModel = shown) }
        awaitText("Playlist Ready")
        compose.onAllNodesWithContentDescription(string(R.string.notifications_mark_read))[1].performClick()
        awaitRequest("POST") { it == "/api/notifications/n2/read" }

        compose.onAllNodesWithContentDescription(string(R.string.notifications_dismiss))[2].performClick()
        awaitRequest("POST") { it == "/api/notifications/n3/clear" }
        awaitIdly { compose.onAllNodesWithText("New episodes of Het Nachtcafé").fetchSemanticsNodes().isEmpty() }

        compose.onNodeWithContentDescription(string(R.string.notifications_mark_all_read)).performClick()
        awaitRequest("POST") { it == "/api/notifications/read-all" }
        // Nothing is left to read: the button for it goes.
        awaitIdly { compose.onAllNodesWithContentDescription(string(R.string.notifications_mark_all_read)).fetchSemanticsNodes().isEmpty() }

        compose.onNodeWithContentDescription(string(R.string.notifications_clear_all)).performClick()
        awaitText(string(R.string.notifications_clear_all_question))
        saveWindow("notifications-clear-all")
        compose.onAllNodesWithText(string(R.string.notifications_clear_all)).let { it[it.fetchSemanticsNodes().size - 1] }.performClick()
        awaitRequest("POST") { it == "/api/notifications/clear-all" }
        awaitText(string(R.string.notifications_empty))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `no notifications`() {
        server.on("GET", "/api/notifications") { json(200, "[]") }
        val shown = notificationsModel()
        show { NotificationsScreen(onBack = {}, targets = targets, viewModel = shown) }
        awaitText(string(R.string.notifications_empty))
        assertTrue(compose.onAllNodesWithContentDescription(string(R.string.notifications_clear_all)).fetchSemanticsNodes().isEmpty())
        save("notifications-empty")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `notifications that cannot be read say so`() {
        server.on("GET", "/api/notifications") { json(500, "{}") }
        val shown = notificationsModel()
        show { NotificationsScreen(onBack = {}, targets = targets, viewModel = shown) }
        awaitText(string(R.string.library_load_failed))
        compose.onNodeWithText(string(R.string.action_try_again)).assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the list follows what the server says while the app is open`() {
        val events = MutableSharedFlow<ServerEvent>(extraBufferCapacity = 8)
        val model = notificationsModel { events }
        show { NotificationsScreen(onBack = {}, targets = targets, viewModel = model) }
        awaitText("Download Complete")
        val following = model.follow()
        try {
            awaitIdly { events.subscriptionCount.value > 0 }
            server.on("GET", "/api/notifications") {
                json(200, """[{"id":"n4","type":"system","title":"Lanterns is ready","message":null,"read":false,"createdAt":"2026-12-09T08:00:00.000Z","metadata":null}]""")
            }
            events.tryEmit(ServerEvent(ServerEvent.NOTIFICATION, JsonObject(mapOf("type" to JsonPrimitive(ServerEvent.NOTIFICATION), "id" to JsonPrimitive("n4")))))
            awaitText("Lanterns is ready")
            awaitIdly { compose.onAllNodesWithText("Download Complete").fetchSemanticsNodes().isEmpty() }
        } finally {
            following.cancel()
        }
    }

    // Where they are reached from

    @Test
    @Config(qualifiers = PHONE)
    fun `home has the bell and the ways to Discover Weekly and Release Radar`() {
        val shown = HomeViewModel(listening)
        show { HomeScreen(player, onArtist = {}, onMix = { _, _ -> }, onLiked = {}, onRadio = {}, onSettings = {}, onDiscover = { chosen += "discover" }, onRadar = { chosen += "radar" }, unread = 2, onNotifications = { chosen += "bell" }, viewModel = shown) }
        awaitText("Your 1990s Mix")
        compose.onNodeWithContentDescription(plural(R.plurals.notifications_unread, 2)).performClick()
        compose.onNodeWithText(string(R.string.discover_title)).performClick()
        compose.onNodeWithText(string(R.string.radar_title)).performClick()
        assertEquals(listOf("bell", "discover", "radar"), chosen)
        save("home-level-4")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the library has the way to podcasts and audiobooks, and the bell`() {
        val shown = LibraryViewModel(library)
        show { LibraryScreen(player, onAlbum = {}, onArtist = {}, onPlaylist = {}, onSettings = {}, onPodcasts = { chosen += "podcasts" }, onAudiobooks = { chosen += "audiobooks" }, unread = 0, onNotifications = { chosen += "bell" }, viewModel = shown) }
        awaitText("First Light")
        save("library-level-4")
        compose.onNodeWithText(string(R.string.podcasts_title)).performClick()
        compose.onNodeWithText(string(R.string.audiobooks_title)).performClick()
        // Nothing unread: the bell is just the way to the list.
        compose.onNodeWithContentDescription(string(R.string.notifications_title)).performClick()
        assertEquals(listOf("podcasts", "audiobooks", "bell"), chosen)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `on a server before contract level 4 nothing new is offered`() {
        account = account.copy(apiLevel = 3)
        val older = Capabilities.of(account)
        with(older) { assertTrue(listOf(podcasts, audiobooks, notifications, soundSearch, discover, releaseRadar, requestReleases, keepEpisodes).none { it }) }
        val shown = HomeViewModel(listening)
        show(capabilities = older) {
            HomeScreen(player, onArtist = {}, onMix = { _, _ -> }, onLiked = {}, onRadio = {}, onSettings = {}, unread = 2, viewModel = shown)
        }
        awaitText("Your 1990s Mix")
        for (absent in listOf(R.string.discover_title, R.string.radar_title)) {
            assertTrue(compose.onAllNodesWithText(string(absent)).fetchSemanticsNodes().isEmpty())
        }
        assertTrue(compose.onAllNodesWithContentDescription(plural(R.plurals.notifications_unread, 2)).fetchSemanticsNodes().isEmpty())
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the library on an older server has no podcasts, audiobooks or bell`() {
        account = account.copy(apiLevel = 3)
        val shown = LibraryViewModel(library)
        show(capabilities = Capabilities.of(account)) {
            LibraryScreen(player, onAlbum = {}, onArtist = {}, onPlaylist = {}, onSettings = {}, viewModel = shown)
        }
        awaitText("First Light")
        save("library-older-server")
        for (absent in listOf(R.string.podcasts_title, R.string.audiobooks_title)) {
            assertTrue(compose.onAllNodesWithText(string(absent)).fetchSemanticsNodes().isEmpty())
        }
        assertTrue(compose.onAllNodesWithContentDescription(string(R.string.notifications_title)).fetchSemanticsNodes().isEmpty())
    }

    // The search by sound

    private fun searchModel() = SearchViewModel(listening, vibe)

    @Test
    @Config(qualifiers = PHONE)
    fun `searching by how it sounds`() {
        val model = searchModel()
        show { SearchScreen(player, onAlbum = {}, onArtist = {}, viewModel = model) }
        compose.onNodeWithText(string(R.string.search_by_sound)).performClick()
        awaitText(string(R.string.vibe_intro))
        assertEquals(SearchMode.Sound, model.state.value.mode)
        model.onQueryChange("slow piano", wait = 0)
        awaitRequest("POST") { it == "/api/vibe/search" }
        awaitText("Daybreak")
        // Only tracks are found by their sound.
        assertTrue(compose.onAllNodesWithText(string(R.string.library_artists)).fetchSemanticsNodes().isEmpty())
        save("search-sound")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a sound search the server cannot do now is said calmly`() {
        server.on("POST", "/api/vibe/search") { json(504, """{"error":"Vibe search timed out"}""") }
        val model = searchModel()
        show { SearchScreen(player, onAlbum = {}, onArtist = {}, viewModel = model) }
        model.setMode(SearchMode.Sound)
        model.onQueryChange("slow piano", wait = 0)
        awaitText(string(R.string.vibe_unavailable))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a server without the analysis has no search by sound`() {
        val shown = searchModel()
        show(capabilities = everything.copy(soundSearch = false)) { SearchScreen(player, onAlbum = {}, onArtist = {}, viewModel = shown) }
        awaitText(string(R.string.search_intro))
        assertTrue(compose.onAllNodesWithText(string(R.string.search_by_sound)).fetchSemanticsNodes().isEmpty())
    }

    // The Song Path

    private val start = Track(id = "t3-0", title = "Daybreak", artistName = "Aurora Fields")

    @Test
    @Config(qualifiers = PHONE)
    fun `the track menu leads to a Song Path where the server can make one`() {
        show { OpenMenu(start) }
        awaitText(string(R.string.song_path_from_here))
        compose.onNodeWithText(string(R.string.song_path_from_here)).performClick()
        awaitChosen("path t3-0")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the track menu has no Song Path without the analysis`() {
        show(capabilities = everything.copy(soundSearch = false)) { OpenMenu(start) }
        awaitText(string(R.string.action_play_next))
        assertTrue(compose.onAllNodesWithText(string(R.string.song_path_from_here)).fetchSemanticsNodes().isEmpty())
    }

    @Composable
    private fun OpenMenu(track: Track) {
        val menu = LocalTrackMenu.current
        LaunchedEffect(track) { menu.open(track) }
    }

    private fun pathModel() = SongPathViewModel(vibe, SavedStateHandle(mapOf("trackId" to start.id, "title" to start.title)))

    @Test
    @Config(qualifiers = PHONE)
    fun `a Song Path, its end found by name, and the way there plays in order`() {
        val search = searchModel()
        val shown = pathModel()
        show { SongPathScreen(player, onBack = {}, viewModel = shown, search = search) }
        awaitText(string(R.string.song_path_intro))
        save("song-path-pick")
        search.onQueryChange("fields", wait = 0)
        // Only tracks are offered as the end.
        awaitIdly { compose.onAllNodesWithText("Fields").fetchSemanticsNodes().isNotEmpty() }
        assertTrue(compose.onAllNodesWithText(string(R.string.library_artists)).fetchSemanticsNodes().isEmpty())
        compose.onAllNodesWithText("Fields")[0].performClick()
        awaitRequest("POST") { it == "/api/vibe/path" }
        awaitText(string(R.string.action_play_all))
        compose.onNodeWithText(string(R.string.song_path_from_to, "Daybreak", "Fields")).assertIsDisplayed()
        assertTrue(server.requestsTo("/api/vibe/path").single().body!!.utf8().contains("t3-0"))
        save("song-path")
        compose.onNodeWithText(string(R.string.song_path_other_end)).performClick()
        // Back to choosing, with what was searched for still there.
        awaitText(string(R.string.song_path_pick_end, "Daybreak"))
        awaitText("Fields")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `two tracks without a path between them`() {
        server.on("POST", "/api/vibe/path") { json(400, """{"error":"No path found"}""") }
        val search = searchModel()
        val model = pathModel()
        show { SongPathScreen(player, onBack = {}, viewModel = model, search = search) }
        model.choose(Track(id = "t1-1", title = "Fields"))
        awaitText(string(R.string.song_path_none))
        // Asking again would give the same answer: only another end is offered.
        assertTrue(compose.onAllNodesWithText(string(R.string.action_try_again)).fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText(string(R.string.song_path_other_end)).assertIsDisplayed()
    }

    // Discover Weekly

    @Test
    @Config(qualifiers = PHONE)
    fun `this week's Discover Weekly, to play`() {
        val shown = DiscoverViewModel(discovery)
        show { DiscoverScreen(player, onBack = {}, viewModel = shown) }
        awaitText(string(R.string.action_play_all))
        compose.onNodeWithText(string(R.string.action_shuffle_play)).assertIsDisplayed()
        // The one that is still on its way is said, not listed.
        scrollTo(plural(R.plurals.discover_waiting, 1)).assertIsDisplayed()
        assertTrue(compose.onAllNodesWithText("Salt and Wire").fetchSemanticsNodes().isEmpty())
        save("discover")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `no Discover Weekly yet`() {
        server.on("GET", "/api/discover/current") {
            json(200, """{"weekStart":null,"weekEnd":null,"tracks":[],"unavailable":[],"totalCount":0,"unavailableCount":0}""")
        }
        val shown = DiscoverViewModel(discovery)
        show { DiscoverScreen(player, onBack = {}, viewModel = shown) }
        awaitText(string(R.string.discover_empty))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a Discover Weekly that cannot be read says so`() {
        server.on("GET", "/api/discover/current") { json(500, "{}") }
        val shown = DiscoverViewModel(discovery)
        show { DiscoverScreen(player, onBack = {}, viewModel = shown) }
        awaitText(string(R.string.library_load_failed))
    }

    // Release Radar

    @Test
    @Config(qualifiers = PHONE)
    fun `the releases that are coming and those that came, one asked for`() {
        val shown = ReleaseRadarViewModel(discovery, notices)
        show { ReleaseRadarScreen(onBack = {}, viewModel = shown) }
        awaitText("Second Light")
        compose.onNodeWithText(string(R.string.radar_upcoming)).assertIsDisplayed()
        scrollTo(string(R.string.radar_recent)).assertIsDisplayed()
        // Coming albums cannot be asked for yet, nor what is in the library already.
        assertEquals(2, compose.onAllNodesWithText(string(R.string.radar_request)).fetchSemanticsNodes().size)
        save("radar")
        scrollTo("Tidewater")
        compose.onAllNodesWithText(string(R.string.radar_request))[0].performClick()
        awaitRequest("POST") { it.startsWith("/api/releases/download/") }
        awaitTold(R.string.radar_requested_notice)
        awaitText(string(R.string.radar_requested))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an account that may not ask for albums is not offered it`() {
        account = account.copy(canRequestAlbums = false)
        val shown = ReleaseRadarViewModel(discovery, notices)
        show(capabilities = Capabilities.of(account)) { ReleaseRadarScreen(onBack = {}, viewModel = shown) }
        awaitText("Second Light")
        scrollTo("Tidewater")
        assertTrue(compose.onAllNodesWithText(string(R.string.radar_request)).fetchSemanticsNodes().isEmpty())
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a server that refuses the album is answered calmly`() {
        server.on("POST", "/api/releases/download/44444444-4444-4444-8444-444444444443") { json(403, """{"error":"Not allowed"}""") }
        val shown = ReleaseRadarViewModel(discovery, notices)
        show { ReleaseRadarScreen(onBack = {}, viewModel = shown) }
        awaitText("Second Light")
        scrollTo("Tidewater")
        compose.onAllNodesWithText(string(R.string.radar_request))[0].performClick()
        awaitTold(R.string.radar_refused)
        // It can be asked again.
        awaitIdly { compose.onAllNodesWithText(string(R.string.radar_request)).fetchSemanticsNodes().size == 2 }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an empty radar says how to fill it`() {
        server.on("GET", "/api/releases/radar") { json(200, """{"upcoming":[],"recent":[],"monitoredArtistCount":0,"similarArtistCount":0}""") }
        val shown = ReleaseRadarViewModel(discovery, notices)
        show { ReleaseRadarScreen(onBack = {}, viewModel = shown) }
        awaitText(string(R.string.radar_empty))
    }
}
