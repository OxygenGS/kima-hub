package io.github.oxygengs.kimahub.core.integration

import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.DeviceLinker
import io.github.oxygengs.kimahub.core.auth.LinkResult
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.auth.PasswordResult
import io.github.oxygengs.kimahub.core.auth.PasswordSignIn
import io.github.oxygengs.kimahub.core.contract.AddTracksRequest
import io.github.oxygengs.kimahub.core.contract.Bodies
import io.github.oxygengs.kimahub.core.contract.CreatePlaylistRequest
import io.github.oxygengs.kimahub.core.contract.FlowRequest
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.contract.PlayRequest
import io.github.oxygengs.kimahub.core.contract.UpdatePlaylistRequest
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.ProbeResult
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import java.io.File
import java.nio.ByteBuffer
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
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
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/**
 * The app's own code against a real Kima: the throwaway server of `apps/testing`, prepared by its seed.
 * Skipped unless that server's address is given:
 *
 *     ./gradlew :core:testDebugUnitTest -PkimaTestServer=http://127.0.0.1:3140
 *
 * What a person does in the web app (ask for a link code, approve, deny, remove a device) is done here
 * through the same routes the web app calls.
 */
class RealServerTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val base: String? = System.getProperty("kima.test.server")?.trim()?.trimEnd('/')?.takeIf { it.isNotEmpty() }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val web = OkHttpClient()
    private val connections = testConnections()
    private val created = mutableListOf<Credentials>()

    private val address: ServerAddress get() = requireNotNull(ServerAddress.stored(base!!)) { "Not a server address: $base" }
    private fun connection(key: String? = null): ServerConnection = connections.open(address, key = key?.let { value -> { value } })

    @Before
    fun onlyWithAServer() = assumeTrue("No test server given (-PkimaTestServer=…)", base != null)

    @After
    fun tearDown() {
        // Keys made here are taken away again, so a server used for many runs does not fill up with devices.
        runBlocking { created.forEach { key -> attempt { connection(key.apiKey).api.removeCurrentKey() } } }
        scope.cancel()
    }

    // --- The web app's side -------------------------------------------------------------------

    private class Answer(val status: Int, val text: String) {
        val json: JsonElement get() = KimaJson.parseToJsonElement(text)
        fun field(name: String): String = json.jsonObject.getValue(name).jsonPrimitive.content
    }

    private fun webCall(method: String, path: String, token: String? = null, body: String? = null): Answer {
        val request = Request.Builder().url("$base$path")
            .method(method, body?.toRequestBody("application/json".toMediaType()) ?: if (method == "POST") "".toRequestBody() else null)
            .apply { if (token != null) header("Authorization", "Bearer $token") }
            .build()
        return web.newCall(request).execute().use { Answer(it.code, it.body.string()) }
    }

    private fun webSignIn(username: String = LISTENER, password: String = LISTENER_PASSWORD, factor: String? = null): String {
        val body = """{"username":"$username","password":"$password"${if (factor != null) ""","token":"$factor"""" else ""}}"""
        val answer = webCall("POST", "/api/auth/login", body = body)
        assertEquals("Signing in to the web app as $username: ${answer.text}", 200, answer.status)
        return answer.field("token")
    }

    private fun newLinkCode(token: String): String = webCall("POST", "/api/device-link/generate", token).also { assertEquals(it.text, 200, it.status) }.field("code")

    /** Waits until the link page shows a device waiting on [code], and gives what the page shows of it. */
    private suspend fun waitingDevice(token: String, code: String): JsonObject = withTimeout(20_000) {
        while (true) {
            val status = webCall("GET", "/api/device-link/status/$code", token).json.jsonObject
            if (status["status"]?.jsonPrimitive?.content == "waiting") return@withTimeout status
            delay(100)
        }
        @Suppress("UNREACHABLE_CODE")
        error("unreachable")
    }

    private fun devices(token: String): List<JsonObject> = webCall("GET", "/api/device-link/devices", token).json.jsonArray.map { it.jsonObject }

    private suspend fun link(code: String, name: String = DEVICE, patienceMillis: Long = 60_000): LinkResult =
        DeviceLinker().link(connection(), code, name, pairingNumber = "4821", patienceMillis = patienceMillis)
            .also { if (it is LinkResult.Linked) created += it.credentials }

    /** A device linked the way the app does it, approved the way a person does it. */
    private fun linkedDevice(token: String = webSignIn(), name: String = DEVICE): Credentials = runBlocking {
        val code = newLinkCode(token)
        val linking = scope.async { link(code, name) }
        waitingDevice(token, code)
        assertEquals(200, webCall("POST", "/api/device-link/approve/$code", token).status)
        (linking.await() as LinkResult.Linked).credentials
    }

    // --- First start ----------------------------------------------------------------------------

    @Test
    fun `the server is found and is one this app can work with`() = runBlocking {
        val found = ServerProbe(connections).check(address, pin = null)
        assertTrue("Found: $found", found is ProbeResult.Found)
    }

    @Test
    fun `a device is linked once the owner approves it, and then has a key of its own`() = runBlocking {
        val token = webSignIn()
        val code = newLinkCode(token)
        val linking = scope.async { link(code) }

        val shown = waitingDevice(token, code)
        assertEquals("The page names the device that is waiting", DEVICE, shown.getValue("deviceName").jsonPrimitive.content)
        assertEquals("and shows the number the device shows", "4821", shown.getValue("pairingNumber").jsonPrimitive.content)
        assertEquals(200, webCall("POST", "/api/device-link/approve/$code", token).status)

        val linked = linking.await()
        assertTrue("Linked: $linked", linked is LinkResult.Linked)
        val credentials = (linked as LinkResult.Linked).credentials
        assertEquals(LISTENER, credentials.username)
        assertNotNull(credentials.apiKeyId)

        val account = connection(credentials.apiKey).api.bootstrap()
        assertEquals(LISTENER, account.user.username)
        assertEquals("The key is named after the device", DEVICE, account.apiKey?.name)
        assertEquals(credentials.apiKeyId, account.apiKey?.id)
        assertFalse(account.permissions.admin)
        assertTrue("The device is in the owner's list", devices(token).any { it["id"]?.jsonPrimitive?.content == credentials.apiKeyId })

        assertEquals("A code works once", LinkResult.CodeSpent, link(code))
    }

    @Test
    fun `a denied device gets nothing`() = runBlocking {
        val token = webSignIn()
        val before = devices(token).size
        val code = newLinkCode(token)
        val linking = scope.async { link(code) }
        waitingDevice(token, code)
        assertEquals(200, webCall("POST", "/api/device-link/deny/$code", token).status)
        assertEquals(LinkResult.Denied, linking.await())
        assertEquals("No key was made", before, devices(token).size)
    }

    @Test
    fun `a code that does not exist is said to be wrong`() = runBlocking {
        assertEquals(LinkResult.WrongCode, link("ZZZZZ2"))
    }

    @Test
    fun `a second device on the same code is turned away while the first waits`() = runBlocking {
        val token = webSignIn()
        val code = newLinkCode(token)
        val first = scope.async { link(code) }
        waitingDevice(token, code)
        assertEquals(LinkResult.Busy, link(code, name = "Someone else's phone"))
        assertEquals(200, webCall("POST", "/api/device-link/deny/$code", token).status)
        assertEquals(LinkResult.Denied, first.await())
    }

    @Test
    fun `when nobody answers, the wait ends and no key exists`() = runBlocking {
        val token = webSignIn()
        val before = devices(token).size
        val code = newLinkCode(token)
        // The server ends a wait after about 45 seconds, and the HTTP client asks once more by itself when
        // it is told "request timeout"; with no patience left the app stops after that (about 90 seconds).
        assertEquals(LinkResult.NoAnswer, link(code, patienceMillis = 0))
        assertEquals(before, devices(token).size)
    }

    @Test
    fun `the password is the fallback, and buys a key without being kept`() = runBlocking {
        val signIn = PasswordSignIn()
        assertEquals(PasswordResult.WrongPassword, signIn.signIn(connection(), LISTENER, "not the password", null, DEVICE))

        val result = signIn.signIn(connection(), LISTENER, LISTENER_PASSWORD, null, DEVICE)
        assertTrue("Signed in: $result", result is PasswordResult.SignedIn)
        val credentials = (result as PasswordResult.SignedIn).credentials.also { created += it }
        assertFalse("What is stored has no password in it", credentials.toString().contains(LISTENER_PASSWORD))
        assertEquals(DEVICE, connection(credentials.apiKey).api.bootstrap().apiKey?.name)
    }

    @Test
    fun `an account with two-factor is asked for its code`() = runBlocking {
        // A fresh account, so that the accounts other tests use stay as they are.
        val admin = webSignIn(ADMIN, ADMIN_PASSWORD)
        val name = "two-factor-" + ByteArray(4).also(SecureRandom()::nextBytes).joinToString("") { "%02x".format(it) }
        val password = "kima-test-two-factor-only"
        assertTrue(webCall("POST", "/api/auth/create-user", admin, """{"username":"$name","password":"$password","role":"user"}""").status in 200..201)
        val token = webSignIn(name, password)
        val secret = webCall("POST", "/api/auth/2fa/setup", token).field("secret")
        val enabled = webCall("POST", "/api/auth/2fa/enable", token, """{"secret":"$secret","token":"${totp(secret)}"}""")
        assertEquals(enabled.text, 200, enabled.status)

        val signIn = PasswordSignIn()
        assertEquals(PasswordResult.NeedsSecondFactor, signIn.signIn(connection(), name, password, null, DEVICE))
        assertEquals(PasswordResult.WrongSecondFactor, signIn.signIn(connection(), name, password, "000000", DEVICE))
        val result = signIn.signIn(connection(), name, password, totp(secret), DEVICE)
        assertTrue("Signed in with the code: $result", result is PasswordResult.SignedIn)
        val credentials = (result as PasswordResult.SignedIn).credentials.also { created += it }
        assertEquals(name, connection(credentials.apiKey).api.bootstrap().user.username)
    }

    // --- Browsing and playing ---------------------------------------------------------------------

    @Test
    fun `every route the app uses answers in the shape the app reads`() = runBlocking {
        val token = webSignIn()
        val device = linkedDevice(token)
        val kima = connection(device.apiKey)
        val api = kima.api

        val artists = api.artists(limit = 50, offset = 0)
        assertEquals(2, artists.total)
        val artist = api.artistOverview(artists.artists.first().id)
        assertEquals(artists.artists.first().name, artist.name)

        val albums = api.albums(limit = 2, offset = 0)
        assertEquals(3, albums.total)
        assertEquals("A page is as long as was asked", 2, albums.albums.size)
        assertEquals(1, api.albums(limit = 2, offset = 2).albums.size)
        val album = api.album(albums.albums.first().id)
        assertTrue("An album comes with its tracks", album.tracks.isNotEmpty())

        val tracks = api.tracks(limit = 100, offset = 0)
        assertEquals(8, tracks.total)
        assertEquals(8, tracks.tracks.size)
        val track = tracks.tracks.first()
        val loudness = api.loudness(tracks.tracks.take(3).joinToString(",") { it.id })
        assertEquals(tracks.tracks.take(3).map { it.id }.toSet(), loudness.tracks.map { it.id }.toSet())

        // A playlist made in the web app shows up in the app, with its tracks in order.
        val playlistId = webCall("POST", "/api/playlists", token, """{"name":"From the web app","isPublic":false}""").field("id")
        try {
            val wanted = tracks.tracks.take(3).map { it.id }
            assertEquals(200, webCall("POST", "/api/playlists/$playlistId/items", token, """{"trackIds":[${wanted.joinToString(",") { "\"$it\"" }}]}""").status)
            assertTrue(api.playlists().any { it.id == playlistId && it.name == "From the web app" })
            assertEquals(wanted, api.playlist(playlistId).items.mapNotNull { it.track?.id })
        } finally {
            webCall("DELETE", "/api/playlists/$playlistId", token)
        }

        // Counted, or recognised as a listen the server already has: it does not count the same track twice
        // within that track's own length, which happens when these tests are run again at once.
        val play = api.reportPlay(PlayRequest(track.id, secondsListened = 60))
        assertTrue("A play that was long enough is taken as a listen: $play", play.recorded || play.reason == "duplicate")
        assertTrue(api.prewarm(track.id, Quality.Low.wire).ok)

        val cover = tracks.tracks.firstNotNullOf { it.album?.coverArt }
        kima.http.newCall(Request.Builder().url(kima.coverUrl(cover, 300)).build()).execute().use { picture ->
            assertEquals(200, picture.code)
            assertTrue("A picture: ${picture.header("Content-Type")}", picture.header("Content-Type").orEmpty().startsWith("image/"))
            assertTrue(picture.body.bytes().isNotEmpty())
        }
    }

    @Test
    fun `a track is streamed whole, in part, and from any point`() = runBlocking {
        val kima = connection(linkedDevice().apiKey)
        val track = kima.api.tracks(limit = 1, offset = 0).tracks.single()
        fun fetch(quality: Quality, range: String? = null) = kima.http
            .newCall(Request.Builder().url(kima.streamUrl(track.id, quality)).apply { if (range != null) header("Range", range) }.build())
            .execute().use { Triple(it.code, it.body.bytes(), it.header("Content-Range")) }

        val (status, whole, _) = fetch(Quality.Original)
        assertEquals(200, status)
        assertTrue("The whole file: ${whole.size} bytes", whole.size > 4_000)

        // The player asks for a part when it seeks; the part is exactly that part of the file.
        val (partStatus, part, contentRange) = fetch(Quality.Original, "bytes=1000-2999")
        assertEquals(206, partStatus)
        assertEquals("bytes 1000-2999/${whole.size}", contentRange)
        assertArrayEquals(whole.copyOfRange(1000, 3000), part)

        val (tailStatus, tail, _) = fetch(Quality.Original, "bytes=${whole.size - 500}-")
        assertEquals(206, tailStatus)
        assertArrayEquals(whole.copyOfRange(whole.size - 500, whole.size), tail)

        // A converted copy can be read and sought in the same way.
        val (lowStatus, low, _) = fetch(Quality.Low)
        assertEquals(200, lowStatus)
        assertTrue(low.isNotEmpty())
        val (lowPartStatus, lowPart, _) = fetch(Quality.Low, "bytes=100-299")
        assertEquals(206, lowPartStatus)
        assertArrayEquals(low.copyOfRange(100, 300), lowPart)
    }

    // --- Contract level 2 ------------------------------------------------------------------------

    /** A call an OpenSubsonic client such as Symfonium makes, signed in with the device's key. */
    private fun subsonic(method: String, key: String, parameters: String = ""): JsonObject {
        val answer = web.newCall(Request.Builder().url("$base/rest/$method.view?apiKey=$key&c=integration&v=1.16.1&f=json$parameters").build()).execute().use { it.body.string() }
        val response = KimaJson.parseToJsonElement(answer).jsonObject.getValue("subsonic-response").jsonObject
        assertEquals("Subsonic $method: $answer", "ok", response.getValue("status").jsonPrimitive.content)
        return response
    }

    private fun starred(key: String): Set<String> =
        subsonic("getStarred2", key).getValue("starred2").jsonObject["song"]?.jsonArray.orEmpty().map { it.jsonObject.getValue("id").jsonPrimitive.content }.toSet()

    @Test
    fun `a like set in the app is a star in Subsonic, and a star set there is a like here`() = runBlocking {
        val device = linkedDevice()
        val api = connection(device.apiKey).api
        val (first, second) = api.tracks(limit = 2, offset = 0).tracks.map { it.id }
        // Left over from an earlier run on the same server.
        listOf(first, second).forEach { api.unlike(it) }
        try {
            assertTrue(api.like(first).liked)
            assertTrue("Liked in the app, starred for Subsonic", first in starred(device.apiKey))
            assertFalse(second in starred(device.apiKey))

            subsonic("star", device.apiKey, "&id=$second")
            assertTrue("Starred there, liked here", api.likedIds().ids.containsAll(listOf(first, second)))
            assertTrue("The list of liked tracks has both", api.liked(limit = 100, offset = 0).tracks.map { it.id }.containsAll(listOf(first, second)))

            subsonic("unstar", device.apiKey, "&id=$first")
            assertFalse("Unstarred there, no longer liked here", first in api.likedIds().ids)
            assertFalse(api.unlike(second).liked)
            assertFalse(second in starred(device.apiKey))
        } finally {
            listOf(first, second).forEach { runCatching { api.unlike(it) } }
        }
    }

    @Test
    fun `a playlist is made, filled, rearranged, renamed and deleted from the app, and the web app sees each step`() = runBlocking {
        val token = webSignIn()
        val api = connection(linkedDevice(token).apiKey).api
        val tracks = api.tracks(limit = 4, offset = 0).tracks.map { it.id }
        val made = api.createPlaylist(CreatePlaylistRequest("From the app"))
        try {
            fun onTheWeb() = webCall("GET", "/api/playlists/${made.id}", token).json.jsonObject
            fun order() = onTheWeb().getValue("items").jsonArray.map { it.jsonObject.getValue("trackId").jsonPrimitive.content }

            assertEquals(3, api.addToPlaylist(made.id, AddTracksRequest(tracks.take(3))).added)
            assertEquals(tracks.take(3), order())
            val again = api.addToPlaylist(made.id, AddTracksRequest(listOf(tracks[0])))
            assertEquals("A track that is in the playlist is not added twice", 0, again.added)

            // The last entry is put first, then right after what was first.
            val items = api.playlist(made.id).items
            assertTrue(api.movePlaylistItem(made.id, items[2].id, Bodies.moveItem(null)).success)
            assertEquals(listOf(tracks[2], tracks[0], tracks[1]), order())
            assertTrue(api.movePlaylistItem(made.id, items[2].id, Bodies.moveItem(items[0].id)).success)
            assertEquals(listOf(tracks[0], tracks[2], tracks[1]), order())

            assertEquals(1, api.removeFromPlaylist(made.id, tracks[2]).removed)
            assertEquals(listOf(tracks[0], tracks[1]), order())

            assertEquals("Renamed in the app", api.updatePlaylist(made.id, UpdatePlaylistRequest(name = "Renamed in the app")).name)
            assertEquals("Renamed in the app", onTheWeb().getValue("name").jsonPrimitive.content)
        } finally {
            api.deletePlaylist(made.id)
        }
        assertEquals(404, webCall("GET", "/api/playlists/${made.id}", token).status)
    }

    @Test
    fun `search, the home screen, stations and mixes answer in the shape the app reads`() = runBlocking {
        val api = connection(linkedDevice().apiKey).api
        val track = api.tracks(limit = 1, offset = 0).tracks.single()
        val artistName = track.album?.artist?.name.orEmpty()

        val found = api.search(artistName.take(4))
        assertTrue("An artist is found by the start of its name: $found", found.artists.any { it.name == artistName })
        assertTrue("With the artist's albums", found.albums.isNotEmpty())
        val word = track.title.substringBefore(' ')
        assertTrue("A track is found by a word of its title", api.search(word).tracks.any { it.id == track.id })
        assertTrue(api.search("zzzz-nothing-is-called-this").let { it.artists.isEmpty() && it.albums.isEmpty() && it.tracks.isEmpty() })

        assertTrue(api.recentlyAdded(10).artists.isNotEmpty())
        api.recentlyListened(10)
        api.genres()
        api.decades()
        val station = api.radio("all", null, 50)
        assertTrue("A station of the whole library has tracks, each with its artist", station.tracks.isNotEmpty() && station.tracks.all { it.artist != null })
        assertTrue(api.radio("artist", track.album?.artist?.id, 50).tracks.all { it.artist?.name == artistName })

        assertEquals(setOf("happy", "sad", "chill", "aggressive", "party"), api.moods().map { it.id }.toSet())
        api.mixes().firstOrNull()?.let { first -> assertEquals(first.id, api.mix(first.id).id) }

        // The account's language, for the web app and every device; null hands it back to each device.
        assertEquals("nl", api.setLanguage(Bodies.language("nl")).language)
        assertEquals("nl", api.bootstrap().settings.language)
        assertEquals(null, api.setLanguage(Bodies.language(null)).language)

        // What needs analysed tracks answers either with tracks or with a plain "not here": never with something unreadable.
        listOf<suspend () -> Any>({ api.similar(track.id, 10) }, { api.flow(FlowRequest(seedTrackId = track.id, limit = 10)) }, { api.lyrics(track.id) }).forEach { call ->
            val answer = attempt { call() }
            assertTrue("$answer", answer is Outcome.Ok || (answer as Outcome.Failed).failure is Failure.Http)
        }
    }

    // --- Rights and endings ------------------------------------------------------------------------

    @Test
    fun `a device has the rights of its owner, no more`() = runBlocking {
        val kima = connection(linkedDevice().apiKey)
        val users = kima.http.newCall(Request.Builder().url(address.resolve("api/auth/users")).build()).execute().use { it.code }
        assertTrue("A listener's device is not let into the administration: $users", users == 401 || users == 403)
    }

    @Test
    fun `a request without a key or with a made-up one is refused`() = runBlocking {
        val nobody = attempt { connection().api.tracks(limit = 1, offset = 0) }
        assertEquals(401, ((nobody as Outcome.Failed).failure as Failure.Http).status)
        val stranger = attempt { connection("kima_" + "0".repeat(48)).api.tracks(limit = 1, offset = 0) }
        assertEquals(401, ((stranger as Outcome.Failed).failure as Failure.Http).status)
    }

    private val box = MemorySecretBox()
    private fun store() = CredentialStore(File(folder.root, "link.bin"), box)
    private fun sessions() = SessionRepository(store(), connections, { emptySet() }, scope)

    @Test
    fun `a device removed in the web app is back at the first screen, with nothing kept`() = runBlocking {
        val token = webSignIn()
        val device = linkedDevice(token)
        val sessions = sessions().apply { start() }
        sessions.adopt(device)
        val session = sessions.current!!
        assertEquals(8, session.connection.api.tracks(limit = 1, offset = 0).total)

        assertEquals(200, webCall("DELETE", "/api/device-link/devices/${device.apiKeyId}", token).status)
        val refused = attempt { session.connection.api.tracks(limit = 1, offset = 0) }
        assertEquals(401, ((refused as Outcome.Failed).failure as Failure.Http).status)

        val ended = withTimeout(10_000) { sessions.state.first { it is SessionState.SignedOut } as SessionState.SignedOut }
        assertEquals(SessionState.Reason.Revoked, ended.why)
        assertEquals(null, sessions.current)
        assertEquals("The key is gone from the phone's storage", null, store().read().credentials)
    }

    @Test
    fun `signing out takes the key away from the server too`() = runBlocking {
        val token = webSignIn()
        val device = linkedDevice(token)
        val sessions = sessions().apply { start() }
        sessions.adopt(device)
        assertEquals("The key is kept, sealed, while the phone is linked", device, store().read().credentials)
        sessions.signOut()
        assertTrue(sessions.state.value is SessionState.SignedOut)
        assertEquals(null, store().read().credentials)
        assertFalse("The server no longer lists the device", devices(token).any { it["id"]?.jsonPrimitive?.content == device.apiKeyId })
        val after = attempt { connection(device.apiKey).api.bootstrap() }
        assertEquals(401, ((after as Outcome.Failed).failure as Failure.Http).status)
    }

    internal companion object {
        // The public test accounts of apps/testing/seed.mjs. They exist on throwaway servers only.
        const val ADMIN = "test-admin"
        const val ADMIN_PASSWORD = "kima-test-admin-only"
        const val LISTENER = "test-listener"
        const val LISTENER_PASSWORD = "kima-test-listener-only"
        const val DEVICE = "Integration phone"

        /** The six digits an authenticator app shows for [secret] right now. */
        fun totp(secret: String, atMillis: Long = System.currentTimeMillis()): String {
            val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
            val bits = secret.trimEnd('=').uppercase().map { alphabet.indexOf(it).toString(2).padStart(5, '0') }.joinToString("")
            val key = ByteArray(bits.length / 8) { bits.substring(it * 8, it * 8 + 8).toInt(2).toByte() }
            val hash = Mac.getInstance("HmacSHA1").apply { init(SecretKeySpec(key, "HmacSHA1")) }.doFinal(ByteBuffer.allocate(8).putLong(atMillis / 30_000).array())
            val at = hash.last().toInt() and 0x0f
            val number = ByteBuffer.wrap(hash, at, 4).int and 0x7fffffff
            return "%06d".format(number % 1_000_000)
        }
    }
}
