package io.github.oxygengs.kimahub.core.integration

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.DeviceLinker
import io.github.oxygengs.kimahub.core.auth.LinkResult
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.contract.toAccount
import io.github.oxygengs.kimahub.core.contract.toBookshelf
import io.github.oxygengs.kimahub.core.data.Audiobooks
import io.github.oxygengs.kimahub.core.data.Discovery
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Notifications
import io.github.oxygengs.kimahub.core.data.Podcasts
import io.github.oxygengs.kimahub.core.data.Vibe
import io.github.oxygengs.kimahub.core.data.VibeProblem
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Release
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.model.SpokenPlace
import io.github.oxygengs.kimahub.core.net.AppContract
import io.github.oxygengs.kimahub.core.net.EventStream
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.offline.OfflineDb
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.last
import kotlinx.coroutines.launch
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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * What contract level 4 added, against a real Kima: notifications there and back, the routes of
 * podcasts, audiobooks, vibe search, Discover Weekly and Release Radar in the shape this app reads, and
 * what the account says the server offers. Skipped unless the throwaway server of `apps/testing` is
 * named, as for [RealServerTest]:
 *
 *     ./gradlew :core:testDebugUnitTest -PkimaTestServer=http://127.0.0.1:3140
 *
 * That server follows no podcast and has no Audiobookshelf, no analyser and no Lidarr behind it, so the
 * lists are read empty and the features that need those are read as not there. Playing an episode or a
 * book from a real server is not covered here.
 */
