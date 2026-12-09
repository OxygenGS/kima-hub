package io.github.oxygengs.kimahub.work

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerFactory
import androidx.work.WorkerParameters
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.data.Notifications
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.ui.DemoServer
import io.github.oxygengs.kimahub.ui.finish
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/**
 * The check for new notifications while the app is closed: what it tells the person, when it keeps
 * quiet, and how turning it on and off in the settings reaches the system's background work.
 */
@RunWith(RobolectricTestRunner::class)
class NotificationWorkerTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val server = FakeServer().also { DemoServer.fill(it) }
    private val sessions = SessionRepository(CredentialStore(File(folder.also { it.create() }.root, "link.bin"), MemorySecretBox()), testConnections(), { emptySet() }, scope)
    private val notifications = Notifications({ sessions.current?.connection?.api }, PreferenceDataStoreFactory.create(scope = scope) { File(folder.root, "told.preferences_pb") })

    private val reach = object : NotificationReach {
        override fun sessions() = sessions
        override fun notifications() = notifications
    }

    private val factory = object : WorkerFactory() {
        override fun createWorker(appContext: Context, workerClassName: String, workerParameters: WorkerParameters): ListenableWorker? =
            if (workerClassName == NotificationWorker::class.java.name) NotificationWorker(appContext, workerParameters, reach) else null
    }

    private val manager: NotificationManager get() = context.getSystemService(NotificationManager::class.java)
    private val system get() = shadowOf(manager)

    private fun link() = runBlocking {
        sessions.start()
        sessions.adopt(Credentials(server = server.address.display, apiKey = "the-key", apiKeyId = "contract-key-1", userId = "contract-user", username = "contract-listener", deviceName = "Test phone"))
    }

    private fun mayNotify() = shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)

    private fun check(): ListenableWorker.Result = runBlocking { TestListenableWorkerBuilder<NotificationWorker>(context).setWorkerFactory(factory).build().doWork() }

    private fun notice(id: String, title: String, at: String, read: Boolean = false) =
        """{"id":"$id","type":"system","title":"$title","message":null,"read":$read,"createdAt":"$at","metadata":null}"""

    @After
    fun tearDown() {
        scope.finish()
        server.close()
    }

    @Test
    fun `the first check only notes where things stand, and the next one tells what is new`() {
        mayNotify()
        link()
        // What was there before the check was turned on is not news.
        assertEquals(ListenableWorker.Result.success(), check())
        assertTrue(system.allNotifications.isEmpty())

        server.on("GET", "/api/notifications") { json(200, "[${notice("n9", "Playlist Ready", "2026-12-09T08:00:00.000Z")},${notice("n1", "Download Complete", "2026-12-08T12:00:00.000Z")}]") }
        assertEquals(ListenableWorker.Result.success(), check())
        val told = system.allNotifications.single()
        assertEquals("Playlist Ready", told.extras.getString(NotificationCompat.EXTRA_TITLE))
        assertEquals(NotificationWorker.CHANNEL, told.channelId)
        assertEquals(context.getString(R.string.notifications_channel), manager.getNotificationChannel(NotificationWorker.CHANNEL).name)

        // Told once: the same notification is not told again.
        manager.cancelAll()
        assertEquals(ListenableWorker.Result.success(), check())
        assertTrue(system.allNotifications.isEmpty())
    }

    @Test
    fun `several new ones are told in one notification, with how many`() {
        mayNotify()
        link()
        check()
        server.on("GET", "/api/notifications") {
            json(200, "[${notice("n8", "Second", "2026-12-09T09:00:00.000Z")},${notice("n7", "First", "2026-12-09T08:00:00.000Z")},${notice("n6", "Read already", "2026-12-09T07:00:00.000Z", read = true)}]")
        }
        check()
        val told = system.allNotifications.single()
        assertEquals(context.resources.getQuantityString(R.plurals.notifications_new, 2, 2), told.extras.getString(NotificationCompat.EXTRA_TITLE))
        assertEquals("Second", told.extras.getCharSequence(NotificationCompat.EXTRA_TEXT).toString())
    }

    @Test
    fun `nothing is shown where the app may not show notifications`() {
        link()
        check()
        server.on("GET", "/api/notifications") { json(200, "[${notice("n9", "Playlist Ready", "2026-12-09T08:00:00.000Z")}]") }
        assertEquals(ListenableWorker.Result.success(), check())
        assertTrue(system.allNotifications.isEmpty())
    }

    @Test
    fun `without a linked device, or a server without notifications, nothing is asked`() {
        mayNotify()
        assertEquals(ListenableWorker.Result.success(), check())
        assertTrue(server.requestsTo("/api/notifications").isEmpty())

        server.on("GET", "/api/client/bootstrap") {
            json(200, Fixtures.body("client.bootstrap").replace(Regex(""""notifications"\s*:\s*true"""), "\"notifications\":false"))
        }
        link()
        assertEquals(ListenableWorker.Result.success(), check())
        assertTrue(server.requestsTo("/api/notifications").isEmpty())
    }

    @Test
    fun `a server that cannot be reached is tried again later, and one that fails is not`() {
        mayNotify()
        link()
        server.on("GET", "/api/notifications") { json(500, "{}") }
        assertEquals(ListenableWorker.Result.success(), check())
        server.close()
        assertEquals(ListenableWorker.Result.retry(), check())
        assertTrue(system.allNotifications.isEmpty())
    }

    @Test
    fun `turning the check on asks the system to run it, and off or unlinking stops it`() {
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        val work = WorkManager.getInstance(context)
        fun state() = work.getWorkInfosForUniqueWork(NotificationCheck.WORK).get().singleOrNull()?.state
        val check = NotificationCheck(context)
        assertFalse("Off until it is turned on", check.on.value)
        assertEquals(null, state())

        check.set(true)
        assertTrue(check.on.value)
        assertEquals(WorkInfo.State.ENQUEUED, state())
        val constraints = work.getWorkInfosForUniqueWork(NotificationCheck.WORK).get().single().constraints
        assertEquals(androidx.work.NetworkType.CONNECTED, constraints.requiredNetworkType)
        // It is remembered.
        assertTrue(NotificationCheck(context).on.value)

        check.set(false)
        assertEquals(WorkInfo.State.CANCELLED, state())

        check.set(true)
        runBlocking { check.clear() }
        assertFalse(check.on.value)
        assertFalse(NotificationCheck(context).on.value)
        assertEquals(WorkInfo.State.CANCELLED, work.getWorkInfosForUniqueWork(NotificationCheck.WORK).get().last().state)
    }
}
