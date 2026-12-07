package io.github.oxygengs.kimahub

import android.app.LocaleManager
import android.content.ComponentName
import android.os.Build
import android.os.LocaleList
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.lifecycle.Lifecycle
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
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import kotlin.math.PI
import kotlin.math.sin
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * What a person does on the first evening with the app, on a real device or emulator: the account
 * already has a queue from the web app, they open an album and press "Play all". The real screens, the
 * real playback service and real sound output; only the server is a stand-in on the device itself, which
 * keeps the account's queue the way the real one does.
 */
@RunWith(AndroidJUnit4::class)
@LargeTest
class PlayFromTheScreensOnDeviceTest {
    @get:Rule
    val compose = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<KimaHubApp>()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val server = MockWebServer()
    private val requests = CopyOnWriteArrayList<String>()
    private var controller: MediaController? = null

    /** The account's saved queue, as the server keeps it. */
    @Volatile
    private var saved: JsonObject? = null
    private var version = 0

    /** The language the account has, as the server tells it. */
    @Volatile
    private var language: String? = null

    @Before
    fun startTheStandInServer() {
        saved = Json.parseToJsonElement(
            """{"playbackType":"track","trackId":"web-1","currentIndex":0,"isShuffle":true,"position":61000,"changedBy":"Kima on the web","updatedAt":"${stamp()}",""" +
                """"queue":[${listOf("web-1", "web-2", "web-3").joinToString(",") { queued(it) }}]}""",
        ).jsonObject
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath
                requests += "${request.method} $path"
                return when {
                    path.endsWith("/stream") -> MockResponse.Builder().code(200).addHeader("Content-Type", "audio/wav").body(Buffer().write(tone(SECONDS))).build()
                    path == "/api/client/bootstrap" -> json(
                        """{"product":"kima-hub","version":"0.0.0","apiLevel":2,"minClientApiLevel":1,"user":{"id":"u","username":"listener","role":"user"},""" +
                            """"settings":{"language":${language?.let { "\"$it\"" } ?: "null"},"playbackQuality":"original"}}""",
                    )
                    path == "/api/client/info" -> json("""{"product":"kima-hub","version":"0.0.0","apiLevel":2,"minClientApiLevel":1}""")
                    path == "/api/playback-state" && request.method == "GET" -> read(request)
                    path == "/api/playback-state" && request.method == "POST" -> save(request)
                    path == "/api/plays" -> json("""{"recorded":true,"playId":"p"}""")
                    path == "/api/library/albums" -> json("""{"albums":[${album()}],"total":1,"offset":0,"limit":100}""")
                    path == "/api/library/albums/al1" -> json(album().dropLast(1) + ""","owned":true,"tracks":[${(1..3).joinToString(",") { track(it) }}]}""")
                    path == "/api/library/artists" -> json("""{"artists":[],"total":0,"offset":0,"limit":100}""")
                    path == "/api/library/tracks" -> json("""{"tracks":[],"total":0,"offset":0,"limit":100}""")
                    path == "/api/library/cover-art" -> MockResponse.Builder().code(404).build()
                    else -> json("""{"ok":true}""")
                }
            }
        }
        server.start()
        followTheDevicesLanguage()
        // Asked for when music starts; the system's question would cover the screen the test taps on.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            instrumentation.uiAutomation.grantRuntimePermission(app.packageName, "android.permission.POST_NOTIFICATIONS")
        }
    }

    /** Links the device to the stand-in server, whose account has [accountLanguage]. */
    private fun link(accountLanguage: String? = null) {
        language = accountLanguage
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
        followTheDevicesLanguage()
        server.close()
    }

    /** A language taken over from an account in one test is not the app's language in the next. */
    private fun followTheDevicesLanguage() {
        AppLanguage.forgetAccount(app)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) app.getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.getEmptyLocaleList()
    }

    @Test
    fun anAlbumPlaysFromItsPlayAllButtonWhenTheAccountAlreadyHadAQueue() {
        link()
        val screen = ActivityScenario.launch(MainActivity::class.java)
        val token = SessionToken(app, ComponentName(app, PlaybackService::class.java))
        val player = onMain { MediaController.Builder(app, token).buildAsync() }.get(20, TimeUnit.SECONDS).also { controller = it }

        // The queue from the web app is taken over, silent: it is there to go on with, not to start by itself.
        await("the account's queue to be taken over", 30) { player.mediaItemCount == 3 && player.getMediaItemAt(0).mediaId == "web-1" }
        assertFalse("A queue that is taken over does not start playing", onMain { player.playWhenReady })

        tap(app.getString(R.string.nav_library))
        tap("First Light")
        tap(app.getString(R.string.action_play_all))

        await("the album's first track to sound", 30) { player.isPlaying && player.currentMediaItem?.mediaId == "t1" }
        assertEquals("The album is the queue now", listOf("t1", "t2", "t3"), onMain { (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaId } })
        assertFalse("Play all plays in the album's order", onMain { player.shuffleModeEnabled })

        // It goes on: nothing puts the old queue back or pauses what was just chosen.
        await("the second track of the album", 30) { player.isPlaying && player.currentMediaItem?.mediaId == "t2" }
        await("the account to hold the album as its queue", 30) { savedIds() == listOf("t1", "t2", "t3") }
        assertNull("Nothing went wrong while playing", onMain { player.playerError })
        screen.close()
    }

    /**
     * The same evening as it goes for someone whose account is in Dutch: right after the device is linked
     * the app takes over that language and builds its screens again, they look at another app for a
     * moment, fold the phone open, and then press "Play all" and a track. Nobody else holds on to the
     * player meanwhile.
     */
    @Test
    fun anAlbumAndATrackPlayAfterTheScreensWereRebuiltAndTheAppWasAwayForAMoment() {
        link(accountLanguage = "nl")
        val screen = ActivityScenario.launch(MainActivity::class.java)
        // The bar under the pages shows what the account was playing, and the pages are in Dutch.
        waitFor("From the web web-1")
        waitFor("Bibliotheek")

        screen.moveToState(Lifecycle.State.CREATED)
        Thread.sleep(3_000)
        screen.moveToState(Lifecycle.State.RESUMED)
        // A phone that is folded open or turned builds its screens again at once, with the player in reach.
        waitFor("From the web web-1")
        screen.recreate()

        tap("Bibliotheek")
        tap("First Light")
        tap("Alles afspelen")

        val token = SessionToken(app, ComponentName(app, PlaybackService::class.java))
        val player = onMain { MediaController.Builder(app, token).buildAsync() }.get(20, TimeUnit.SECONDS).also { controller = it }
        await("the album's first track to sound", 30) { player.isPlaying && player.currentMediaItem?.mediaId == "t1" }

        tap("Song 3")
        await("the track that was tapped to sound", 30) { player.isPlaying && player.currentMediaItem?.mediaId == "t3" }
        assertEquals("The album is still the queue", listOf("t1", "t2", "t3"), onMain { (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaId } })
        assertNull("Nothing went wrong while playing", onMain { player.playerError })
        screen.close()
    }

    private fun waitFor(text: String) {
        try {
            compose.waitUntil(30_000) { compose.onAllNodes(hasText(text, substring = true)).fetchSemanticsNodes().isNotEmpty() }
        } catch (timeout: Throwable) {
            throw AssertionError("Nothing on the screen says \"$text\". ${whereThingsStand()}", timeout)
        }
    }

    private fun tap(text: String) {
        val node = hasText(text) and hasClickAction()
        try {
            compose.waitUntil(30_000) { compose.onAllNodes(node).fetchSemanticsNodes().isNotEmpty() }
        } catch (timeout: Throwable) {
            throw AssertionError("Nothing to tap that says \"$text\". ${whereThingsStand()}", timeout)
        }
        compose.onAllNodes(node).onFirst().performClick()
    }

    private fun savedIds(): List<String> = (saved?.get("queue") as? JsonArray).orEmpty().map { it.jsonObject.getValue("id").jsonPrimitive.content }

    @Synchronized
    private fun read(request: RecordedRequest): MockResponse {
        val current = saved ?: return json("null")
        val since = request.url.queryParameter("since")
        val updatedAt = current.getValue("updatedAt").jsonPrimitive.content
        return if (since == updatedAt) json("""{"unchanged":true,"updatedAt":"$since"}""") else json(current.toString())
    }

    /** As the server does: a save lands only on the version it names, and one without a queue keeps the queue. */
    @Synchronized
    private fun save(request: RecordedRequest): MockResponse {
        val body = Json.parseToJsonElement(request.body!!.utf8()).jsonObject
        val stored = saved
        val base = (body["baseUpdatedAt"] as? JsonPrimitive)?.takeIf { it.isString }?.content
        val updatedAt = stored?.get("updatedAt")?.jsonPrimitive?.content
        if (base != null && stored != null && base != updatedAt) {
            return MockResponse.Builder().code(409).addHeader("Content-Type", "application/json").body("""{"error":"Playback state changed on another device","updatedAt":"$updatedAt"}""").build()
        }
        val next = buildJsonObject {
            put("playbackType", body["playbackType"] ?: JsonPrimitive("track"))
            put("trackId", body["trackId"] ?: stored?.get("trackId") ?: JsonNull)
            put("queue", (body["queue"] as? JsonArray) ?: stored?.get("queue") ?: JsonNull)
            put("currentIndex", body["currentIndex"] ?: stored?.get("currentIndex") ?: JsonPrimitive(0))
            put("isShuffle", body["isShuffle"] ?: stored?.get("isShuffle") ?: JsonPrimitive(false))
            put("position", body["position"] ?: JsonPrimitive(0))
            put("changedBy", body["changedBy"] ?: JsonNull)
            put("updatedAt", JsonPrimitive(stamp()))
        }
        saved = next
        return json(JsonObject(next - "queue").toString())
    }

    private fun stamp() = "2026-01-01T12:00:00.%03dZ".format(++version)

    private fun queued(id: String) = """{"id":"$id","title":"From the web $id","duration":$SECONDS,"artist":{"id":"ar1","name":"Aurora Fields"},"album":{"id":"al9","title":"Elsewhere","coverArt":null}}"""

    private fun album() = """{"id":"al1","artistId":"ar1","title":"First Light","displayTitle":null,"year":2008,"displayYear":null,"originalYear":null,""" +
        """"primaryType":"Album","coverArt":null,"artist":{"id":"ar1","name":"Aurora Fields"}}"""

    private fun track(number: Int) = """{"id":"t$number","albumId":"al1","title":"Song $number","displayTitle":null,"trackNo":$number,"displayTrackNo":null,"discNumber":1,""" +
        """"discSubtitle":null,"duration":$SECONDS,"mime":"WAV","fileSize":1000,"fileModified":"2026-01-01T12:00:00.000Z","corrupt":false,"missingSince":null,"loudness":-12.5,"isAvailable":true}"""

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

    /** What the player, the account's saved queue and the stand-in server know, for the message of a wait that ran out. */
    private fun whereThingsStand(): String {
        val player = controller?.let { player ->
            onMain {
                val error = player.playerError?.let { "${it.errorCodeName}: ${it.message}, caused by ${it.cause}" }
                "state ${player.playbackState}, playWhenReady ${player.playWhenReady}, held back by ${player.playbackSuppressionReason}, playing ${player.isPlaying}, " +
                    "item ${player.currentMediaItemIndex} of ${player.mediaItemCount} (${player.currentMediaItem?.mediaId}), at ${player.currentPosition} ms, error: $error"
            }
        }
        val noted = EntryPointAccessors.fromApplication(app, PlayerEntryPoint::class.java).playbackLog().text()
        return "Player: $player. Saved for the account: ${savedIds()}. Session: ${app.sessions.state.value::class.simpleName}. Asked of the server: $requests\nWhat the app noted:\n$noted"
    }

    private companion object {
        const val SECONDS = 5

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
