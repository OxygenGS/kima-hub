package io.github.oxygengs.kimahub.work

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.NetworkType
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.WorkManagerTestInitHelper
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.offline.DownloadKicks
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.ui.DemoServer
import io.github.oxygengs.kimahub.ui.OfflineStack
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.finish
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner

/**
 * What the app does by itself about offline listening while it runs: which background work it asks the
 * system for and under which conditions, and what happens when the account may no longer keep music.
 * The system's side is a stand-in that holds the work without running it.
 */
@RunWith(RobolectricTestRunner::class)
class OfflineKeeperTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val server = FakeServer().also { DemoServer.fill(it) }
    private val kicks = DownloadKicks()
    private val sessions by lazy { SessionRepository(CredentialStore(File(folder.root, "link.bin"), MemorySecretBox()), testConnections(), { emptySet() }, scope) }
    private val stack by lazy { OfflineStack(app, folder.root, scope, kicks) { sessions.current?.connection } }
    private val notices by lazy { Notices(stack.connectivity) }
    private val told = CopyOnWriteArrayList<Int>()
    private val keeper by lazy { OfflineKeeper(app, sessions, stack.offline, stack.outbox, stack.settings, stack.connectivity, kicks, stack.work, notices, scope) }

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app, Configuration.Builder().setExecutor(SynchronousExecutor()).build())
        runBlocking { sessions.start() }
    }

    @After
    fun tearDown() {
        scope.finish()
        stack.close()
        server.close()
    }

    private fun link() = runBlocking {
        sessions.adopt(Credentials(server = server.address.display, apiKey = "the-key", apiKeyId = "contract-key-1", userId = "contract-user", username = "contract-listener", deviceName = "Test phone"))
    }

    private fun waiting(name: String): List<WorkInfo> = WorkManager.getInstance(app).getWorkInfosForUniqueWork(name).get().filter { !it.state.isFinished }

    private fun await(what: String, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 15_000
        while (!condition()) {
            if (System.currentTimeMillis() > deadline) throw AssertionError("Timed out waiting for $what. Downloads: ${waiting(OfflineWork.DOWNLOADS)}, sync: ${waiting(OfflineWork.SYNC)}, told: $told")
            Thread.sleep(20)
        }
    }

    private fun save(vararg ids: String) = runBlocking { ids.forEach { stack.offline.saveTrack(Track(id = it, title = "Title $it")) } }

    @Test
    fun `saving something asks the system for the download work, once however much is saved, and for Wi-Fi by default`() {
        keeper.start(app)

        save("t1-0", "t1-1", "t1-2", "t1-3")

        await("the work") { waiting(OfflineWork.DOWNLOADS).isNotEmpty() }
        val asked = waiting(OfflineWork.DOWNLOADS).single()
        assertEquals(NetworkType.UNMETERED, asked.constraints.requiredNetworkType)
    }

    @Test
    fun `a run that has started no longer counts as waiting, so what is saved after it gets a run of its own`() {
        keeper.start(app)
        save("t1-0")
        await("the work") { waiting(OfflineWork.DOWNLOADS).size == 1 }

        stack.work.downloadStarted()
        save("t1-1")

        await("the second run") { waiting(OfflineWork.DOWNLOADS).size == 2 }
    }

    @Test
    fun `allowing any connection puts new work in the place of the work that waits for Wi-Fi`() {
        keeper.start(app)
        save("t1-0")
        await("the work") { waiting(OfflineWork.DOWNLOADS).isNotEmpty() }

        runBlocking { stack.settings.setWifiOnly(false) }

        await("work for any connection") { waiting(OfflineWork.DOWNLOADS).singleOrNull()?.constraints?.requiredNetworkType == NetworkType.CONNECTED }
    }

    @Test
    fun `something done without a connection asks for the work that sends it, which waits for any connection`() {
        keeper.start(app)

        runBlocking { stack.outbox.likeLater("t1-0", liked = true) }

        await("the work") { waiting(OfflineWork.SYNC).isNotEmpty() }
        assertEquals(NetworkType.CONNECTED, waiting(OfflineWork.SYNC).single().constraints.requiredNetworkType)
    }

    @Test
    fun `when the connection is back, what waits is asked for anew at once`() {
        link()
        keeper.start(app)
        save("t1-0")
        await("the work") { waiting(OfflineWork.DOWNLOADS).size == 1 && waiting(OfflineWork.SYNC).isNotEmpty() }
        val before = waiting(OfflineWork.DOWNLOADS).single().id
        stack.goOffline()
        await("offline") { stack.connectivity.offline.value }

        stack.connectivity.answered()

        await("new work in the place of the old") { waiting(OfflineWork.DOWNLOADS).singleOrNull()?.let { it.id != before } == true }
        assertEquals(1, waiting(OfflineWork.SYNC).size)
    }

    @Test
    fun `when the account may no longer keep music the downloads go, and the person is told once, when they look`() {
        link()
        save("t1-0")
        runBlocking { stack.downloader.runQueue() }
        assertEquals(setOf("t1-0"), stack.files.ids())
        keeper.start(app)

        // The administrator takes the permission away; the app learns it the next time it asks who it is.
        server.on("GET", "/api/client/bootstrap") { json(200, Fixtures.body("client.bootstrap").replace(Regex(""""keepOffline"\s*:\s*true"""), "\"keepOffline\":false")) }
        stack.account = stack.account.copy(canKeepOffline = false)
        runBlocking { sessions.refreshAccount() }

        await("the downloads to be gone") { stack.files.ids().isEmpty() && runBlocking { stack.offline.groups.first().isEmpty() } }
        assertEquals("Nobody is looking: nothing is said yet", emptyList<Int>(), told.toList())

        // The app comes on screen, with a page that shows messages.
        scope.launch(Dispatchers.Unconfined) { notices.messages.collect { told += it.text } }
        val screen = Robolectric.buildActivity(android.app.Activity::class.java)
        app.onActivityStarted(screen.get())
        await("the message") { told.isNotEmpty() }
        app.onActivityStopped(screen.get())
        app.onActivityStarted(screen.get())
        Thread.sleep(300)
        assertEquals(listOf(R.string.offline_removed_by_permission), told.toList())
    }

    /** Tells the app's own listeners what the system tells them when a screen appears or leaves. */
    private fun Application.onActivityStarted(activity: android.app.Activity) = dispatch("dispatchActivityStarted", activity)

    private fun Application.onActivityStopped(activity: android.app.Activity) = dispatch("dispatchActivityStopped", activity)

    private fun Application.dispatch(method: String, activity: android.app.Activity) {
        Application::class.java.getDeclaredMethod(method, android.app.Activity::class.java).apply { isAccessible = true }.invoke(this, activity)
    }
}
