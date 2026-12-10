package io.github.oxygengs.kimahub.update

import android.content.Intent
import io.github.oxygengs.kimahub.core.updates.AvailableUpdate
import io.github.oxygengs.kimahub.core.updates.UpdateDownload
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Updating the app from inside it: every check before Android is asked, and what each answer leads to. */
@RunWith(RobolectricTestRunner::class)
class UpdateInstallerTest {
    @get:Rule
    val temporary = TemporaryFolder()

    private val github = MockWebServer()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val update = AvailableUpdate.of("0.7.0-beta.1", "0.6.1-beta.1")!!
    private val apk = ByteArray(50_000) { (it % 97).toByte() }
    private val name = "kima-hub-android-0.7.0-beta.1.apk"
    private lateinit var folder: File

    private val own = PackageFacts("io.github.oxygengs.kimahub", 6_001, setOf("our-key"))

    /** Android, as far as updating asks it anything. */
    private inner class FakePackages : AndroidPackages {
        var allowed = true
        var file: PackageFacts? = PackageFacts("io.github.oxygengs.kimahub", 7_000, setOf("our-key"))
        var refuse = false
        val installed = mutableListOf<File>()

        override fun own() = this@UpdateInstallerTest.own

        override fun of(file: File) = this.file

        override fun canInstall() = allowed

        override fun permissionIntent() = Intent("allow")

        override fun install(file: File) {
            if (refuse) throw IOException("no room")
            installed += file
        }
    }

    private val packages = FakePackages()
    private lateinit var installer: UpdateInstaller

    @Before
    fun start() {
        github.start()
        folder = temporary.newFolder("updates")
        val download = UpdateDownload("KimaHub-Android/0.6.1-beta.1", github.url("/dl"), hosts = emptySet())
        installer = UpdateInstaller(folder, download, packages, scope)
    }

    @After
    fun stop() {
        scope.cancel()
        github.close()
    }

