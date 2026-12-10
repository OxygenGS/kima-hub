package io.github.oxygengs.kimahub.core.updates

import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.SocketEffect
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** Downloading a newer version: where from, what is checked, and that nothing half is left behind. */
class UpdateDownloadTest {
    @get:Rule
    val temporary = TemporaryFolder()

    private val github = MockWebServer()
    private lateinit var download: UpdateDownload
    private lateinit var folder: File
    private val update = AvailableUpdate.of("0.7.0-beta.1", "0.6.1-beta.1")!!
    private val apk = ByteArray(300_000) { (it * 31 % 251).toByte() }
    private val name = "kima-hub-android-0.7.0-beta.1.apk"

    @Before
    fun start() {
        github.start()
        download = UpdateDownload("KimaHub-Android/0.6.1-beta.1", github.url("/OxygenGS/kima-hub/releases/download"), hosts = emptySet())
        folder = temporary.newFolder("updates")
    }

    @After
    fun stop() = github.close()

    private fun sha(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun checksum(text: String = "${sha(apk)}  $name\n", code: Int = 200) = github.enqueue(MockResponse.Builder().code(code).body(text).build())

    private fun file(bytes: ByteArray = apk, code: Int = 200) = github.enqueue(MockResponse.Builder().code(code).body(Buffer().write(bytes)).build())

    private fun run(): DownloadAnswer = runBlocking { download.download(update, folder) }

    private fun leftOver() = folder.listFiles().orEmpty().map { it.name }

    @Test
    fun `the addresses are made from the version, on GitHub`() {
        val real = UpdateDownload("x")
        assertEquals("https://github.com/OxygenGS/kima-hub/releases/download/android-v0.7.0-beta.1/kima-hub-android-0.7.0-beta.1.apk", real.apkUrl(update).toString())
        assertEquals("https://github.com/OxygenGS/kima-hub/releases/download/android-v0.7.0-beta.1/kima-hub-android-0.7.0-beta.1.apk.sha256", real.checksumUrl(update).toString())
    }

    @Test
    fun `a whole file with the right checksum is kept`() {
        checksum()
        file()
        val seen = mutableListOf<Pair<Long, Long?>>()
        val answer = runBlocking { download.download(update, folder) { read, total -> seen += read to total } }
        val done = answer as DownloadAnswer.Done
        assertEquals(name, done.file.name)
        assertArrayEquals(apk, done.file.readBytes())
        assertEquals(listOf(name), leftOver())
        assertEquals(apk.size.toLong(), seen.last().first)
        assertEquals(apk.size.toLong(), seen.last().second)

        // The checksum first, then the file; nothing of a linked server goes along.
        val first = github.takeRequest(5, TimeUnit.SECONDS)!!
        val second = github.takeRequest(5, TimeUnit.SECONDS)!!
        assertEquals("/OxygenGS/kima-hub/releases/download/android-v0.7.0-beta.1/$name.sha256", first.url.encodedPath)
        assertEquals("/OxygenGS/kima-hub/releases/download/android-v0.7.0-beta.1/$name", second.url.encodedPath)
        listOf(first, second).forEach { request ->
            assertEquals("KimaHub-Android/0.6.1-beta.1", request.headers["User-Agent"])
            listOf("X-API-Key", "X-Kima-Client", "Authorization", "Cookie").forEach { assertNull(it, request.headers[it]) }
        }
    }

    @Test
    fun `a file that is not the one the release names is deleted`() {
        checksum()
        file(apk.copyOf().also { it[1000] = (it[1000] + 1).toByte() })
        assertEquals(DownloadAnswer.Failed(DownloadFailure.DAMAGED), run())
        assertTrue(leftOver().isEmpty())
    }

    @Test
    fun `a checksum that cannot be read, or names another file, is a missing release`() {
        listOf("", "nonsense", "${sha(apk)}  kima-hub-android-0.6.0.apk", "${sha(apk).take(60)}  $name", "${sha(apk)}  $name\n${sha(apk)}  $name", "x".repeat(5000)).forEach { text ->
            checksum(text)
            assertEquals(text.take(30), DownloadAnswer.Failed(DownloadFailure.MISSING), run())
        }
        // Without the checksum the file itself is not even asked for.
        assertEquals(6, github.requestCount)
        assertTrue(leftOver().isEmpty())
    }

    @Test
    fun `the checksum as sha256sum writes it in binary mode is read too`() {
        checksum("${sha(apk).uppercase()} *$name")
        file()
        assertTrue(run() is DownloadAnswer.Done)
    }

    @Test
    fun `a release without the file is missing, and other answers are a network failure`() {
        checksum(code = 404)
        assertEquals(DownloadAnswer.Failed(DownloadFailure.MISSING), run())
        checksum()
        file(code = 404)
        assertEquals(DownloadAnswer.Failed(DownloadFailure.MISSING), run())
        checksum(code = 500)
        assertEquals(DownloadAnswer.Failed(DownloadFailure.NETWORK), run())
        checksum()
        file(code = 503)
        assertEquals(DownloadAnswer.Failed(DownloadFailure.NETWORK), run())
        assertTrue(leftOver().isEmpty())
    }

    @Test
    fun `a connection that breaks halfway leaves nothing`() {
        checksum()
        github.enqueue(MockResponse.Builder().code(200).body(Buffer().write(apk)).onResponseBody(SocketEffect.CloseSocket()).build())
        assertEquals(DownloadAnswer.Failed(DownloadFailure.NETWORK), run())
        assertTrue(leftOver().isEmpty())
    }

    @Test
    fun `a file larger than the app can be is not read to the end`() {
        val small = UpdateDownload("x", github.url("/dl"), hosts = emptySet(), limitBytes = 100_000)
        // Its length announced.
        checksum()
        file()
        assertEquals(DownloadAnswer.Failed(DownloadFailure.TOO_LARGE), runBlocking { small.download(update, folder) })
        // Its length not announced: it is found out while reading.
        checksum()
        github.enqueue(MockResponse.Builder().code(200).chunkedBody(Buffer().write(apk), 16 * 1024).build())
        var most = 0L
        assertEquals(DownloadAnswer.Failed(DownloadFailure.TOO_LARGE), runBlocking { small.download(update, folder) { read, _ -> most = read } })
        assertTrue(most <= 100_000)
        assertTrue(leftOver().isEmpty())
    }

    @Test
    fun `a redirect to GitHub's file host is followed, one elsewhere is not`() {
        val store = MockWebServer().also { it.start() }
        try {
            // GitHub's own way: the address on github.com sends the request on to where the files are.
            val allowed = UpdateDownload("x", github.url("/dl"), hosts = setOf(store.url("/").host))
            store.enqueue(MockResponse.Builder().code(200).body("${sha(apk)}  $name").build())
            store.enqueue(MockResponse.Builder().code(200).body(Buffer().write(apk)).build())
            github.enqueue(MockResponse.Builder().code(302).addHeader("Location", store.url("/sum").toString()).build())
            github.enqueue(MockResponse.Builder().code(302).addHeader("Location", store.url("/apk").toString()).build())
            assertTrue(runBlocking { allowed.download(update, folder) } is DownloadAnswer.Done)

            // A host that is not GitHub's is not asked. (The same machine under another name stands in for it.)
            val elsewhere = store.url("/sum").newBuilder().host("127.0.0.1").build()
            github.enqueue(MockResponse.Builder().code(302).addHeader("Location", elsewhere.toString()).build())
            val before = store.requestCount
            assertEquals(DownloadAnswer.Failed(DownloadFailure.NETWORK), runBlocking { allowed.download(update, temporary.newFolder("other")) })
            assertEquals(before, store.requestCount)
        } finally {
            store.close()
        }
    }

    @Test
    fun `an earlier download of the same version is replaced`() {
        File(folder, name).writeText("old")
        checksum()
        file()
        val done = run() as DownloadAnswer.Done
        assertArrayEquals(apk, done.file.readBytes())
    }
}
