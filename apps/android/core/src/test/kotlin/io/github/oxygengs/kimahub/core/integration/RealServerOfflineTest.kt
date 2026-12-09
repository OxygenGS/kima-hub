package io.github.oxygengs.kimahub.core.integration

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.DeviceLinker
import io.github.oxygengs.kimahub.core.auth.LinkResult
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.contract.toAccount
import io.github.oxygengs.kimahub.core.contract.toAlbumDetail
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineDb
import io.github.oxygengs.kimahub.core.offline.OfflineFiles
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.OfflineSync
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SaveResult
import io.github.oxygengs.kimahub.core.offline.SavedState
import java.io.File
import java.io.IOException
import java.time.Instant
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.Buffer
import okio.ForwardingSource
import okio.buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * Offline listening against a real Kima: what is downloaded is the file the server has, what was done
 * without a connection arrives as it was done, and a linked device stays a listener's device. Skipped
 * unless the throwaway server of `apps/testing` is named, as for [RealServerTest]:
 *
 *     ./gradlew :core:testDebugUnitTest -PkimaTestServer=http://127.0.0.1:3140
 */
@RunWith(RobolectricTestRunner::class)
class RealServerOfflineTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val base: String? = System.getProperty("kima.test.server")?.trim()?.trimEnd('/')?.takeIf { it.isNotEmpty() }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val web = OkHttpClient()

    /** How many more answers with audio are cut off part of the way, as a connection that drops does. */
    private val drops = AtomicInteger(0)
    private val audioRequests = mutableListOf<String?>()
    private val connections = testConnections(
        ConnectionFactory.baseClient().newBuilder().retryOnConnectionFailure(false).addNetworkInterceptor(::dropping).build(),
    )
    private val created = mutableListOf<Credentials>()
    private var db: OfflineDb? = null

    private val address: ServerAddress get() = requireNotNull(ServerAddress.stored(base!!)) { "Not a server address: $base" }
    private fun connection(key: String? = null): ServerConnection = connections.open(address, key = key?.let { value -> { value } })

    private fun dropping(chain: Interceptor.Chain): okhttp3.Response {
        val answer = chain.proceed(chain.request())
        if (!chain.request().url.encodedPath.endsWith("/stream")) return answer
        synchronized(audioRequests) { audioRequests += chain.request().header("Range") }
        if (drops.getAndUpdate { (it - 1).coerceAtLeast(0) } == 0) return answer
        val body = answer.body
        val cut = object : ForwardingSource(body.source()) {
            var given = 0L
            override fun read(sink: Buffer, byteCount: Long): Long {
                if (given >= DROP_AFTER) throw IOException("The connection dropped (made up by the test)")
                return super.read(sink, minOf(byteCount, DROP_AFTER - given)).also { if (it > 0) given += it }
            }
        }
        return answer.newBuilder().body(cut.buffer().asResponseBody(body.contentType(), body.contentLength())).build()
    }

    @Before
    fun onlyWithAServer() = assumeTrue("No test server given (-PkimaTestServer=…)", base != null)

    @After
    fun tearDown() {
        runBlocking { created.forEach { key -> attempt { connection(key.apiKey).api.removeCurrentKey() } } }
        scope.cancel()
        db?.close()
    }

    // --- The web app's side, as in RealServerTest ----------------------------------------------------

    private class Answer(val status: Int, val text: String) {
        val json: JsonElement get() = KimaJson.parseToJsonElement(text)
        fun field(name: String): String = json.jsonObject.getValue(name).jsonPrimitive.content
    }

    private fun webCall(method: String, path: String, token: String? = null): Answer {
        val request = Request.Builder().url("$base$path")
            .method(method, if (method == "POST") "".toRequestBody() else null)
            .apply { if (token != null) header("Authorization", "Bearer $token") }
            .build()
        return web.newCall(request).execute().use { Answer(it.code, it.body.string()) }
    }

    private fun webSignIn(username: String = RealServerTest.LISTENER, password: String = RealServerTest.LISTENER_PASSWORD): String {
        val request = Request.Builder().url("$base/api/auth/login")
            .post("""{"username":"$username","password":"$password"}""".toRequestBody(JSON)).build()
        return web.newCall(request).execute().use { Answer(it.code, it.body.string()) }
            .also { assertEquals("Signing in to the web app as $username: ${it.text}", 200, it.status) }.field("token")
    }

    /** A device linked the way the app does it, approved the way a person does it. */
    private fun linkedDevice(token: String = webSignIn()): Credentials = runBlocking {
        val code = webCall("POST", "/api/device-link/generate", token).also { assertEquals(it.text, 200, it.status) }.field("code")
        val linking = scope.async { DeviceLinker().link(connection(), code, "Offline test phone", pairingNumber = "4821", patienceMillis = 60_000) }
        withTimeout(20_000) {
            while (webCall("GET", "/api/device-link/status/$code", token).json.jsonObject["status"]?.jsonPrimitive?.content != "waiting") delay(100)
        }
        assertEquals(200, webCall("POST", "/api/device-link/approve/$code", token).status)
        (linking.await() as LinkResult.Linked).credentials.also { created += it }
    }

    // --- The app's side: everything offline is made of, put together as the app does it --------------

    private inner class Phone(val kima: ServerConnection, val account: Account) {
        val db: OfflineDb = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), OfflineDb::class.java)
            .allowMainThreadQueries().build().also { this@RealServerOfflineTest.db = it }
        val files = OfflineFiles(File(folder.root, "offline")) { 64L * 1024 * 1024 * 1024 }
        val settings = OfflineSettings(PreferenceDataStoreFactory.create(scope = scope) { File(folder.root, "offline.preferences_pb") }, scope)
        val offline = Offline(db, files, settings, { account }, scope, System::currentTimeMillis) {}
        val downloader = Downloader(db, files, settings, { kima }, retryPauseMillis = 0)
        val outbox = Outbox(db, { kima.api })
        val sync = OfflineSync(db, offline) { kima.api }
    }

    private suspend fun phone(token: String = webSignIn()): Phone {
        val kima = connection(linkedDevice(token).apiKey)
        return Phone(kima, kima.api.bootstrap().toAccount())
    }

    private fun original(kima: ServerConnection, trackId: String): ByteArray =
        kima.http.newCall(Request.Builder().url(kima.streamUrl(trackId, Quality.Original)).build()).execute().use {
            assertEquals(200, it.code)
            it.body.bytes()
        }

    // --- Tests ---------------------------------------------------------------------------------------

    @Test
    fun `an album kept offline is, byte for byte, the album the server has`() = runBlocking {
        val phone = phone()
        assertTrue("The seed's listener may keep music offline", phone.account.canKeepOffline)
        val album = phone.kima.api.album(phone.kima.api.albums(limit = 1, offset = 0).albums.first().id).toAlbumDetail()
        assertTrue("An album with tracks: ${album.album.title}", album.tracks.isNotEmpty())

        assertEquals(SaveResult.Saved, phone.offline.saveAlbum(album))
        assertEquals(QueueResult.Finished, phone.downloader.runQueue())
        // The app reads what is saved from a list that follows the database; it is a moment behind it.
        withTimeout(10_000) { phone.offline.trackStates.first { states -> album.tracks.all { states[it.id] == SavedState.DONE } } }

        for (track in album.tracks) {
            assertEquals(track.title, SavedState.DONE, phone.db.tracks().get(track.id)?.state)
            val file = requireNotNull(phone.offline.localFile(track.id)) { "No file for ${track.title}" }
            assertArrayEquals(track.title, original(phone.kima, track.id), file.readBytes())
        }
        assertEquals(album.tracks.map { it.id }, phone.offline.tracksOf(GroupKind.ALBUM.key(album.album.id)).map { it.id })

        // Nothing changed on the server, so comparing with it leaves everything as it is.
        phone.sync.run()
        assertEquals(album.tracks.size, phone.offline.downloadedTracks().size)

        // Removing it gives the space back.
        phone.offline.remove(GroupKind.ALBUM.key(album.album.id))
        withTimeout(10_000) { phone.offline.trackStates.first { it.isEmpty() } }
        assertNull(phone.offline.localFile(album.tracks.first().id))
        assertEquals(0, phone.files.bytesUsed())
    }

    @Test
    fun `a download that is cut off goes on where it stopped, and the file is whole`() = runBlocking {
        val phone = phone()
        val track = phone.kima.api.album(phone.kima.api.albums(limit = 1, offset = 0).albums.first().id).toAlbumDetail().tracks.first()
        val whole = original(phone.kima, track.id)
        assertTrue("A file large enough to cut: ${whole.size} bytes", whole.size > DROP_AFTER * 2)
        synchronized(audioRequests) { audioRequests.clear() }

        drops.set(1)
        assertEquals(SaveResult.Saved, phone.offline.saveTrack(track))
        assertEquals(QueueResult.Finished, phone.downloader.runQueue())

        // The second request asked for the rest only, and the real server gave exactly that.
        assertEquals(listOf(null, "bytes=$DROP_AFTER-"), synchronized(audioRequests) { audioRequests.toList() })
        withTimeout(10_000) { phone.offline.trackStates.first { it[track.id] == SavedState.DONE } }
        assertArrayEquals(whole, phone.offline.localFile(track.id)!!.readBytes())
    }

    @Test
    fun `a play and a like from a time without connection arrive later, the play at the hour it happened and only once`() = runBlocking {
        val token = webSignIn()
        val phone = phone(token)
        val track = phone.kima.api.album(phone.kima.api.albums(limit = 1, offset = 0).albums.first().id).toAlbumDetail().tracks.first()
        // Each run its own moment, so a server used for many runs does not hold this play already.
        val heard = (System.currentTimeMillis() - 20 * 3_600_000L) / 1000 * 1000
        fun playsThen() = webCall("GET", "/api/plays?limit=200", token).json.jsonArray
            .count { it.jsonObject.getValue("trackId").jsonPrimitive.content == track.id && Instant.parse(it.jsonObject.getValue("playedAt").jsonPrimitive.content).toEpochMilli() == heard }

        val wasLiked = track.id in phone.kima.api.likedIds().ids
        phone.outbox.playLater(track.id, seconds = track.durationSeconds.coerceAtLeast(60), atMillis = heard)
        phone.outbox.likeLater(track.id, liked = !wasLiked)
        assertEquals(2, phone.outbox.size.first())
        assertEquals(0, playsThen())

        assertTrue(phone.outbox.flush() is Outcome.Ok)
        assertEquals(0, phone.outbox.size.first())
        assertEquals("The play is in the history at the time it happened", 1, playsThen())
        assertEquals(!wasLiked, track.id in phone.kima.api.likedIds().ids)

        // Told a second time (the answer to the first was lost on the way), it is not counted again.
        phone.outbox.playLater(track.id, seconds = track.durationSeconds.coerceAtLeast(60), atMillis = heard)
        phone.outbox.likeLater(track.id, liked = wasLiked)
        assertTrue(phone.outbox.flush() is Outcome.Ok)
        assertEquals(0, phone.outbox.size.first())
        assertEquals(1, playsThen())
        assertEquals(wasLiked, track.id in phone.kima.api.likedIds().ids)
    }

    @Test
    fun `the library has a mark that stays the same while nothing changes`() = runBlocking {
        val kima = connection(linkedDevice().apiKey)
        val first = kima.api.libraryRevision().revision
        assertTrue("A mark: $first", first.isNotBlank())
        assertEquals(first, kima.api.libraryRevision().revision)
    }

    @Test
    fun `the device of an administrator listens as that person, and administers nothing`() = runBlocking {
        val token = webSignIn(RealServerTest.ADMIN, RealServerTest.ADMIN_PASSWORD)
        val kima = connection(linkedDevice(token).apiKey)
        assertEquals(RealServerTest.ADMIN, kima.api.bootstrap().toAccount().username)

        val users = kima.http.newCall(Request.Builder().url(address.resolve("api/auth/users")).build()).execute().use { Answer(it.code, it.body.string()) }
        assertEquals(users.text, 403, users.status)
        assertEquals("APP_KEY_NOT_ADMIN", users.field("code"))
        // The same person in the web app is let in, so it is the key that is held back and not the account.
        assertEquals(200, webCall("GET", "/api/auth/users", token).status)
    }

    private companion object {
        const val DROP_AFTER = 3_000L
        val JSON = "application/json".toMediaType()
    }
}
