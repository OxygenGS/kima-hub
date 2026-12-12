package io.github.oxygengs.kimahub.cast

import android.content.Context
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.player.PlaybackLog
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.player.Playing
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.ui.withoutPlaybackService
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/**
 * Casting works off the main thread, and the device's own player is a media controller, which throws
 * when it is touched anywhere else: picking a speaker closed the app. Whatever casting asks of the
 * player must reach it on the main thread.
 */
@RunWith(RobolectricTestRunner::class)
class ConnectedPhonePlayerTest {
    private val context: Context = ApplicationProvider.getApplicationContext()

    /** Whether each thing the player's link noted was noted on the main thread: it notes on the thread it is called on. */
    private val onMain = CopyOnWriteArrayList<Boolean>()
    private val log = PlaybackLog(now = {
        onMain += Looper.myLooper() == Looper.getMainLooper()
        0L
    })
    private val connection = PlayerConnection(context, log)

    /** As the app's own scope, which casting runs in. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val itself = MutableStateFlow(Playing())
    private val phone = ConnectedPhonePlayer(connection, itself, scope)

    @Before
    fun noService() = withoutPlaybackService()

    @After
    fun close() {
        scope.cancel()
        connection.disconnect()
    }

    @Test
    fun `what casting asks of the player off the main thread is done on the main thread`() {
        val job = scope.launch {
            phone.positionMillis()
            // Each of these reaches for the player, which notes it.
            phone.pause()
            phone.moveTo("t1", 0, play = false)
            phone.playAlone(QueueTrack(id = "t1", title = "Song"), 0)
        }
        val deadline = System.currentTimeMillis() + 15_000
        while (!job.isCompleted) {
            assertTrue("Timed out waiting for the player to be asked", System.currentTimeMillis() < deadline)
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertTrue("The player was never reached for", onMain.isNotEmpty())
        assertEquals("Everything was done on the main thread", emptyList<Boolean>(), onMain.filterNot { it })
    }
}
