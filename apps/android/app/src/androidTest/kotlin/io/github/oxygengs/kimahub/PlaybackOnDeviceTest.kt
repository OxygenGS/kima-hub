package io.github.oxygengs.kimahub

import android.content.ComponentName
import androidx.lifecycle.Lifecycle
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import androidx.test.platform.app.InstrumentationRegistry
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.session.SessionState
import dagger.hilt.android.EntryPointAccessors
import io.github.oxygengs.kimahub.player.PlaybackService
import io.github.oxygengs.kimahub.player.di.PlayerEntryPoint
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.player.toMediaItem
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import kotlin.math.PI
import kotlin.math.sin
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The real playback service on a device or emulator, linked to a stand-in server on the device itself:
 * three tracks play back to back with real sound output, and the music goes on when the screen of the
 * app is destroyed.
 */
@RunWith(AndroidJUnit4::class)
@LargeTest
class PlaybackOnDeviceTest {
    private val app = ApplicationProvider.getApplicationContext<KimaHubApp>()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val server = MockWebServer()
    private val requests = CopyOnWriteArrayList<RecordedRequest>()
    private var controller: MediaController? = null

    @Before
    fun linkToTheStandInServer() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                requests += request
                val path = request.url.encodedPath
                return when {
                    path.endsWith("/stream") -> MockResponse.Builder().code(200).addHeader("Content-Type", "audio/wav").body(Buffer().write(tone(SECONDS))).build()
                    path == "/api/client/bootstrap" -> json("""{"product":"kima-hub","version":"0.0.0","apiLevel":2,"minClientApiLevel":1,"user":{"id":"u","username":"listener","role":"user"}}""")
                    path == "/api/client/info" -> json("""{"product":"kima-hub","version":"0.0.0","apiLevel":2,"minClientApiLevel":1}""")
                    // Nothing is saved for this account on another device.
                    path == "/api/playback-state" && request.method == "GET" -> json("null")
                    path == "/api/plays" -> json("""{"recorded":true,"playId":"p"}""")
                    else -> json("""{"ok":true}""")
                }
            }
        }
        server.start()
        runBlocking {
            withTimeout(15_000) { app.sessions.state.first { it != SessionState.Starting } }
            app.sessions.adopt(Credentials(server = "http://127.0.0.1:${server.port}", apiKey = "kima_device-test-key", apiKeyId = "k", userId = "u", username = "listener", deviceName = "Test device"))
        }
    }

    @After
    fun unlink() {
        onMain {
            controller?.stop()
            controller?.release()
        }
        runBlocking { app.sessions.signOut() }
        server.close()
    }

    private fun json(body: String) = MockResponse.Builder().code(200).addHeader("Content-Type", "application/json").body(body).build()

    private fun <T> onMain(block: () -> T): T {
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(block) }
        return result!!.getOrThrow()
    }

    private fun await(what: String, seconds: Long, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + seconds * 1000
        while (!onMain(condition)) {
            if (System.currentTimeMillis() > deadline) throw AssertionError("Timed out waiting for $what. ${whereThingsStand()}")
            Thread.sleep(100)
        }
    }

    /** What the player and the stand-in server know, for the message of a wait that ran out. */
    private fun whereThingsStand(): String {
        val player = controller?.let { player ->
            onMain {
                val error = player.playerError?.let { "${it.errorCodeName}: ${it.message}, caused by ${it.cause}" }
                "state ${player.playbackState}, playWhenReady ${player.playWhenReady}, held back by ${player.playbackSuppressionReason}, playing ${player.isPlaying}, loading ${player.isLoading}, " +
                    "item ${player.currentMediaItemIndex} of ${player.mediaItemCount}, at ${player.currentPosition} ms, error: $error"
            }
        }
        val noted = EntryPointAccessors.fromApplication(app, PlayerEntryPoint::class.java).playbackLog().text()
        return "Player: $player. Session: ${app.sessions.state.value::class.simpleName}. Asked of the server: ${requests.map { "${it.method} ${it.url.encodedPath}" }}\nWhat the app noted:\n$noted"
    }

    @Test
    fun threeTracksPlayBackToBackAndGoOnWithoutTheScreen() {
        val screen = ActivityScenario.launch(MainActivity::class.java)
        val token = SessionToken(app, ComponentName(app, PlaybackService::class.java))
        val player = onMain { MediaController.Builder(app, token).buildAsync() }.get(20, TimeUnit.SECONDS).also { controller = it }
        val tracks = listOf("t1", "t2", "t3").map { QueueTrack(id = it, title = "Track $it", artistName = "Artist", albumTitle = "Album", durationSeconds = SECONDS) }

        onMain {
            player.setMediaItems(tracks.map { it.toMediaItem() })
            player.prepare()
            player.play()
        }
        await("the first track to sound", 30) { player.isPlaying && player.currentMediaItemIndex == 0 }

        // The person leaves the app: its screen is destroyed, the service must carry on by itself.
        screen.moveToState(Lifecycle.State.DESTROYED)
        await("the second track, after the screen is gone", 30) { player.currentMediaItemIndex == 1 && player.isPlaying }
        await("the third track", 30) { player.currentMediaItemIndex == 2 }
        await("the end of the queue", 30) { player.playbackState == Player.STATE_ENDED }
        assertNull("Nothing went wrong while playing", onMain { player.playerError })

        val streams = requests.filter { it.url.encodedPath.endsWith("/stream") }
        assertEquals(listOf("t1", "t2", "t3"), streams.map { it.url.pathSegments[3] }.distinct())
        assertTrue("Each stream was asked for with the device's key", streams.all { it.headers["X-API-Key"] == "kima_device-test-key" })
    }

    private companion object {
        const val SECONDS = 4

        /** A soft tone as a WAV file: 22.05 kHz, mono, 16 bit. */
        fun tone(seconds: Int): ByteArray {
            val rate = 22_050
            val samples = rate * seconds
            val buffer = ByteBuffer.allocate(44 + samples * 2).order(ByteOrder.LITTLE_ENDIAN)
            buffer.put("RIFF".toByteArray()).putInt(36 + samples * 2).put("WAVE".toByteArray())
            buffer.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16)
            buffer.put("data".toByteArray()).putInt(samples * 2)
            for (i in 0 until samples) buffer.putShort((sin(2 * PI * 330 * i / rate) * 3000).toInt().toShort())
            return buffer.array()
        }
    }
}