    private fun sha(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun release(bytes: ByteArray = apk, named: ByteArray = apk) {
        github.enqueue(MockResponse.Builder().code(200).body("${sha(named)}  $name").build())
        github.enqueue(MockResponse.Builder().code(200).body(Buffer().write(bytes)).build())
    }

    private fun settled(): InstallState = runBlocking {
        withTimeout(10_000) {
            installer.state.first { it is InstallState.Installing || it is InstallState.Failed || it is InstallState.NeedsPermission }
        }
    }

    @Test
    fun `a good release is checked and handed to Android`() {
        release()
        installer.start(update)
        assertEquals(InstallState.Installing(update), settled())
        assertEquals(listOf(name), packages.installed.map { it.name })
        assertTrue(packages.installed.single().readBytes().contentEquals(apk))
    }

    @Test
    fun `without Android's permission nothing is downloaded, and it goes on once allowed`() {
        packages.allowed = false
        installer.start(update)
        assertEquals(InstallState.NeedsPermission(update), installer.state.value)
        assertEquals("allow", installer.permissionIntent().action)
        assertEquals(0, github.requestCount)

        // Back without allowing it: still waiting.
        installer.returned()
        assertEquals(InstallState.NeedsPermission(update), installer.state.value)

        packages.allowed = true
        release()
        installer.returned()
        assertEquals(InstallState.Installing(update), settled())
    }

    @Test
    fun `a file signed with another key is deleted and not installed`() {
        packages.file = PackageFacts("io.github.oxygengs.kimahub", 7_000, setOf("someone-else"))
        release()
        installer.start(update)
        assertEquals(InstallState.Failed(update, InstallProblem.NOT_THIS_APP), settled())
        assertTrue(packages.installed.isEmpty())
        assertTrue(folder.listFiles().orEmpty().isEmpty())
    }

    @Test
    fun `another app, or no app at all, is not installed`() {
        packages.file = PackageFacts("com.example.other", 7_000, setOf("our-key"))
        release()
        installer.start(update)
        assertEquals(InstallState.Failed(update, InstallProblem.NOT_THIS_APP), settled())

        packages.file = null
        release()
        installer.start(update)
        runBlocking { withTimeout(10_000) { installer.state.first { it is InstallState.Downloading || it is InstallState.Checking || it is InstallState.Failed } } }
        assertEquals(InstallState.Failed(update, InstallProblem.NOT_THIS_APP), settled())
        assertTrue(packages.installed.isEmpty())
    }

    @Test
    fun `an older version is not installed`() {
        packages.file = PackageFacts("io.github.oxygengs.kimahub", 5_000, setOf("our-key"))
        release()
        installer.start(update)
        assertEquals(InstallState.Failed(update, InstallProblem.NOT_NEWER), settled())
        assertTrue(packages.installed.isEmpty())
    }

    @Test
    fun `a damaged download never reaches Android`() {
        release(bytes = apk.copyOf().also { it[0] = 99 })
        installer.start(update)
        assertEquals(InstallState.Failed(update, InstallProblem.DAMAGED), settled())
        assertTrue(packages.installed.isEmpty())
    }

    @Test
    fun `a release without its file says so`() {
        github.enqueue(MockResponse.Builder().code(404).build())
        installer.start(update)
        assertEquals(InstallState.Failed(update, InstallProblem.MISSING), settled())
    }

    @Test
    fun `Android refusing the file is a failed install, and trying again works`() {
        packages.refuse = true
        release()
        installer.start(update)
        // Installing for a moment, until Android's refusal is heard.
        assertEquals(InstallState.Failed(update, InstallProblem.INSTALL), runBlocking { withTimeout(10_000) { installer.state.first { it is InstallState.Failed } } })

        packages.refuse = false
        release()
        installer.start(update)
        runBlocking { withTimeout(10_000) { installer.state.first { it !is InstallState.Failed } } }
        assertEquals(InstallState.Installing(update), settled())
    }

    @Test
    fun `Android's answer ends the update`() {
        release()
        installer.start(update)
        settled()
        installer.answered(InstallOutcome.FAILED)
        assertEquals(InstallState.Failed(update, InstallProblem.INSTALL), installer.state.value)

        release()
        installer.start(update)
        runBlocking { withTimeout(10_000) { installer.state.first { it !is InstallState.Failed } } }
        settled()
        // The person said no in Android's window: nothing is wrong, and the button is there again.
        installer.answered(InstallOutcome.CANCELLED)
        assertEquals(InstallState.Idle, installer.state.value)
        // An answer with nothing installing is not heard.
        installer.answered(InstallOutcome.FAILED)
        assertEquals(InstallState.Idle, installer.state.value)
    }

    @Test
    fun `a second tap while it is on its way changes nothing`() {
        release()
        installer.start(update)
        installer.start(update)
        settled()
        assertEquals(1, packages.installed.size)
        assertEquals(2, github.requestCount)
    }

    @Test
    fun `the keys are compared with the history of the file`() {
        assertTrue(UpdateInstaller.sameKey(setOf("a"), setOf("a")))
        // A key that was rotated: the old one is in the new file's history.
        assertTrue(UpdateInstaller.sameKey(setOf("old"), setOf("old", "new")))
        assertFalse(UpdateInstaller.sameKey(setOf("a"), setOf("b")))
        assertFalse(UpdateInstaller.sameKey(setOf("a", "b"), setOf("a")))
        // Where Android cannot say, its own check at installing is what holds.
        assertTrue(UpdateInstaller.sameKey(null, setOf("b")))
        assertTrue(UpdateInstaller.sameKey(setOf("a"), null))
    }

    @Test
    fun `what an earlier update left is cleared when the app starts`() {
        val old = File(folder, "kima-hub-android-0.6.0.apk").apply { writeText("old") }
        UpdateInstaller(folder, UpdateDownload("x", github.url("/dl"), hosts = emptySet()), packages, scope)
        runBlocking { withTimeout(5_000) { while (old.exists()) kotlinx.coroutines.delay(10) } }
        assertFalse(old.exists())
    }
}