@RunWith(RobolectricTestRunner::class)
class RealServerListeningTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val base: String? = System.getProperty("kima.test.server")?.trim()?.trimEnd('/')?.takeIf { it.isNotEmpty() }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val web = OkHttpClient()
    private val connections = testConnections()
    private val created = mutableListOf<Credentials>()
    private val made = mutableListOf<String>()
    private var webToken: String? = null
    private val cache by lazy { Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LibraryCache::class.java).allowMainThreadQueries().build() }
    private val db by lazy { Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), OfflineDb::class.java).allowMainThreadQueries().build() }

    private val address: ServerAddress get() = requireNotNull(ServerAddress.stored(base!!)) { "Not a server address: $base" }
    private fun connection(key: String? = null): ServerConnection = connections.open(address, key = key?.let { value -> { value } })

    @Before
    fun onlyWithAServer() = assumeTrue("No test server given (-PkimaTestServer=…)", base != null)

    @After
    fun tearDown() {
        // What this test put on the account's list leaves it again.
        webToken?.let { token -> made.forEach { id -> runCatching { webCall("POST", "/api/notifications/$id/clear", token) } } }
        runBlocking { created.forEach { key -> attempt { connection(key.apiKey).api.removeCurrentKey() } } }
        scope.cancel()
        if (base != null) {
            cache.close()
            db.close()
        }
    }

    // --- The web app's side ---------------------------------------------------------------------------

    private class Answer(val status: Int, val text: String) {
        val json: JsonElement get() = KimaJson.parseToJsonElement(text)
        fun field(name: String): String = json.jsonObject.getValue(name).jsonPrimitive.content
    }

    private fun webCall(method: String, path: String, token: String? = null, body: String? = null): Answer {
        val request = Request.Builder().url("$base$path")
            .method(method, if (method == "POST") (body ?: "").toRequestBody(if (body != null) JSON else null) else null)
            .apply { if (token != null) header("Authorization", "Bearer $token") }
            .build()
        return web.newCall(request).execute().use { Answer(it.code, it.body.string()) }
    }

    private fun webSignIn(): String = webCall("POST", "/api/auth/login", body = """{"username":"${RealServerTest.LISTENER}","password":"${RealServerTest.LISTENER_PASSWORD}"}""")
        .also { assertEquals("Signing in to the web app: ${it.text}", 200, it.status) }.field("token").also { webToken = it }

    /** A device linked the way the app does it, approved the way a person does it. */
    private fun linkedDevice(token: String): Credentials = runBlocking {
        val code = webCall("POST", "/api/device-link/generate", token).also { assertEquals(it.text, 200, it.status) }.field("code")
        val linking = scope.async { DeviceLinker().link(connection(), code, "Listening test phone", pairingNumber = "4821", patienceMillis = 60_000) }
        withTimeout(20_000) {
            while (webCall("GET", "/api/device-link/status/$code", token).json.jsonObject["status"]?.jsonPrimitive?.content != "waiting") delay(100)
        }
        assertEquals(200, webCall("POST", "/api/device-link/approve/$code", token).status)
        (linking.await() as LinkResult.Linked).credentials.also { created += it }
    }

    /** Something the server tells the account, made the only way a client can make one. The answer is its id. */
    private fun notify(token: String, title: String, type: String = "system"): String =
        webCall("POST", "/api/notifications", token, """{"type":"$type","title":"$title","message":"Made by a test"}""")
            .also { assertEquals(it.text, 201, it.status) }.field("id").also { made += it }

    private fun onTheWeb(token: String): List<JsonObject> = webCall("GET", "/api/notifications", token).json.jsonArray.map { it.jsonObject }

    private fun unique(what: String) = "$what ${UUID.randomUUID().toString().take(8)}"

    private fun marker(name: String) = PreferenceDataStoreFactory.create(scope = scope) { File(folder.root, "$name.preferences_pb") }

    // --- What the server offers ------------------------------------------------------------------------

    @Test
    fun `the account says what a server of level 4 offers`() = runBlocking {
        val token = webSignIn()
        val kima = connection(linkedDevice(token).apiKey)

        val account: Account = kima.api.bootstrap().toAccount()

        assertTrue("The test server is of this app's level: ${account.apiLevel}", account.apiLevel >= AppContract.API_LEVEL)
        assertEquals(4, AppContract.API_LEVEL)
        assertTrue("Notifications and podcasts are part of every server of this level", account.supportsNotifications && account.supportsPodcasts && account.supportsSpoken)
        assertTrue(account.canKeepEpisodes)
        // Nothing stands behind these on the throwaway server, and the account says so beforehand.
        assertFalse("No Audiobookshelf", account.supportsAudiobooks)
        assertFalse("No analyser", account.supportsVibeSearch)
        assertFalse("No Lidarr", account.supportsReleaseRadar)
        assertFalse("A listener may not request albums", account.canRequestReleases)
        assertTrue(account.supportsDiscover)
    }

    // --- Notifications ---------------------------------------------------------------------------------

    @Test
    fun `a notification is listed, read and dismissed from the app, and the web app sees each step`() = runBlocking {
        val token = webSignIn()
        val kima = connection(linkedDevice(token).apiKey)
        val notifications = Notifications({ kima.api }, marker("notifications"))
        val title = unique("Round trip")
        val other = unique("Stays unread")
        val id = notify(token, title, type = "error")
        notify(token, other)

        assertTrue(notifications.refresh() is Outcome.Ok)
        val listed = notifications.list.value!!.first { it.id == id }
        assertEquals(listOf(title, "error", "Made by a test", false), listOf(listed.title, listed.type, listed.message, listed.read))
        assertNotNull(listed.createdAt)
        val unread = notifications.unread.value
        assertTrue(unread >= 2)
        assertEquals("The count the server gives is the count of the list", unread, (notifications.refreshUnread() as Outcome.Ok).value)

        assertTrue(notifications.markRead(id) is Outcome.Ok)
        assertEquals(unread - 1, notifications.unread.value)
        assertEquals("true", onTheWeb(token).first { it.getValue("id").jsonPrimitive.content == id }.getValue("read").jsonPrimitive.content)
        assertEquals(unread - 1, (notifications.refreshUnread() as Outcome.Ok).value)

        assertTrue(notifications.clear(id) is Outcome.Ok)
        assertTrue("Dismissed here is gone on the web", onTheWeb(token).none { it.getValue("id").jsonPrimitive.content == id })
        assertTrue(notifications.list.value!!.none { it.id == id })
        assertTrue("The other one is untouched", onTheWeb(token).any { it.getValue("title").jsonPrimitive.content == other })
    }

    @Test
    fun `the check in the background tells a new notification once, and the event stream brings it to an open list`() = runBlocking {
        val token = webSignIn()
        val kima = connection(linkedDevice(token).apiKey)
        val notifications = Notifications({ kima.api }, marker("background"))
        assertEquals("The first check announces nothing", emptyList<Any>(), (notifications.newSinceLastTold() as Outcome.Ok).value)

        val title = unique("While away")
        val id = notify(token, title)
        val told = (notifications.newSinceLastTold() as Outcome.Ok).value
        assertEquals(listOf(id to title), told.map { it.id to it.title })
        assertEquals("Told once", emptyList<Any>(), (notifications.newSinceLastTold() as Outcome.Ok).value)

        // With the screens open: the stream says something arrived, and the list is read again.
        val following = scope.launch { notifications.follow(EventStream(kima).events()) }
        withTimeout(20_000) { notifications.list.first { it != null } }
        val live = unique("While watching")
        val liveId = notify(token, live)
        withTimeout(20_000) { notifications.list.first { list -> list.orEmpty().any { it.id == liveId } } }
        // Read on the web: the stream says so, and the list here follows.
        assertEquals(200, webCall("POST", "/api/notifications/$liveId/read", token).status)
        withTimeout(20_000) { notifications.list.first { list -> list.orEmpty().any { it.id == liveId && it.read } } }
        following.cancel()

        assertEquals("What was seen in the open list is not announced afterwards", emptyList<Any>(), (notifications.newSinceLastTold() as Outcome.Ok).value)
    }

    // --- Vibe, Discover Weekly, Release Radar ------------------------------------------------------------

    @Test
    fun `vibe search answers with tracks, or says that the analyser is not there`() = runBlocking {
        val kima = connection(linkedDevice(webSignIn()).apiKey)

        when (val answer = Vibe { kima.api }.search("slow piano at night", limit = 5)) {
            is Outcome.Ok -> assertTrue(answer.value.size <= 5)
            is Outcome.Failed -> assertEquals("The one failure this may be: ${answer.failure}", VibeProblem.AnalyserUnavailable, Vibe.explain(answer.failure))
        }
    }

    @Test
    fun `discover weekly and the release radar are read, and a listener's request for an album is refused`() = runBlocking {
        val kima = connection(linkedDevice(webSignIn()).apiKey)
        val account = kima.api.bootstrap().toAccount()
        val discovery = Discovery(cache, { kima.api }, { account })

        val week = discovery.week().last()
        assertTrue("Discover Weekly is read: ${week.failure}", week.failure == null && week.value != null)
        val radar = discovery.radar().last()
        assertTrue("Release Radar is read: ${radar.failure}", radar.failure == null && radar.value != null)

        // The server itself is asked, as if this app did not know the account's rights.
        val wanted = Release(key = "test", title = "Tidewater", artistName = "Aurora Fields", albumMbid = "44444444-4444-4444-8444-444444444442")
        val byServer = Discovery(cache, { kima.api }, { account.copy(canRequestAlbums = true, capabilities = account.capabilities + "releaseRadar") }).request(wanted)
        assertTrue("Refused by the server: $byServer", byServer is Outcome.Failed && Discovery.isRefusal(byServer.failure))
        assertTrue(Discovery.isRefusal((discovery.request(wanted) as Outcome.Failed).failure))
    }

    // --- Podcasts and audiobooks ------------------------------------------------------------------------

    @Test
    fun `the routes of podcasts and audiobooks answer in the shape the app reads`() = runBlocking {
        val kima = connection(linkedDevice(webSignIn()).apiKey)
        val account = kima.api.bootstrap().toAccount()
        val outbox = Outbox(db, { kima.api })
        val places = SpokenProgress({ kima.api }, outbox)
        val podcasts = Podcasts(cache, { kima.api }, places)

        val followed = podcasts.subscriptions().last()
        assertTrue("The followed shows are read: ${followed.failure}", followed.failure == null && followed.value != null)
        assertTrue("Suggestions are a list, empty when the catalogues are out of reach", podcasts.top(limit = 3) is Outcome.Ok)
        val unknown = podcasts.podcast("no-such-podcast").last()
        assertEquals("A show that is not followed", 404, (unknown.failure as Failure.Http).status)
        assertTrue("Unfollowing what is not followed is done with: the server says 404", podcasts.unsubscribe("no-such-podcast") is Outcome.Ok)

        // The list of audiobooks in whichever of its two shapes this server answers.
        val shelf = kima.api.audiobooks().toBookshelf()
        assertEquals(account.supportsAudiobooks, shelf.enabled)
        assertTrue(Audiobooks(cache, { kima.api }, { account }, places).shelf().last().failure == null)

        // A place in an episode the account does not follow is refused for good, and so is not kept.
        places.note(SpokenPlace(SpokenKind.Episode, "no-such-episode", "no-such-podcast", seconds = 5.0, durationSeconds = 10.0, atMillis = System.currentTimeMillis()))
        // A place in a book on a server without audiobooks is answered, and saved nowhere.
        places.note(SpokenPlace(SpokenKind.Book, "no-such-book", seconds = 5.0, durationSeconds = 10.0, atMillis = System.currentTimeMillis()))
        places.send()
        assertTrue("Nothing waits to be sent again", outbox.places().isEmpty())
    }

    private companion object {
        val JSON = "application/json".toMediaType()
    }
}
