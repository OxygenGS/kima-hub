package io.github.oxygengs.kimahub.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.player.MediaKind
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.ui.common.Capabilities
import io.github.oxygengs.kimahub.ui.player.PlayerScreen
import io.github.oxygengs.kimahub.ui.player.over
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Playing on a speaker, as the player shows it: the button that is only there on a server that can
 * cast, the sheet with the speakers in each of its states, and the player as the speaker's remote.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CastScreensTest : ScreenHarness() {
    private val playing = PlayerState(
        connected = true,
        queue = listOf("Daybreak", "Fields (Morning Version)", "Paper Boats", "Salt", "Wide Open").mapIndexed { index, title ->
            QueueTrack(id = "q$index", title = title, artistName = "Aurora Fields", albumTitle = "Nocturnes for an Empty Room", albumId = "al3", coverArt = "native:albums/al3.png", durationSeconds = 185 + index * 21)
        },
        index = 2, isPlaying = true, durationMillis = 227_000, hasPrevious = true, hasNext = true,
    )

    /** What the stand-in server says is being cast. */
    @Volatile
    private var casting = Fixtures.body("cast.status.idle")

    @Before
    fun aServerThatCasts() {
        account = account.copy(apiLevel = 5, capabilities = account.capabilities + "cast")
        server.on("GET", "/api/cast/status") { json(200, casting) }
        server.fixture("GET", "/api/cast/devices", "cast.devices")
        server.on("POST", "/api/cast/control") {
            casting = casting.replace("\"PLAYING\"", "\"PAUSED\"")
            json(200, casting)
        }
        server.on("POST", "/api/cast/stop") {
            casting = Fixtures.body("cast.status.idle")
            json(200, casting)
        }
    }

    private fun onKitchen(track: String = "q3", title: String = "Salt") =
        """{"active":true,"device":{"id":"contract-speaker-1","name":"Kitchen"},"state":"PLAYING","index":3,"queueLength":5,""" +
            """"track":{"id":"$track","title":"$title","artist":"Aurora Fields","album":"Nocturnes for an Empty Room","duration":248,"coverUrl":"native:albums/al3.png"},""" +
            """"position":61,"volume":0.4,"muted":false,"error":null}"""

    /** The player as the app shows it: what the speaker does laid over what this device has queued. */
    @Composable
    private fun Player(state: PlayerState = playing) {
        val onSpeaker by player.casting.collectAsState()
        PlayerScreen(onSpeaker?.over(state) ?: state, player, onClose = {}, onAlbum = {})
    }

    private fun absent(label: Int) = assertEquals(0, compose.onAllNodesWithContentDescription(string(label)).fetchSemanticsNodes().size)

    private fun openSpeakers() {
        compose.onNodeWithContentDescription(string(R.string.cast_button)).performClick()
        awaitText(string(R.string.cast_title))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a server that cannot cast has no button for it`() {
        show(Capabilities.of(account.copy(apiLevel = 4))) { Player() }
        compose.onNodeWithText("Paper Boats").assertIsDisplayed()
        absent(R.string.cast_button)

        // Nor does a flag alone, or a level alone, bring it.
        assertEquals(false, Capabilities.of(account.copy(capabilities = account.capabilities - "cast")).cast)
        assertEquals(true, Capabilities.of(account).cast)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `without a connection there is no speaker to pick`() {
        show(offline = true) { Player() }
        compose.onNodeWithText("Paper Boats").assertIsDisplayed()
        absent(R.string.cast_button)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `an episode has no button for a speaker`() {
        val episode = QueueTrack(id = "episode:e1", title = "The Long Way Round", artistName = "Night Trains", kind = MediaKind.Episode, podcastId = "p1", episodeId = "e1", durationSeconds = 1800, wholeDurationSeconds = 1800.0)
        show { Player(PlayerState(connected = true, queue = listOf(episode), index = 0, isPlaying = true, kind = MediaKind.Episode, durationMillis = 1_800_000, wholeDurationMillis = 1_800_000)) }
        awaitText("The Long Way Round")
        absent(R.string.cast_button)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the speakers are looked for when the sheet opens, and listed`() {
        // The server looks on the network while it answers.
        server.on("GET", "/api/cast/devices") {
            Thread.sleep(1_500)
            json(200, Fixtures.body("cast.devices"))
        }
        show { Player() }
        openSpeakers()
        compose.onNodeWithText(string(R.string.cast_searching)).assertIsDisplayed()
        saveWindow("cast-searching")

        awaitText("Living Room TV")
        compose.onNodeWithText("Kitchen").assertIsDisplayed()
        compose.onNodeWithText("Chromecast").assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText(string(R.string.cast_searching)).fetchSemanticsNodes().size)
        compose.onNodeWithContentDescription(string(R.string.cast_search)).assertIsDisplayed()
        saveWindow("cast-speakers")
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `no speaker found is said calmly, and they can be looked for again`() {
        server.fixture("GET", "/api/cast/devices", "cast.devices.none")
        show { Player() }
        openSpeakers()
        awaitText(string(R.string.cast_none))
        saveWindow("cast-none")

        server.fixture("GET", "/api/cast/devices", "cast.devices")
        compose.onNodeWithContentDescription(string(R.string.cast_search)).performClick()
        awaitText("Soundbar")
        assertEquals("1", server.requestsTo("/api/cast/devices").last().url.queryParameter("refresh"))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `speakers that cannot be listed are said so`() {
        server.on("GET", "/api/cast/devices") { json(500, """{"error":"boom"}""") }
        show { Player() }
        openSpeakers()
        awaitText(string(R.string.cast_load_failed))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a speaker that does not start says why in the sheet`() {
        show { Player() }
        openSpeakers()
        awaitText("Kitchen")
        // This device's own player is not reached in a test: there is no queue to hand over.
        compose.onNodeWithText("Kitchen").performClick()
        awaitText(string(R.string.cast_not_started))
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `while a speaker plays the player is its remote`() {
        casting = onKitchen()
        show { Player() }
        player.watchCast(true)

        awaitText(string(R.string.cast_playing_on, "Kitchen"))
        // The track the speaker is on, not the one this device was left at.
        compose.onNodeWithText("Salt").assertIsDisplayed()
        compose.onNodeWithContentDescription(string(R.string.action_pause)).assertIsDisplayed()
        absent(R.string.action_shuffle)
        save("player-casting")

        // Pause goes to the speaker.
        compose.onNodeWithContentDescription(string(R.string.action_pause)).performClick()
        awaitRequest("POST") { it == "/api/cast/control" }
        assertEquals("""{"action":"pause"}""", server.requestsTo("/api/cast/control").last().body?.utf8())
        awaitLabel(string(R.string.action_play))
        player.watchCast(false)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `the sheet of a speaker that plays has its volume, and ends the cast`() {
        casting = onKitchen()
        show { Player() }
        player.watchCast(true)
        awaitText(string(R.string.cast_playing_on, "Kitchen"))

        openSpeakers()
        awaitText(string(R.string.cast_stop))
        compose.onNodeWithText(string(R.string.cast_take_back)).assertIsDisplayed()
        compose.onNodeWithContentDescription(string(R.string.cast_volume)).assertIsDisplayed()
        awaitText("Living Room TV")
        saveWindow("cast-playing")

        compose.onNodeWithText(string(R.string.cast_stop)).performClick()
        awaitRequest("POST") { it == "/api/cast/stop" }
        awaitIdly { compose.onAllNodesWithText(string(R.string.cast_stop)).fetchSemanticsNodes().isEmpty() }
        // The player is this device's own again.
        awaitLabel(string(R.string.action_shuffle))
        player.watchCast(false)
    }

    @Test
    @Config(qualifiers = PHONE)
    fun `a speaker that plays something this device has not queued is named with what it plays`() {
        casting = onKitchen(track = "elsewhere", title = "Started in the browser")
        show { Player() }
        player.watchCast(true)

        awaitText(string(R.string.cast_playing_on, "Kitchen"))
        compose.onNodeWithText("Started in the browser", substring = true).assertIsDisplayed()
        compose.onNodeWithText("Paper Boats").assertIsDisplayed()
        player.watchCast(false)
    }
}
