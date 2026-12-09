package io.github.oxygengs.kimahub.core.data

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.model.NewNotice
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.ServerEvent
import io.github.oxygengs.kimahub.core.net.testConnections
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The list of notifications, the unread count and the check in the background. */
@RunWith(RobolectricTestRunner::class)
class NotificationsTest {
    private val kima = FakeServer()
    private val folder: File = Files.createTempDirectory("kima-notifications").toFile()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val marker = PreferenceDataStoreFactory.create(scope = scope) { File(folder, "notifications.preferences_pb") }
    private val api = testConnections().open(kima.address, key = { "the-key" }).api
    private var linked = true
    private val notifications = Notifications({ if (linked) api else null }, marker)

    @After
    fun close() {
        scope.cancel()
        kima.close()
        folder.deleteRecursively()
    }

    private fun notice(id: String, at: String, read: Boolean = false, title: String = "Title $id") =
        """{"id":"$id","type":"system","title":"$title","message":"Text that must not leave the list","read":$read,"createdAt":"$at","metadata":null}"""

    private fun serve(vararg notices: String) = kima.on("GET", "/api/notifications") { json(200, "[${notices.joinToString(",")}]") }

    @Test
    fun `the list and the count come from one request, newest first as the server gives them`() = runBlocking {
        kima.fixture("GET", "/api/notifications", "notifications.list")

        assertNull("Not asked yet", notifications.list.value)
        assertTrue(notifications.refresh() is Outcome.Ok)

        assertEquals(listOf("contract-notification-1", "contract-notification-2", "contract-notification-3"), notifications.list.value!!.map { it.id })
        assertEquals(2, notifications.unread.value)
        assertEquals("contract-album-1", notifications.list.value!!.first().albumId)
        assertEquals("contract-playlist-1", notifications.list.value!![1].playlistId)
        assertTrue("A short list is counted here", kima.requestsTo("/api/notifications/unread-count").isEmpty())
    }

    @Test
    fun `the count alone can be asked, for a badge`() = runBlocking {
        kima.fixture("GET", "/api/notifications/unread-count", "notifications.unread-count")

        assertEquals(2, (notifications.refreshUnread() as Outcome.Ok).value)
        assertEquals(2, notifications.unread.value)
        assertNull(notifications.list.value)
    }

    @Test
    fun `reading and dismissing show at once and are told to the server`() = runBlocking {
        kima.fixture("GET", "/api/notifications", "notifications.list")
        kima.fixture("POST", "/api/notifications/contract-notification-1/read", "notifications.read")
        kima.fixture("POST", "/api/notifications/contract-notification-3/clear", "notifications.clear")
        kima.fixture("POST", "/api/notifications/read-all", "notifications.read-all")
        kima.fixture("POST", "/api/notifications/clear-all", "notifications.clear-all")
        notifications.refresh()

        assertTrue(notifications.markRead("contract-notification-1") is Outcome.Ok)
        assertEquals(1, notifications.unread.value)
        assertTrue(notifications.list.value!!.first().read)

        assertTrue(notifications.clear("contract-notification-3") is Outcome.Ok)
        assertEquals(listOf("contract-notification-1", "contract-notification-2"), notifications.list.value!!.map { it.id })
        assertEquals(0, notifications.unread.value)

        assertTrue(notifications.markAllRead() is Outcome.Ok)
        assertTrue(notifications.clearAll() is Outcome.Ok)
        assertEquals(emptyList<Any>(), notifications.list.value)
        assertEquals(1, kima.requestsTo("/api/notifications/read-all").size)
        assertEquals(1, kima.requestsTo("/api/notifications/clear-all").size)
    }

    @Test
    fun `a change the server does not take is put back, whether it refused or was not reached`() = runBlocking {
        kima.fixture("GET", "/api/notifications", "notifications.list")
        kima.on("POST", "/api/notifications/contract-notification-1/read") { json(500, """{"error":"Failed"}""") }
        kima.on("POST", "/api/notifications/clear-all") { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }
        notifications.refresh()
        val before = notifications.list.value

        val refused = notifications.markRead("contract-notification-1")
        assertEquals(500, ((refused as Outcome.Failed).failure as Failure.Http).status)
        assertEquals(before, notifications.list.value)
        assertEquals(2, notifications.unread.value)

        val lost = notifications.clearAll()
        assertTrue((lost as Outcome.Failed).failure is Failure.Unreachable)
        assertEquals(before, notifications.list.value)
        assertEquals(2, notifications.unread.value)
    }

