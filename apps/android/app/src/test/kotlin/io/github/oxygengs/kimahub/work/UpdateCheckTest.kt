package io.github.oxygengs.kimahub.work

import android.content.Context
import androidx.core.content.edit
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.ListenableWorker
import androidx.work.NetworkType
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerFactory
import androidx.work.WorkerParameters
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.updates.ReleaseFeed
import io.github.oxygengs.kimahub.ui.DemoServer
import io.github.oxygengs.kimahub.ui.finish
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The look for a newer version of the app: that GitHub is asked at most once a day and not at all with
 * the switch off, what is remembered of the answer, and how the notice about it is put away.
 */
@RunWith(RobolectricTestRunner::class)
class UpdateCheckTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** What stands in for GitHub answers every request with this, and keeps what it was asked. */
    @Volatile
    private var answer: () -> MockResponse = { releases("android-v0.6.0-beta.2") }
    private val asked = CopyOnWriteArrayList<RecordedRequest>()
    private val github = MockWebServer().also {
        it.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                asked += request
                return answer()
            }
        }
        it.start()
    }

    /** The time of the device, moved by the tests. */
    @Volatile
    private var now = 1_800_000_000_000L

    /** GitHub's list: the server's and the desktop app's releases, and those of the Android app in [tags]. */
    private fun releases(vararg tags: String) = MockResponse.Builder().code(200).addHeader("Content-Type", "application/json; charset=utf-8")
        .body((listOf("v1.48.0", "desktop-v0.9.0") + tags).joinToString(",", "[", "]") { """{"tag_name":"$it","draft":false,"prerelease":${"-" in it.substringAfter('v')},"html_url":"https://elsewhere.example/$it"}""" })
        .build()

    private fun check(version: String = CURRENT) =
        UpdateCheck(context, ReleaseFeed(ClientIdentity(version).userAgent, github.url("/repos/OxygenGS/kima-hub/releases?per_page=50")), version) { now }

    private fun UpdateCheck.look() = runBlocking { lookIfDue() }

    private fun aDayLater() {
        now += UpdateCheck.DAY_MILLIS
    }

    @After
    fun tearDown() {
        scope.finish()
        github.close()
    }

    @Test
    fun `a look the person asks for is made at once, whatever the day and the switch say`() {
        val check = check()
        assertTrue(check.look())
        // The same day: nothing is due, and still GitHub is asked.
        assertEquals(Looked.NEWER, runBlocking { check.lookNow() })
        assertEquals(2, asked.size)
        assertEquals("0.6.0-beta.2", check.available.value?.version)

        // With the switch off nothing is shown, until the person asks.
        check.set(false)
        assertNull(check.available.value)
        assertEquals(Looked.NEWER, runBlocking { check.lookNow() })
        assertEquals("0.6.0-beta.2", check.available.value?.version)
        assertFalse("Asking by hand does not turn the daily look on", check.on.value)
        assertFalse("It counted as today's look", check.look())

        answer = { releases() }
        assertEquals(Looked.NEWEST, runBlocking { check.lookNow() })
        assertNull(check.available.value)

        answer = { MockResponse.Builder().code(503).build() }
        assertEquals(Looked.FAILED, runBlocking { check.lookNow() })
    }

    @Test
    fun `on at first, and a newer version is found and remembered`() {
        val check = check()
        assertTrue("On until it is turned off", check.on.value)
        assertNull(check.available.value)
        assertTrue(check.look())
        assertEquals(1, asked.size)
        assertEquals("0.6.0-beta.2", check.available.value?.version)
        assertEquals("https://github.com/OxygenGS/kima-hub/releases/tag/android-v0.6.0-beta.2", check.available.value?.page)
        assertEquals(check.available.value, check.notice.value)
        // The app was closed and opened again: it is still known, without asking.
        val again = check()
        assertEquals("0.6.0-beta.2", again.available.value?.version)
        assertEquals("0.6.0-beta.2", again.notice.value?.version)
        assertEquals(1, asked.size)
    }

    @Test
    fun `GitHub is asked at most once a day`() {
        val check = check()
        assertTrue(check.look())
        assertFalse(check.look())
        now += 60_000
        assertFalse(check.look())
        // The app was closed and opened again in between.
        assertFalse(check().look())
        now += UpdateCheck.DAY_MILLIS - 60_000 - 1
        assertFalse("A moment short of a day", check.look())
        assertEquals(1, asked.size)
        now += 1
        assertTrue("A day later", check.look())
        assertFalse(check.look())
        assertEquals(2, asked.size)
        repeat(5) {
            aDayLater()
            assertTrue(check().look())
            assertFalse(check().look())
        }
        assertEquals(7, asked.size)
    }

    @Test
    fun `several that ask at the same moment make one request`() {
        val check = check()
        val made = runBlocking { List(8) { scope.async { check.lookIfDue() } }.awaitAll() }
        assertEquals(1, made.count { it })
        assertEquals(1, asked.size)
    }

    @Test
    fun `a failure is silent, keeps what was known, and is tried again the next day and not sooner`() {
        val check = check()
        answer = { MockResponse.Builder().code(503).body("Service unavailable").build() }
        assertTrue(check.look())
        assertNull(check.available.value)
        assertFalse("Not again today", check.look())
        assertEquals(1, asked.size)

        aDayLater()
        answer = { releases("android-v0.6.0-beta.2") }
        assertTrue(check.look())
        assertEquals("0.6.0-beta.2", check.available.value?.version)

        // Every kind of failure leaves what was found as it was.
        val failures = listOf<() -> MockResponse>(
            { MockResponse.Builder().code(403).body("""{"message":"API rate limit exceeded"}""").build() },
            { MockResponse.Builder().code(200).body("<html>Sign in to this network</html>").build() },
            { MockResponse.Builder().code(200).body("{}").build() },
            { MockResponse.Builder().code(200).body("[" + "1,".repeat((ReleaseFeed.LIMIT_BYTES / 2).toInt()) + "1]").build() },
            { MockResponse.Builder().code(302).addHeader("Location", "https://elsewhere.example/").build() },
        )
        for (failure in failures) {
            aDayLater()
            answer = failure
            assertTrue(check.look())
            assertFalse(check.look())
            assertEquals("0.6.0-beta.2", check.available.value?.version)
        }
        assertEquals(2 + failures.size, asked.size)

        // GitHub cannot be reached at all.
        aDayLater()
        github.close()
        assertTrue(check.look())
        assertFalse(check.look())
        assertEquals("0.6.0-beta.2", check.available.value?.version)
    }

    @Test
    fun `with the switch off no request is ever made`() {
        val check = check()
        check.set(false)
        assertFalse(check.on.value)
        assertFalse(check.look())
        check.appShown()
        repeat(3) {
            aDayLater()
            check.appShown()
            assertFalse(check.look())
        }
        // It is remembered when the app is opened again.
        val again = check()
        assertFalse(again.on.value)
        assertFalse(again.look())
        assertEquals("Nothing was asked of GitHub", 0, asked.size)
        assertEquals(0, github.requestCount)

        again.set(true)
        assertTrue(check().on.value)
        assertTrue(again.look())
        assertEquals(1, asked.size)
    }

    @Test
    fun `turned off, what was found is no longer said, and turning it on again does not ask a second time that day`() {
        val check = check()
        check.look()
        assertEquals("0.6.0-beta.2", check.notice.value?.version)
        check.set(false)
        assertNull(check.available.value)
        assertNull(check.notice.value)
        assertNull(check().available.value)

        check.set(true)
        assertEquals("0.6.0-beta.2", check.available.value?.version)
        assertFalse(check.look())
        check.set(false)
        check.set(true)
        assertFalse(check.look())
        assertEquals(1, asked.size)
    }

    @Test
    fun `an answer that arrives after the switch was turned off is not used`() {
        val check = check()
        answer = {
            check.set(false)
            releases("android-v0.6.0-beta.2")
        }
        assertTrue(check.look())
        check.set(true)
        assertNull(check.available.value)
    }

    @Test
    fun `a clock that was set back does not keep the next look away`() {
        val check = check()
        assertTrue(check.look())
        now -= 30 * UpdateCheck.DAY_MILLIS
        assertTrue(check.look())
        assertFalse(check.look())
        assertEquals(2, asked.size)
    }

    @Test
    fun `the notice is put away for one version, and a still newer one is said again`() {
        val check = check()
        check.look()
        val first = check.notice.value!!
        check.dismiss(first)
        assertNull(check.notice.value)
        assertEquals("The settings go on saying it", "0.6.0-beta.2", check.available.value?.version)
        // Also after the app was closed, and after the same answer came again.
        assertNull(check().notice.value)
        aDayLater()
        check.look()
        assertNull(check.notice.value)
        assertEquals("0.6.0-beta.2", check.available.value?.version)

        aDayLater()
        answer = { releases("android-v0.6.0-beta.2", "android-v0.6.0-beta.3") }
        check.look()
        assertEquals("0.6.0-beta.3", check.notice.value?.version)
        assertEquals("0.6.0-beta.3", check.available.value?.version)
        assertEquals("0.6.0-beta.3", check().notice.value?.version)
    }

    @Test
    fun `what was found goes when it is no longer the case`() {
        val check = check()
        check.look()
        assertEquals("0.6.0-beta.2", check.available.value?.version)
        // The release was taken back.
        aDayLater()
        answer = { releases() }
        check.look()
        assertNull(check.available.value)
        assertNull(check.notice.value)
        assertNull(check().available.value)
    }

    @Test
    fun `once the app is that version itself, nothing is said any more`() {
        check().look()
        val updated = check(version = "0.6.0-beta.2")
        assertNull(updated.available.value)
        assertNull(updated.notice.value)
        assertNull(check(version = "0.7.0").available.value)
        assertEquals(1, asked.size)
    }

    @Test
    fun `a final version is not told about previews`() {
        answer = { releases("android-v0.7.0-beta.1", "android-v0.6.1") }
        val check = check(version = "0.6.0")
        check.look()
        assertEquals("0.6.1", check.available.value?.version)
    }

    @Test
    fun `what was written down is not believed when it is not a newer version`() {
        val preferences = context.getSharedPreferences(UpdateCheck.PREFERENCES, Context.MODE_PRIVATE)
        preferences.edit { putString(UpdateCheck.FOUND, "9.0.0/../../../elsewhere") }
        assertNull(check().available.value)
        preferences.edit { putString(UpdateCheck.FOUND, "0.5.0") }
        assertNull("Older than the app", check().available.value)
        preferences.edit { putString(UpdateCheck.FOUND, "0.6.1") }
        assertEquals("0.6.1", check().available.value?.version)
    }

    @Test
    fun `a linked device asks GitHub without its key, and the server hears nothing of it`() {
        val server = FakeServer().also { DemoServer.fill(it) }
        try {
            val sessions = SessionRepository(CredentialStore(File(folder.root, "link.bin"), MemorySecretBox()), testConnections(), { emptySet() }, scope)
            runBlocking {
                sessions.start()
                sessions.adopt(Credentials(server = server.address.display, apiKey = "the-key", apiKeyId = "contract-key-1", userId = "contract-user", username = "contract-listener", deviceName = "Test phone"))
                sessions.current!!.connection.api.bootstrap()
            }
            // The link is real: the server is asked with the key and the app's name for itself.
            assertTrue(server.requests.any { it.headers["X-API-Key"] == "the-key" && it.headers["X-Kima-Client"] != null })
            val before = server.requests.size

            val check = check()
            assertTrue(check.look())
            val request = asked.single()
            assertEquals("KimaHub-Android/$CURRENT", request.headers["User-Agent"])
            listOf("X-API-Key", "X-Kima-Client", "Authorization", "Cookie").forEach { assertNull(it, request.headers[it]) }
            assertEquals(setOf("host", "connection", "accept-encoding", "user-agent", "accept"), request.headers.names().map { it.lowercase() }.toSet())
            // Nothing about the person is anywhere in what was sent.
            val sent = "${request.url}\n${request.headers}"
            listOf("the-key", "contract", "Test phone").forEach { assertFalse(it, sent.contains(it, ignoreCase = true)) }
            assertEquals(0L, request.bodySize)
            assertEquals("The server was not asked anything for it", before, server.requests.size)

            // Unlinking leaves the look as it is.
            runBlocking { sessions.signOut() }
            assertTrue(check.on.value)
            assertEquals("0.6.0-beta.2", check.available.value?.version)
            aDayLater()
            assertTrue(check.look())
        } finally {
            server.close()
        }
    }

    @Test
    fun `a device that is not linked looks all the same`() {
        val sessions = SessionRepository(CredentialStore(File(folder.root, "link.bin"), MemorySecretBox()), testConnections(), { emptySet() }, scope)
        runBlocking { sessions.start() }
        assertNull(sessions.current)
        val check = check()
        assertTrue(check.look())
        assertEquals("0.6.0-beta.2", check.available.value?.version)
    }

    private fun factory(check: UpdateCheck) = object : WorkerFactory() {
        override fun createWorker(appContext: Context, workerClassName: String, workerParameters: WorkerParameters): ListenableWorker? {
            if (workerClassName != UpdateWorker::class.java.name) return null
            return UpdateWorker(appContext, workerParameters, object : UpdateReach {
                override fun updates() = check
            })
        }
    }

    private fun run(check: UpdateCheck): ListenableWorker.Result = runBlocking { TestListenableWorkerBuilder<UpdateWorker>(context).setWorkerFactory(factory(check)).build().doWork() }

    @Test
    fun `the system's run asks once, and ends well however the asking goes`() {
        val check = check()
        assertEquals(ListenableWorker.Result.success(), run(check))
        assertEquals("0.6.0-beta.2", check.available.value?.version)
        assertEquals(ListenableWorker.Result.success(), run(check))
        assertEquals(1, asked.size)

        aDayLater()
        answer = { MockResponse.Builder().code(500).build() }
        assertEquals("No second try is asked for", ListenableWorker.Result.success(), run(check))
        aDayLater()
        check.set(false)
        assertEquals(ListenableWorker.Result.success(), run(check))
        assertEquals(2, asked.size)
    }

    private fun states(work: WorkManager) = work.getWorkInfosForUniqueWork(UpdateCheck.WORK).get().map { it.state }

    private fun workManager(check: UpdateCheck): WorkManager {
        WorkManagerTestInitHelper.initializeTestWorkManager(context, Configuration.Builder().setExecutor(SynchronousExecutor()).setWorkerFactory(factory(check)).build())
        return WorkManager.getInstance(context)
    }

    @Test
    fun `the app coming into view asks the system for one run with a connection, when a look is due`() {
        val check = check()
        val work = workManager(check)
        assertEquals(emptyList<WorkInfo.State>(), states(work))

        check.appShown()
        val waiting = work.getWorkInfosForUniqueWork(UpdateCheck.WORK).get().single()
        assertEquals(WorkInfo.State.ENQUEUED, waiting.state)
        assertEquals(NetworkType.CONNECTED, waiting.constraints.requiredNetworkType)
        assertNull("It is run once, not again and again", waiting.periodicityInfo)
        // Into view again while it waits for a connection: still the one.
        check.appShown()
        assertEquals(listOf(WorkInfo.State.ENQUEUED), states(work))
        assertEquals("Without a connection nothing is asked", 0, asked.size)

        // There is a connection.
        WorkManagerTestInitHelper.getTestDriver(context)!!.setAllConstraintsMet(waiting.id)
        val deadline = System.currentTimeMillis() + 15_000
        while (states(work) != listOf(WorkInfo.State.SUCCEEDED) && System.currentTimeMillis() < deadline) Thread.sleep(20)
        assertEquals(listOf(WorkInfo.State.SUCCEEDED), states(work))
        assertEquals(1, asked.size)
        assertEquals("0.6.0-beta.2", check.available.value?.version)

        // Looked today: coming into view asks for nothing.
        check.appShown()
        assertEquals(listOf(WorkInfo.State.SUCCEEDED), states(work))
        assertEquals(1, asked.size)
        aDayLater()
        check.appShown()
        assertEquals(WorkInfo.State.ENQUEUED, states(work).last())
    }

    @Test
    fun `turning the switch off cancels the run that waits, and nothing is asked for while it is off`() {
        val check = check()
        val work = workManager(check)
        check.appShown()
        assertEquals(listOf(WorkInfo.State.ENQUEUED), states(work))

        check.set(false)
        assertEquals(listOf(WorkInfo.State.CANCELLED), states(work))
        check.appShown()
        aDayLater()
        check.appShown()
        assertEquals(listOf(WorkInfo.State.CANCELLED), states(work))

        // Turned on again: a look is due, and asked for at once.
        check.set(true)
        assertEquals(WorkInfo.State.ENQUEUED, states(work).last())
        assertEquals(0, asked.size)
    }

    @Test
    fun `where the system's background work is not there, nothing breaks`() {
        val check = check()
        check.appShown()
        check.set(false)
        check.set(true)
        assertTrue(check.on.value)
    }

    private companion object {
        const val CURRENT = "0.6.0-beta.1"
    }
}
