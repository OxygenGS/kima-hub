package io.github.oxygengs.kimahub.ui

import android.os.Looper
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Chapter
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.EpisodeOrder
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.model.SpokenPlace
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.SavedGroupView
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.player.MediaKind
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.ui.audiobooks.AudiobookScreen
import io.github.oxygengs.kimahub.ui.audiobooks.AudiobookViewModel
import io.github.oxygengs.kimahub.ui.audiobooks.AudiobooksScreen
import io.github.oxygengs.kimahub.ui.audiobooks.AudiobooksViewModel
import io.github.oxygengs.kimahub.ui.offline.DownloadsContent
import io.github.oxygengs.kimahub.ui.offline.DownloadsState
import io.github.oxygengs.kimahub.ui.player.MiniPlayer
import io.github.oxygengs.kimahub.ui.player.PlayerScreen
import io.github.oxygengs.kimahub.ui.podcasts.EpisodePlaces
import io.github.oxygengs.kimahub.ui.podcasts.PodcastFindScreen
import io.github.oxygengs.kimahub.ui.podcasts.PodcastFindViewModel
import io.github.oxygengs.kimahub.ui.podcasts.PodcastPreviewScreen
import io.github.oxygengs.kimahub.ui.podcasts.PodcastPreviewViewModel
import io.github.oxygengs.kimahub.ui.podcasts.PodcastScreen
import io.github.oxygengs.kimahub.ui.podcasts.PodcastViewModel
import io.github.oxygengs.kimahub.ui.podcasts.PodcastsScreen
import io.github.oxygengs.kimahub.ui.podcasts.PodcastsViewModel
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Podcasts, audiobooks, the player while either plays, and downloaded episodes. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SpokenScreensTest : ScreenHarness() {
    private val models = mutableListOf<ViewModel>()

    private fun podcastModel(id: String = "pod0") = PodcastViewModel(podcasts, places, stack.offline, notices, SavedStateHandle(mapOf("id" to id))).also { models += it }

    private fun bookModel(id: String = "bk0") = AudiobookViewModel(audiobooks, places, notices, SavedStateHandle(mapOf("id" to id))).also { models += it }

    /**
     * These pages bring in the places that wait on the device, which they read from the database, each
     * time something changes. That is over before the test's database closes (this runs before the
     * harness clears up): a page that read on would fail the test with a closed database.
     */
    @After
    fun finishModels() = models.forEach { it.finish() }

    // Podcasts

    @Test
    @Config(qualifiers = PHONE)
    fun `the podcasts the account follows`() {
        val shown = PodcastsViewModel(podcasts, stack.offline, places)
        show { PodcastsScreen(player, onBack = {}, onPodcast = { chosen += "podcast $it" }, onFind = { chosen += "find" }, viewModel = shown) }
        awaitText("Het Nachtcafé")
        compose.onNodeWithText("The Long Way Round").assertIsDisplayed()
        compose.onNodeWithText(plural(R.plurals.episode_count, DemoServer.EPISODES), substring = true).assertIsDisplayed()
        save("podcasts")
        compose.onNodeWithText("Het Nachtcafé").performClick()
        compose.onNodeWithContentDescription(string(R.string.podcasts_find)).performClick()
        assertEquals(listOf("podcast pod0", "find"), chosen)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `no podcasts yet leads to finding some`() {
        server.on("GET", "/api/podcasts") { json(200, "[]") }
        val shown = PodcastsViewModel(podcasts, stack.offline, places)
        show { PodcastsScreen(player, onBack = {}, onPodcast = {}, onFind = { chosen += "find" }, viewModel = shown) }
        awaitText(string(R.string.podcasts_empty))
        save("podcasts-empty")
        compose.onNodeWithText(string(R.string.podcasts_find)).performClick()
        assertEquals(listOf("find"), chosen)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `podcasts that cannot be read say so, with a way to try again`() {
        server.on("GET", "/api/podcasts") { json(500, """{"error":"broken"}""") }
        val shown = PodcastsViewModel(podcasts, stack.offline, places)
        show { PodcastsScreen(player, onBack = {}, onPodcast = {}, onFind = {}, viewModel = shown) }
        awaitText(string(R.string.library_load_failed))
        compose.onNodeWithText(string(R.string.action_try_again)).assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `podcasts show a spinner while the server is asked`() {
        val answer = CountDownLatch(1)
        server.on("GET", "/api/podcasts") {
            answer.await(10, TimeUnit.SECONDS)
            json(200, "[]")
        }
        try {
            val shown = PodcastsViewModel(podcasts, stack.offline, places)
            show { PodcastsScreen(player, onBack = {}, onPodcast = {}, onFind = {}, viewModel = shown) }
            compose.waitForIdle()
            assertTrue(compose.onAllNodesWithText(string(R.string.podcasts_empty)).fetchSemanticsNodes().isEmpty())
            // The spinner's words are for screen readers.
            compose.onNodeWithText(string(R.string.state_loading)).assertExists()
        } finally {
            answer.countDown()
        }
        awaitText(string(R.string.podcasts_empty))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `without a connection the downloaded episodes are shown and play`() {
        val episode = Episode(id = "pod0-e1", podcastId = "pod0", title = "What the Night Shift Knows", podcastTitle = "Het Nachtcafé", durationSeconds = 1860)
        runBlocking {
            stack.offline.saveEpisode(episode)
            stack.downloader.runQueue()
        }
        assertEquals(SavedState.DONE, stack.offline.trackStates.value[SpokenIds.episode("pod0-e1")])
        stack.goOffline()
        server.on("GET", "/api/podcasts") { json(500, "{}") }
        val shown = PodcastsViewModel(podcasts, stack.offline, places)
        show(offline = true) { PodcastsScreen(player, onBack = {}, onPodcast = {}, onFind = {}, viewModel = shown) }
        awaitText(string(R.string.podcasts_downloaded))
        compose.onNodeWithText("What the Night Shift Knows").assertIsDisplayed()
        // Finding a show needs the server.
        assertTrue(compose.onAllNodesWithContentDescription(string(R.string.podcasts_find)).fetchSemanticsNodes().isEmpty())
        save("podcasts-offline")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `finding a podcast by the address of its feed, and the popular ones`() {
        val model = PodcastFindViewModel(podcasts, notices)
        show { PodcastFindScreen(onBack = {}, onPreview = { chosen += "preview ${it.id}" }, onSubscribed = { chosen += "followed $it" }, viewModel = model) }
        awaitText("Night Shift")
        save("podcast-find")
        compose.onNodeWithText(string(R.string.podcasts_feed_url)).performTextInput("https://feeds.example.org/new.xml")
        compose.onNodeWithText(string(R.string.podcasts_subscribe)).performClick()
        awaitChosen("followed pod1")
        assertTrue(server.requestsTo("/api/podcasts/subscribe").single().body!!.utf8().contains("feeds.example.org/new.xml"))
        compose.onNodeWithText("Slow Radio").performClick()
        assertTrue("preview 100000002" in chosen)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a feed the server cannot read is said calmly next to the field`() {
        server.on("POST", "/api/podcasts/subscribe") { json(422, """{"error":"Could not read the feed"}""") }
        val shown = PodcastFindViewModel(podcasts, notices)
        show { PodcastFindScreen(onBack = {}, onPreview = {}, onSubscribed = { chosen += "followed" }, viewModel = shown) }
        compose.onNodeWithText(string(R.string.podcasts_feed_url)).performTextInput("https://example.org/not-a-feed")
        compose.onNodeWithText(string(R.string.podcasts_subscribe)).performClick()
        awaitText(string(R.string.podcasts_feed_unreadable))
        assertTrue(chosen.isEmpty())
        save("podcast-find-unreadable")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a show before it is followed, followed with one tap`() {
        val model = PodcastPreviewViewModel(podcasts, notices, SavedStateHandle(mapOf("id" to "100000002", "title" to "Slow Radio")))
        show { PodcastPreviewScreen(title = "Slow Radio", onBack = {}, onOpen = { chosen += "open $it" }, viewModel = model) }
        awaitText(episodeTitle(0))
        save("podcast-preview")
        compose.onNodeWithText(string(R.string.podcasts_subscribe)).performClick()
        awaitChosen("open pod1")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a show that is followed already opens instead`() {
        val model = PodcastPreviewViewModel(podcasts, notices, SavedStateHandle(mapOf("id" to "100000000", "title" to "Night Shift")))
        show { PodcastPreviewScreen(title = "Night Shift", onBack = {}, onOpen = { chosen += "open $it" }, viewModel = model) }
        awaitText(string(R.string.podcasts_open))
        assertTrue(compose.onAllNodesWithText(string(R.string.podcasts_subscribe)).fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText(string(R.string.podcasts_open)).performClick()
        assertEquals(listOf("open pod0"), chosen)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `one podcast, with how far each episode was listened to`() {
        val shown = podcastModel()
        show { PodcastScreen(player, onBack = {}, viewModel = shown) }
        awaitText(episodeTitle(1))
        // The episode that was started: the big button goes on with it, and the row says how much is left.
        compose.onNodeWithText(string(R.string.spoken_resume)).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.spoken_left, "15:00")).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.spoken_finished)).assertIsDisplayed()
        save("podcast")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a long show reads more episodes when asked, and turns around`() {
        val shown = podcastModel()
        show { PodcastScreen(player, onBack = {}, viewModel = shown) }
        awaitText(episodeTitle(1))
        scrollTo(string(R.string.action_show_more)).performClick()
        awaitRequest("GET") { it == "/api/podcasts/pod0/episodes" }
        assertEquals("50", server.requestsTo("/api/podcasts/pod0/episodes").last().url.queryParameter("offset"))
        // The last of the sixty, far down the list.
        awaitIdly { runCatching { scrollTo("${episodeTitle(59)} (8)") }.isSuccess }
        // Everything is read: there is no more to ask for.
        awaitIdly(5_000) { compose.onAllNodesWithText(string(R.string.action_show_more)).fetchSemanticsNodes().isEmpty() }

        scrollTo(string(R.string.podcast_oldest)).performClick()
        awaitRequest("GET") { it == "/api/podcasts/pod0" && server.requestsTo(it).any { request -> request.url.queryParameter("order") == "oldest" } }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an episode can be marked as not listened, checked for news, and the show left`() {
        var left = false
        val shown = podcastModel()
        show { PodcastScreen(player, onBack = { left = true }, viewModel = shown) }
        awaitText(episodeTitle(2))
        // The first episode was started: it can be marked as not listened.
        openEpisodeMenu(0)
        awaitText(string(R.string.episode_not_listened))
        saveWindow("podcast-episode-menu")
        compose.onNodeWithText(string(R.string.episode_not_listened)).performClick()
        awaitRequest("DELETE") { it == "/api/podcasts/pod0/episodes/pod0-e0/progress" }

        pageMenu()
        compose.onNodeWithText(string(R.string.podcast_check_new)).performClick()
        awaitRequest("GET") { it == "/api/podcasts/pod0/refresh" }
        awaitTold(R.string.podcast_found_new)

        pageMenu()
        compose.onNodeWithText(string(R.string.podcast_remove)).performClick()
        awaitText(string(R.string.podcast_remove_question))
        saveWindow("podcast-remove")
        compose.onNodeWithText(string(R.string.podcast_remove_body, "Het Nachtcafé")).assertIsDisplayed()
        compose.onAllNodesWithText(string(R.string.podcast_remove)).let { it[it.fetchSemanticsNodes().size - 1] }.performClick()
        awaitRequest("DELETE") { it == "/api/podcasts/pod0/unsubscribe" }
        awaitIdly { left }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an episode is downloaded from its menu where the account may keep it`() {
        val shown = podcastModel()
        show { PodcastScreen(player, onBack = {}, viewModel = shown) }
        awaitText(episodeTitle(1))
        openEpisodeMenu(1)
        compose.onNodeWithText(string(R.string.offline_download)).performClick()
        awaitIdly { stack.offline.trackStates.value.containsKey(SpokenIds.episode("pod0-e1")) }
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an account that may not keep episodes is not offered a download`() {
        account = account.copy(canKeepOffline = false)
        val shown = podcastModel()
        show { PodcastScreen(player, onBack = {}, viewModel = shown) }
        awaitText(episodeTitle(1))
        openEpisodeMenu(1)
        awaitText(string(R.string.action_play))
        assertTrue(compose.onAllNodesWithText(string(R.string.offline_download)).fetchSemanticsNodes().isEmpty())
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a show that cannot be read says so`() {
        server.on("GET", "/api/podcasts/pod0") { json(500, "{}") }
        val shown = podcastModel()
        show { PodcastScreen(player, onBack = {}, viewModel = shown) }
        awaitText(string(R.string.library_load_failed))
    }

    @Test
    fun `the page follows the place of the episode that plays on this device`() {
        val model = podcastModel()
        val collecting = CoroutineScope(Dispatchers.Default).launch { model.page.collect {} }
        try {
            waitFor { model.page.value.value?.episodes?.isNotEmpty() == true }
            places.note(SpokenPlace(SpokenKind.Episode, "pod0-e1", podcastId = "pod0", seconds = 300.0, durationSeconds = 1860.0, atMillis = System.currentTimeMillis()))
            waitFor { model.page.value.value?.episodes?.first { it.id == "pod0-e1" }?.progress?.seconds == 300.0 }
            model.setOrder(EpisodeOrder.Oldest)
            waitFor { model.page.value.value?.order == EpisodeOrder.Oldest && model.page.value.value?.episodes?.firstOrNull()?.id == "pod0-e${DemoServer.EPISODES - 1}" }
        } finally {
            collecting.cancel()
            model.finish()
        }
    }

    @Test
    fun `an episode played from the downloads starts where the account stopped`() {
        val kept = Episode(id = "pod0-e0", podcastId = "pod0", title = episodeTitle(0))
        val episode = runBlocking { EpisodePlaces(podcasts, places).withProgress(kept) }
        assertEquals(1260.0, episode.progress!!.seconds, 0.1)
    }

    // Audiobooks

    @Test
    @Config(qualifiers = PHONE)
    fun `the books, those being listened to first and a series together`() {
        val shown = AudiobooksViewModel(audiobooks, places)
        show { AudiobooksScreen(onBack = {}, onBook = { chosen += "book $it" }, viewModel = shown) }
        awaitText(string(R.string.audiobooks_continue))
        compose.onNodeWithText("Northern Tales").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(string(R.string.audiobook_number, "2"), substring = true).performScrollTo().assertIsDisplayed()
        save("audiobooks")
        compose.onNodeWithText("The Thaw").performScrollTo().performClick()
        assertEquals(listOf("book bk2"), chosen)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a server without audiobooks says so calmly`() {
        account = account.copy(capabilities = account.capabilities - "audiobooks")
        val shown = AudiobooksViewModel(audiobooks, places)
        show { AudiobooksScreen(onBack = {}, onBook = {}, viewModel = shown) }
        awaitText(string(R.string.audiobooks_off))
        assertTrue(server.requestsTo("/api/audiobooks").isEmpty())
        save("audiobooks-off")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `no books yet`() {
        server.on("GET", "/api/audiobooks") { json(200, "[]") }
        val shown = AudiobooksViewModel(audiobooks, places)
        show { AudiobooksScreen(onBack = {}, onBook = {}, viewModel = shown) }
        awaitText(string(R.string.audiobooks_empty))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `books that cannot be read say so`() {
        server.on("GET", "/api/audiobooks") { json(502, "{}") }
        val shown = AudiobooksViewModel(audiobooks, places)
        show { AudiobooksScreen(onBack = {}, onBook = {}, viewModel = shown) }
        awaitText(string(R.string.library_load_failed))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `one book, its chapters, and starting over`() {
        val shown = bookModel()
        show { AudiobookScreen(player, onBack = {}, viewModel = shown) }
        awaitText(string(R.string.spoken_resume))
        compose.onNodeWithText(string(R.string.audiobook_narrated_by, "Tomas Berg")).assertIsDisplayed()
        compose.onNodeWithText(string(R.string.spoken_left, "4:48:20")).assertIsDisplayed()
        compose.onNodeWithText("The Frozen Road").performScrollTo().assertIsDisplayed()
        save("audiobook")
        compose.onNodeWithText(string(R.string.audiobook_reset)).performClick()
        awaitText(string(R.string.audiobook_reset_question))
        compose.onAllNodesWithText(string(R.string.audiobook_reset)).let { it[it.fetchSemanticsNodes().size - 1] }.performClick()
        awaitRequest("DELETE") { it == "/api/audiobooks/bk0/progress" }
    }

    @Test
    @Config(qualifiers = UNFOLDED)
    fun `one book on an unfolded phone`() {
        val shown = bookModel("bk4")
        show { AudiobookScreen(player, onBack = {}, viewModel = shown) }
        awaitText(string(R.string.audiobook_listen_again))
        save("audiobook-unfolded")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a book that cannot be read says so`() {
        server.on("GET", "/api/audiobooks/bk0") { json(404, """{"error":"Not found"}""") }
        val shown = bookModel()
        show { AudiobookScreen(player, onBack = {}, viewModel = shown) }
        awaitText(string(R.string.library_load_failed))
    }

    // The player, while an episode or a book plays

    private val episodePlaying = PlayerState(
        connected = true,
        queue = listOf(QueueTrack(id = "episode:pod0-e0", title = episodeTitle(0), artistName = "Het Nachtcafé", coverArt = "/podcasts/pod0/cover", durationSeconds = 2160, kind = MediaKind.Episode, podcastId = "pod0", episodeId = "pod0-e0", wholeDurationSeconds = 2160.0)),
        index = 0, isPlaying = false, durationMillis = 2_160_000, kind = MediaKind.Episode, wholeDurationMillis = 2_160_000,
    )

    private val chapters = listOf("De eerste sneeuw", "The Frozen Road", "Lanterns", "A Letter").mapIndexed { index, title -> Chapter(index + 1, title, index * 3600.0) }

    private val bookPlaying = PlayerState(
        connected = true,
        queue = listOf(QueueTrack(id = "book:bk0:1", title = "De lange winter", artistName = "Ingrid Solheim", albumTitle = "Northern Tales", coverArt = "/audiobooks/bk0/cover", durationSeconds = 14400, kind = MediaKind.BookFile, bookId = "bk0", fileIndex = 1, wholeDurationSeconds = 28800.0, chapters = chapters)),
        index = 0, isPlaying = false, durationMillis = 14_400_000, kind = MediaKind.BookFile, wholeDurationMillis = 28_800_000, chapters = chapters,
    )

    @Test
    @Config(qualifiers = PHONE)
    fun `an episode in the player skips a little back and forward, and has no queue`() {
        show { PlayerScreen(episodePlaying, player, onClose = {}, onAlbum = {}, onSpoken = { chosen += "show ${it.podcastId}" }) }
        awaitLabel(string(R.string.player_skip_back))
        compose.onNodeWithContentDescription(string(R.string.player_skip_forward)).assertIsDisplayed()
        compose.onNodeWithContentDescription(string(R.string.player_speed)).assertIsDisplayed()
        for (absent in listOf(R.string.action_shuffle, R.string.player_queue, R.string.player_lyrics, R.string.action_like, R.string.action_next)) {
            assertTrue("${string(absent)} is not for an episode", compose.onAllNodesWithContentDescription(string(absent)).fetchSemanticsNodes().isEmpty())
        }
        save("player-episode")
        compose.onNodeWithText("Het Nachtcafé").performClick()
        assertEquals(listOf("show pod0"), chosen)

        compose.onNodeWithContentDescription(string(R.string.player_speed)).performClick()
        awaitText("1.5×")
        saveWindow("player-episode-speed")
        compose.onNodeWithText(string(R.string.action_close)).performClick()

        compose.onNodeWithContentDescription(string(R.string.sleep_title)).performClick()
        awaitText(string(R.string.sleep_end_of_episode))
        assertTrue(compose.onAllNodesWithText(string(R.string.sleep_end_of_track)).fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText(string(R.string.sleep_end_of_chapter)).fetchSemanticsNodes().isEmpty())
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a book in the player shows its chapter and the way to the others`() {
        show { PlayerScreen(bookPlaying, player, onClose = {}, onAlbum = {}) }
        awaitLabel(string(R.string.player_next_chapter))
        compose.onNodeWithContentDescription(string(R.string.player_previous_chapter)).assertIsDisplayed()
        save("player-book")
        compose.onNodeWithContentDescription(string(R.string.spoken_chapters)).performClick()
        awaitText("Lanterns")
        save("player-book-chapters")
        compose.onNodeWithContentDescription(string(R.string.spoken_chapters)).performClick()
        compose.onNodeWithContentDescription(string(R.string.sleep_title)).performClick()
        awaitText(string(R.string.sleep_end_of_chapter))
    }

    @Test
    @Config(qualifiers = UNFOLDED)
    fun `a book in the player on an unfolded phone has its chapters beside it`() {
        show { PlayerScreen(bookPlaying, player, onClose = {}, onAlbum = {}) }
        awaitText("A Letter")
        save("player-book-unfolded")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a book without chapters offers no end of chapter`() {
        val plain = bookPlaying.copy(chapters = emptyList(), queue = bookPlaying.queue.map { it.copy(chapters = emptyList()) })
        show { PlayerScreen(plain, player, onClose = {}, onAlbum = {}) }
        awaitLabel(string(R.string.sleep_title))
        assertTrue(compose.onAllNodesWithContentDescription(string(R.string.spoken_chapters)).fetchSemanticsNodes().isEmpty())
        compose.onNodeWithContentDescription(string(R.string.sleep_title)).performClick()
        awaitText(plural(R.plurals.sleep_minutes, 15))
        assertTrue(compose.onAllNodesWithText(string(R.string.sleep_end_of_chapter)).fetchSemanticsNodes().isEmpty())
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the bar at the bottom skips instead of going to the next track`() {
        show { MiniPlayer(episodePlaying, player, onOpen = {}) }
        awaitLabel(string(R.string.player_skip_back))
        compose.onNodeWithContentDescription(string(R.string.player_skip_forward)).assertIsDisplayed()
        assertTrue(compose.onAllNodesWithContentDescription(string(R.string.action_next)).fetchSemanticsNodes().isEmpty())
        save("mini-player-episode")
    }

    // Downloads

    @Test
    @Config(qualifiers = PHONE)
    fun `a downloaded episode in the downloads, with its show`() {
        val episode = SavedGroupView(
            key = GroupKind.EPISODE.key("pod0-e1"), kind = GroupKind.EPISODE, refId = "pod0-e1", title = episodeTitle(1), subtitle = "Het Nachtcafé",
            coverArt = "/podcasts/pod0/cover", tracks = 1, done = 1, failed = 0, gone = 0, bytes = 31_000_000,
        )
        show { DownloadsContent(DownloadsState(groups = listOf(episode), usedBytes = 31_000_000), onBack = {}, onOpen = { chosen += "open ${it.refId}" }, onRemove = { chosen += "remove ${it.refId}" }, onTryAgain = {}) }
        awaitText(episodeTitle(1))
        compose.onNodeWithText("Het Nachtcafé").assertIsDisplayed()
        compose.onNodeWithText(string(R.string.offline_downloaded), substring = true).assertIsDisplayed()
        save("downloads-episode")
        compose.onNodeWithText(episodeTitle(1)).performClick()
        compose.onNodeWithContentDescription(string(R.string.offline_remove_download)).performClick()
        awaitText(string(R.string.offline_remove_episode_detail))
        compose.onAllNodesWithText(string(R.string.offline_remove_download)).let { it[it.fetchSemanticsNodes().size - 1] }.performClick()
        assertEquals(listOf("open pod0-e1", "remove pod0-e1"), chosen)
    }

    private fun episodeTitle(index: Int) = listOf("De laatste trein", "What the Night Shift Knows", "Lighthouses", "Een bakker om vier uur", "Field Recordings", "Snow on the Line", "Late Callers", "The Harbour at Dawn")[index % 8]

    /** Opens the menu of the episode at [index] of the first page. */
    private fun openEpisodeMenu(index: Int) {
        // The first "menu" button is the page's own, in the bar at the top.
        compose.onAllNodesWithContentDescription(string(R.string.action_menu))[index + 1].performScrollTo().performClick()
    }

    /** Opens the page's own menu, in the bar at the top. */
    private fun pageMenu() = compose.onAllNodesWithContentDescription(string(R.string.action_menu))[0].performClick()

    /** Waits outside a screen, letting the main thread, where the models work, run between looks. */
    private fun waitFor(what: () -> Boolean) {
        val until = System.currentTimeMillis() + 15_000
        while (true) {
            shadowOf(Looper.getMainLooper()).idle()
            if (what()) return
            check(System.currentTimeMillis() < until) { "Waited in vain" }
            Thread.sleep(20)
        }
    }
}