    @Test
    fun `the server's events about notifications make the list be read again, and other events do not`() = runBlocking {
        kima.fixture("GET", "/api/notifications", "notifications.list")
        fun event(type: String) = ServerEvent(type, JsonObject(emptyMap()))

        notifications.follow(flowOf(event(ServerEvent.PLAYBACK_STATE), event("something:new")))
        assertEquals(0, kima.requestsTo("/api/notifications").size)

        notifications.follow(flowOf(event(ServerEvent.CONNECTED), event(ServerEvent.NOTIFICATION), event(ServerEvent.NOTIFICATION_READ), event(ServerEvent.NOTIFICATION_CLEARED)))
        assertEquals(4, kima.requestsTo("/api/notifications").size)
        assertEquals(3, notifications.list.value!!.size)
    }

    @Test
    fun `the check in the background tells each new notification once, by its title only`() = runBlocking {
        serve(notice("n1", "2026-03-01T10:00:00.000Z"))
        assertEquals("What waited when the device was linked is not announced", emptyList<NewNotice>(), (notifications.newSinceLastTold() as Outcome.Ok).value)

        serve(notice("n3", "2026-03-01T12:00:00.000Z"), notice("n2", "2026-03-01T11:00:00.000Z"), notice("r", "2026-03-01T11:30:00.000Z", read = true), notice("n1", "2026-03-01T10:00:00.000Z"))
        val told = (notifications.newSinceLastTold() as Outcome.Ok).value
        assertEquals("Oldest first, read ones left out", listOf(NewNotice("n2", "Title n2"), NewNotice("n3", "Title n3")), told)

        assertEquals("Told once", emptyList<NewNotice>(), (notifications.newSinceLastTold() as Outcome.Ok).value)

        // The newest was dismissed elsewhere: older ones do not become new again.
        serve(notice("n2", "2026-03-01T11:00:00.000Z"), notice("n1", "2026-03-01T10:00:00.000Z"))
        assertEquals(emptyList<NewNotice>(), (notifications.newSinceLastTold() as Outcome.Ok).value)
    }

    @Test
    fun `what was seen with the screens open is not announced afterwards`() = runBlocking {
        serve()
        notifications.newSinceLastTold()
        serve(notice("n1", "2026-03-01T10:00:00.000Z"))
        notifications.refresh()

        assertEquals(emptyList<NewNotice>(), (notifications.newSinceLastTold() as Outcome.Ok).value)

        serve(notice("n2", "2026-03-01T11:00:00.000Z"), notice("n1", "2026-03-01T10:00:00.000Z"))
        assertEquals(listOf("n2"), (notifications.newSinceLastTold() as Outcome.Ok).value.map { it.id })
    }

    @Test
    fun `a check that fails tells nothing and loses nothing, and unlinking forgets everything`() = runBlocking {
        serve()
        notifications.newSinceLastTold()
        kima.on("GET", "/api/notifications") { json(503, """{"error":"Busy"}""") }
        assertTrue(notifications.newSinceLastTold() is Outcome.Failed)

        serve(notice("n1", "2026-03-01T10:00:00.000Z"))
        assertEquals(listOf("n1"), (notifications.newSinceLastTold() as Outcome.Ok).value.map { it.id })

        notifications.refresh()
        notifications.clear()
        assertNull(notifications.list.value)
        assertEquals(0, notifications.unread.value)
        serve(notice("n9", "2026-03-02T10:00:00.000Z"))
        assertEquals("A first check again", emptyList<NewNotice>(), (notifications.newSinceLastTold() as Outcome.Ok).value)

        linked = false
        assertEquals(401, ((notifications.refresh() as Outcome.Failed).failure as Failure.Http).status)
    }

    @Test
    fun `the fixtures of the changes are what the server answers`() {
        for (name in listOf("notifications.read", "notifications.read-all", "notifications.clear", "notifications.clear-all")) assertEquals(name, 200, Fixtures.status(name))
    }
}
