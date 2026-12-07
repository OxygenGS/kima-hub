package io.github.oxygengs.kimahub.player

import android.content.Context
import android.os.Bundle
import androidx.media3.common.MediaLibraryInfo
import androidx.media3.common.Player
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.test.utils.TestExoPlayerBuilder
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * What a controller of the playback service may do. Found on the first run on an emulator: the app's own
 * screens were let in without a single command, so nothing they asked for reached the player.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ConnectionRightsTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val player = TestExoPlayerBuilder(context).build()
    private val session = MediaLibrarySession.Builder(context, player, object : MediaLibrarySession.Callback {}).build()

    @After
    fun release() {
        session.release()
        player.release()
    }

    private fun controller(uid: Int, trusted: Boolean) = MediaSession.ControllerInfo.createTestOnlyControllerInfo(
        "some.package", /* pid= */ 1, uid, MediaLibraryInfo.VERSION_INT, /* interfaceVersion= */ 6, trusted, Bundle.EMPTY, /* isPackageNameVerified= */ true,
    )

    @Test
    fun `the app itself may do everything a player can be asked, and choose where play next goes`() {
        val result = connectionFor(session, controller(uid = OWN, trusted = false), ownUid = OWN)

        assertTrue(result.isAccepted)
        val needed = listOf(
            Player.COMMAND_PLAY_PAUSE, Player.COMMAND_PREPARE, Player.COMMAND_STOP, Player.COMMAND_SET_MEDIA_ITEM, Player.COMMAND_CHANGE_MEDIA_ITEMS,
            Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM, Player.COMMAND_SEEK_TO_MEDIA_ITEM, Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_PREVIOUS,
            Player.COMMAND_SET_SHUFFLE_MODE, Player.COMMAND_SET_REPEAT_MODE, Player.COMMAND_GET_TIMELINE, Player.COMMAND_GET_CURRENT_MEDIA_ITEM, Player.COMMAND_GET_METADATA,
        )
        assertEquals("Commands the app's screens use and did not get", emptyList<Int>(), needed.filterNot { result.availablePlayerCommands.contains(it) })
        assertEquals(MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS, result.availablePlayerCommands)
        assertTrue(result.availableSessionCommands.contains(PlayerCommands.PLAY_NEXT_IN_ORDER))
        assertTrue("Browsing stays possible", result.availableSessionCommands.contains(SessionCommand.COMMAND_CODE_LIBRARY_GET_LIBRARY_ROOT))
    }

    @Test
    fun `a trusted controller from outside gets the usual controls, not the app's own command`() {
        val result = connectionFor(session, controller(uid = OWN + 1, trusted = true), ownUid = OWN)

        assertTrue(result.isAccepted)
        assertTrue(result.availablePlayerCommands.contains(Player.COMMAND_PLAY_PAUSE))
        assertTrue(result.availablePlayerCommands.contains(Player.COMMAND_SEEK_TO_NEXT))
        assertFalse(result.availableSessionCommands.contains(PlayerCommands.PLAY_NEXT_IN_ORDER))
    }

    @Test
    fun `an unknown app gets no more than the library gives one, and never the app's own command`() {
        val stranger = controller(uid = OWN + 2, trusted = false)
        val result = connectionFor(session, stranger, ownUid = OWN)

        val standard = MediaSession.ConnectionResult.AcceptedResultBuilder(session, stranger).build()
        assertEquals(standard.availablePlayerCommands, result.availablePlayerCommands)
        assertEquals(standard.availableSessionCommands, result.availableSessionCommands)
        assertFalse(result.availableSessionCommands.contains(PlayerCommands.PLAY_NEXT_IN_ORDER))
    }

    @Test
    fun `the service answers through the library's current callback only`() {
        // The older `onConnect` answers a marker without commands by default. Building on that answer is
        // what locked the app out; the service must not go back to it.
        val callback = Class.forName("io.github.oxygengs.kimahub.player.PlaybackService\$Callback")
        val declared = callback.declaredMethods.map { it.name }
        assertTrue(declared.toString(), "onConnectAsync" in declared)
        assertFalse(declared.toString(), "onConnect" in declared)
    }

    private companion object {
        const val OWN = 10_123
    }
}
