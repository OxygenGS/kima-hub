package io.github.oxygengs.kimahub.work

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker
import androidx.work.WorkerFactory
import androidx.work.WorkerParameters
import androidx.work.testing.TestListenableWorkerBuilder
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.MemorySecretBox
import io.github.oxygengs.kimahub.core.data.LibraryCache
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.testConnections
import io.github.oxygengs.kimahub.core.offline.OutboxKind
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.ui.DemoServer
import io.github.oxygengs.kimahub.ui.OfflineStack
import io.github.oxygengs.kimahub.ui.finish
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The two pieces of background work, run the way the system runs them, against a stand-in server: what
 * they get done, and what they answer the system when the server is not there.
 */
@RunWith(RobolectricTestRunner::class)
class WorkersTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val server = FakeServer().also { DemoServer.fill(it) }
    private val cache = Room.inMemoryDatabaseBuilder(context, LibraryCache::class.java).allowMainThreadQueries().build()
    private val sessions = SessionRepository(CredentialStore(File(folder.also { it.create() }.root, "link.bin"), MemorySecretBox()), testConnections(), { emptySet() }, scope)
    private val stack = OfflineStack(context, folder.root, scope) { sessions.current?.connection }
    private val likes = Likes(cache, { sessions.current?.connection?.api }, later = stack.outbox)

    private val reach = object : WorkReach {
        override fun sessions() = sessions
        override fun downloader() = stack.downloader
        override fun offline() = stack.offline
        override fun offlineSync() = stack.sync
        override fun covers() = stack.covers
        override fun outbox() = stack.outbox
        override fun likes() = likes
        override fun work() = stack.work
    }

    /** Makes the workers with [reach] in the place of the app's own objects. */
    private val factory = object : WorkerFactory() {
        override fun createWorker(appContext: Context, workerClassName: String, workerParameters: WorkerParameters): ListenableWorker? = when (workerClassName) {
            DownloadWorker::class.java.name -> DownloadWorker(appContext, workerParameters, reach)
            SyncWorker::class.java.name -> SyncWorker(appContext, workerParameters, reach)
            else -> null
        }
    }

    private fun link() = runBlocking {
        sessions.start()
        sessions.adopt(Credentials(server = server.address.display, apiKey = "the-key", apiKeyId = "contract-key-1", userId = "contract-user", username = "contract-listener", deviceName = "Test phone"))
    }

    private fun download(): ListenableWorker.Result = runBlocking { TestListenableWorkerBuilder<DownloadWorker>(context).setWorkerFactory(factory).build().doWork() }

    private fun sync(): ListenableWorker.Result = runBlocking { TestListenableWorkerBuilder<SyncWorker>(context).setWorkerFactory(factory).build().doWork() }

    private fun save(vararg ids: String) = runBlocking { ids.forEach { stack.offline.saveTrack(Track(id = it, title = "Title $it", coverArt = "native:albums/al1.png")) } }

    private fun states() = runBlocking { stack.db.tracks().states().first().associate { it.trackId to it.state } }

    @After
    fun tearDown() {
        scope.finish()
        stack.close()
        cache.close()
        server.close()
    }

    @Test
    fun `the download work fetches everything that waits, and the pictures with it`() {
        link()
        save("t1-0", "t1-1", "t1-2")

        assertEquals(ListenableWorker.Result.success(), download())

        assertEquals(mapOf("t1-0" to SavedState.DONE, "t1-1" to SavedState.DONE, "t1-2" to SavedState.DONE), states())
        assertEquals(setOf("t1-0", "t1-1", "t1-2"), stack.files.ids())
        assertEquals(QueueResult.Finished, stack.work.lastResult.value)
        assertEquals(3, server.requests.count { it.url.encodedPath.endsWith("/stream") })
        assertTrue("The cover is on the device too", stack.covers.file("native:albums/al1.png")?.isFile == true)
    }

    @Test
    fun `when the server cannot be reached the system is asked to try again, and what waits keeps waiting`() {
        link()
        save("t1-0")
        server.close()

        assertEquals(ListenableWorker.Result.retry(), download())

        assertEquals(QueueResult.Unreachable, stack.work.lastResult.value)
        assertEquals(mapOf("t1-0" to SavedState.QUEUED), states())
    }

    @Test
    fun `a full limit ends the work without asking for another try, which would change nothing`() {
        link()
        runBlocking { stack.settings.setLimitBytes(1) }
        save("t1-0")

        assertEquals(ListenableWorker.Result.success(), download())

        assertEquals(QueueResult.StorageFull, stack.work.lastResult.value)
        assertEquals(mapOf("t1-0" to SavedState.QUEUED), states())
    }

    @Test
    fun `a device that is not linked has nothing to fetch and nothing to send`() {
        runBlocking { sessions.start() }
        assertEquals(ListenableWorker.Result.success(), download())
        assertEquals(ListenableWorker.Result.success(), sync())
        assertEquals(emptyList<Any>(), server.requests.toList())
    }

    @Test
    fun `the sync work sends what waited, and puts downloads that were given up on back in the queue`() {
        link()
        server.on("POST", "/api/plays") { json(200, """{"recorded":true,"playId":"p"}""") }
        save("t1-0")
        runBlocking {
            stack.db.tracks().settle("t1-0", SavedState.FAILED, "server")
            stack.outbox.likeLater("t1-3", liked = true)
            stack.outbox.playLater("t1-0", seconds = 200, atMillis = 1_780_000_000_000)
        }

        assertEquals(ListenableWorker.Result.success(), sync())

        assertEquals(emptyList<Any>(), runBlocking { stack.db.outbox().all() })
        assertEquals(1, server.requests.count { it.method == "PUT" && it.url.encodedPath == "/api/library/tracks/t1-3/like" })
        assertTrue("The play is sent with the moment it was heard", server.requestsTo("/api/plays").single().body!!.utf8().contains("2026-05-28T"))
        assertEquals(mapOf("t1-0" to SavedState.QUEUED), states())
    }

    @Test
    fun `without the server the sync work asks for another try, keeps everything, and does not touch what was given up on`() {
        link()
        save("t1-0")
        runBlocking {
            stack.db.tracks().settle("t1-0", SavedState.FAILED, "server")
            stack.outbox.likeLater("t1-3", liked = true)
        }
        server.close()

        assertEquals(ListenableWorker.Result.retry(), sync())

        assertEquals(listOf(OutboxKind.LIKE), runBlocking { stack.db.outbox().all().map { it.kind } })
        assertEquals(mapOf("t1-0" to SavedState.FAILED), states())
    }

    @Test
    fun `the sync work takes the downloads off the device when the account may no longer keep music`() {
        link()
        save("t1-0")
        assertEquals(ListenableWorker.Result.success(), download())
        stack.account = stack.account.copy(canKeepOffline = false)

        assertEquals(ListenableWorker.Result.success(), sync())

        assertEquals(emptyMap<String, SavedState>(), states())
        assertEquals(emptySet<String>(), stack.files.ids())
    }
}
