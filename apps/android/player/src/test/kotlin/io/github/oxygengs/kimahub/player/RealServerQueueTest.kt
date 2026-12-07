package io.github.oxygengs.kimahub.player

import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.PasswordResult
import io.github.oxygengs.kimahub.core.auth.PasswordSignIn
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.contract.PlaybackStateWire
import io.github.oxygengs.kimahub.core.contract.TrackWire
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.EventStream
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.ServerEvent
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/**
 * The queue an account shares between its devices, against a real Kima (the throwaway server of
 * `apps/testing`): two devices with a key each, and the web app. The players are stand-ins that only
 * remember what they were told; everything between them and the server is the app's own. Skipped
 * unless the server's address is given:
 *
 *     ./gradlew :player:testDebugUnitTest -PkimaTestServer=http://127.0.0.1:3140
 */
class RealServerQueueTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val address: String? = System.getProperty("kima.test.server")?.trim()?.trimEnd('/')?.takeIf { it.isNotEmpty() }
    private val connections = ConnectionFactory(ConnectionFactory.baseClient(), ClientIdentity("integration-test"))
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private val listening = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val web = OkHttpClient()
    private val devices = mutableListOf<Device>()
    private lateinit var library: List<TrackWire>

    private inner class Device(val name: String) {
        val kima: ServerConnection
        val local = FakeLocal()
        val sync: QueueSync

        init {
            val server = requireNotNull(ServerAddress.stored(address!!))
            val signedIn = runBlocking { PasswordSignIn().signIn(connections.open(server), LISTENER, PASSWORD, null, name) }
            val credentials: Credentials = (signedIn as PasswordResult.SignedIn).credentials
            kima = connections.open(server, key = { credentials.apiKey })
            sync = QueueSync(
                api = { kima.api }, local = local, store = QueueStore(File(folder.root, name)), deviceName = { name },
                enabled = { true }, scope = scope, io = Dispatchers.Unconfined, settleMillis = 0,
            )
            devices += this
        }

        fun plays(tracks: List<TrackWire>, index: Int = 0, positionMillis: Long = 0) {
            local.queue = SharedQueue(tracks.map { QueueTrack(id = it.id, title = it.title, artistName = it.album?.artist?.name.orEmpty(), albumTitle = it.album?.title.orEmpty(), albumId = it.albumId, coverArt = it.album?.coverArt, durationSeconds = it.duration) }, index, local.queue.shuffle)
            local.positionMillis = positionMillis
            local.playing = true
        }

        suspend fun onServer(): PlaybackStateWire = KimaJson.decodeFromJsonElement(PlaybackStateWire.serializer(), kima.api.playbackState())
    }

    private val phone by lazy { Device("Integration phone") }
    private val tablet by lazy { Device("Integration tablet") }

    @Before
    fun onlyWithAServer() {
        assumeTrue("No test server given (-PkimaTestServer=…)", address != null)
        library = runBlocking { phone.kima.api.tracks(limit = 8, offset = 0).tracks }
        assertTrue("The test library has at least six tracks", library.size >= 6)
    }

    @After
    fun unlink() {
        scope.cancel()
        listening.cancel()
        runBlocking { devices.forEach { device -> runCatching { device.kima.api.removeCurrentKey() } } }
    }

    private fun webSignIn(): String {
        val request = Request.Builder().url("$address/api/auth/login").post("""{"username":"$LISTENER","password":"$PASSWORD"}""".toRequestBody(JSON)).build()
        return web.newCall(request).execute().use { KimaJson.parseToJsonElement(it.body.string()).jsonObject.getValue("token").jsonPrimitive.content }
    }

    /** A save the way the browser makes it: the whole queue every time, and no word about where in the track. */
    private fun webSaves(token: String, tracks: List<TrackWire>, index: Int) {
        val entries = tracks.joinToString(",") { """{"id":"${it.id}","title":"${it.title}","duration":${it.duration},"artist":{"id":"${it.album?.artist?.id}","name":"${it.album?.artist?.name}"},"album":{"id":"${it.albumId}","title":"${it.album?.title}","coverArt":null}}""" }
        val body = """{"playbackType":"track","trackId":"${tracks[index].id}","queue":[$entries],"currentIndex":$index,"isShuffle":false}"""
        val request = Request.Builder().url("$address/api/playback-state").header("Authorization", "Bearer $token").post(body.toRequestBody(JSON)).build()
        web.newCall(request).execute().use { assertEquals(it.body.string(), 200, it.code) }
    }

    @Test
    fun `a device that opens takes over what another was playing, at the same second`() = runBlocking {
        val album = library.take(3)
        phone.plays(album, index = 1, positionMillis = 83_000)
        phone.sync.save()

        tablet.sync.look().join()

        assertEquals(album.map { it.id }, tablet.local.ids)
        assertEquals(1, tablet.local.queue.index)
        assertEquals(83_000L, tablet.local.positionMillis)
        assertFalse("It is put ready, not started", tablet.local.playing)
        assertEquals(album[1].title, tablet.local.queue.tracks[1].title)
        assertEquals("Integration phone", phone.onServer().changedBy)
    }

    @Test
    fun `two devices change different things at once - the second to save loses, and merges`() = runBlocking {
        val album = library.take(3)
        phone.plays(album, index = 0)
        phone.sync.save()
        tablet.sync.look().join()
        assertEquals(album.map { it.id }, tablet.local.ids)

        // The phone moves on to the next track; the tablet, which has not heard of that, switches shuffle on.
        phone.plays(album, index = 1, positionMillis = 3_000)
        phone.sync.save()
        val afterPhone = phone.onServer().updatedAt
        tablet.local.setShuffle(true)
        tablet.sync.save()

        // The server refused the tablet's save once. Then the tablet took the phone's track and kept its own shuffle.
        assertEquals(1, tablet.local.queue.index)
        assertEquals(3_000L, tablet.local.positionMillis)
        assertTrue(tablet.local.queue.shuffle)
        val agreed = phone.onServer()
        assertNotEquals("The tablet's merged save did land", afterPhone, agreed.updatedAt)
        assertEquals(1, agreed.currentIndex)
        assertEquals(album[1].id, agreed.trackId)
        assertTrue(agreed.isShuffle)
        assertEquals(album.map { it.id }, agreed.queue?.map { it.id })

        // And the phone hears of the shuffle without losing its place.
        phone.sync.remoteChanged(agreed.updatedAt).join()
        assertTrue(phone.local.queue.shuffle)
        assertEquals(1, phone.local.queue.index)
        assertTrue(phone.local.playing)
        assertTrue(phone.local.adoptions.isEmpty())
    }

    @Test
    fun `two devices choose different music at once - the last one to save keeps its choice`() = runBlocking {
        phone.plays(library.take(3))
        phone.sync.save()
        tablet.sync.look().join()

        phone.plays(library.subList(3, 5))
        phone.sync.save()
        tablet.plays(library.subList(4, 7.coerceAtMost(library.size)), index = 1)
        tablet.sync.save()

        val agreed = phone.onServer()
        assertEquals(tablet.local.ids, agreed.queue?.map { it.id })
        assertEquals(tablet.local.ids[1], agreed.trackId)
        assertTrue(tablet.local.playing)

        phone.sync.remoteChanged(agreed.updatedAt).join()
        assertEquals(tablet.local.ids, phone.local.ids)
        assertFalse("The phone stops and follows", phone.local.playing)
    }

    @Test
    fun `the browser and the app follow each other`() = runBlocking {
        val token = webSignIn()
        val chosen = library.take(4)
        webSaves(token, chosen, index = 2)

        phone.sync.look().join()
        assertEquals(chosen.map { it.id }, phone.local.ids)
        assertEquals(2, phone.local.queue.index)
        // The browser does not say where in the track it is: the phone starts the track from its beginning.
        assertEquals(0L, phone.local.positionMillis)

        // The phone plays on; the browser reads that as its queue.
        phone.plays(chosen, index = 3, positionMillis = 41_000)
        phone.sync.save()
        val read = Request.Builder().url("$address/api/playback-state").header("Authorization", "Bearer $token").build()
        val state = web.newCall(read).execute().use { KimaJson.parseToJsonElement(it.body.string()).jsonObject }
        assertEquals(chosen[3].id, state.getValue("trackId").jsonPrimitive.content)
        assertEquals(3, state.getValue("currentIndex").jsonPrimitive.content.toInt())
        assertEquals(41_000L, state.getValue("position").jsonPrimitive.content.toLong())
        assertTrue("The whole queue is there for the browser", state.getValue("queue") !is JsonNull)

        // A browser that saves again, still without a position, does not move the phone's place in the same track back to the start.
        webSaves(token, chosen, index = 3)
        assertEquals(41_000L, phone.onServer().position)
    }

    @Test
    fun `what one device saves is told to the other over the event stream, on a new connection too`() = runBlocking {
        phone.plays(library.take(2))
        phone.sync.save()

        repeat(2) { round ->
            val heard = Channel<ServerEvent>(Channel.UNLIMITED)
            val listener = listening.launch { EventStream(tablet.kima, retryDelaysMillis = listOf(200)).events().collect { heard.send(it) } }
            assertEquals(ServerEvent.CONNECTED, withTimeout(20_000) { heard.receive() }.type)

            // Another track each round: a change worth telling.
            val index = 1 - round
            phone.plays(library.take(2), index = index, positionMillis = 30_000L * (round + 1))
            phone.sync.save()

            val event = withTimeout(20_000) {
                var next = heard.receive()
                while (next.type != ServerEvent.PLAYBACK_STATE) next = heard.receive()
                next
            }
            assertEquals(phone.onServer().updatedAt, event.text("updatedAt"))
            // The tablet does with it what the playback service does.
            tablet.sync.remoteChanged(event.text("updatedAt")).join()
            assertEquals(index, tablet.local.queue.index)
            assertEquals(30_000L * (round + 1), tablet.local.positionMillis)
            listener.cancel()
        }
    }

    private companion object {
        // The public test account of apps/testing/seed.mjs. It exists on throwaway servers only.
        const val LISTENER = "test-listener"
        const val PASSWORD = "kima-test-listener-only"
        val JSON = "application/json".toMediaType()
    }
}
