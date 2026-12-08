package io.github.oxygengs.kimahub.core.offline

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import io.github.oxygengs.kimahub.core.model.Quality
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Where the audio is kept on disk. */
class OfflineFilesTest {
    private val folder: File = Files.createTempDirectory("kima-files").toFile()
    private val root = File(folder, "app/offline")
    private val files = OfflineFiles(root) { 123_456L }

    @After
    fun close() {
        folder.deleteRecursively()
    }

    @Test
    fun `a download is a part until it is whole, and then the track's file`() {
        val part = files.part("cmb1x_track-1")
        part.writeBytes(byteArrayOf(1, 2, 3))
        assertNull(files.finished("cmb1x_track-1"))
        assertEquals(3L, files.partBytes("cmb1x_track-1"))
        assertEquals(setOf("cmb1x_track-1"), files.ids())

        val whole = files.promote("cmb1x_track-1")

        assertEquals(whole, files.finished("cmb1x_track-1"))
        assertArrayEquals(byteArrayOf(1, 2, 3), whole.readBytes())
        assertEquals(0L, files.partBytes("cmb1x_track-1"))
        assertEquals(File(root, "tracks"), whole.parentFile)
        assertEquals(3L, files.bytesUsed())
    }

    @Test
    fun `an id that could point somewhere else never becomes a path`() {
        val outside = File(folder, "app/secret").apply {
            parentFile!!.mkdirs()
            writeText("not a download")
        }
        for (unsafe in listOf("../secret", "..", ".", "", "a/b", "a\\b", "a.part", "a b", "\u0000")) {
            assertThrows(unsafe, IllegalArgumentException::class.java) { files.part(unsafe) }
            assertThrows(unsafe, IllegalArgumentException::class.java) { files.promote(unsafe) }
            assertNull(unsafe, files.finished(unsafe))
            assertEquals(unsafe, 0L, files.partBytes(unsafe))
            files.delete(unsafe)
            files.deletePart(unsafe)
        }
        assertEquals("not a download", outside.readText())
        assertTrue(files.ids().isEmpty())
    }

    @Test
    fun `one track can be removed, or everything`() {
        for (id in listOf("a", "b", "c")) files.part(id).writeBytes(ByteArray(10))
        files.promote("a")
        files.promote("b")

        files.delete("a")
        files.delete("c")
        assertEquals(setOf("b"), files.ids())
        assertEquals(10L, files.bytesUsed())

        files.deleteAll()
        assertTrue(files.ids().isEmpty())
        assertEquals(0L, files.bytesUsed())
        // And it can be used again afterwards.
        files.part("d").writeBytes(ByteArray(5))
        assertEquals(5L, files.bytesUsed())
    }

    @Test
    fun `free room is asked of the volume, also before the folder exists`() {
        assertEquals(123_456L, files.freeBytes())
        var asked: File? = null
        OfflineFiles(root) { asked = it; 1L }.freeBytes()
        assertEquals("the nearest folder that exists", folder, asked)
    }
}

/** The choices about downloads. */
class OfflineSettingsTest {
    private val folder: File = Files.createTempDirectory("kima-settings").toFile()
    private val file = File(folder, "offline.preferences_pb")

    @After
    fun close() {
        folder.deleteRecursively()
    }

    private fun open(scope: CoroutineScope) = OfflineSettings(PreferenceDataStoreFactory.create(scope = scope) { file }, scope)

    @Test
    fun `downloads start out on Wi-Fi only, at the original quality, within ten gigabytes`() = runBlocking {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        val settings = open(scope)

        assertEquals(OfflinePreferences(wifiOnly = true, limitBytes = 10L * 1024 * 1024 * 1024, quality = Quality.Original), settings.current())
        assertEquals(true, settings.wifiOnly.value)
        assertEquals(OfflineSettings.DEFAULT_LIMIT_BYTES, settings.limitBytes.value)
        assertEquals(Quality.Original, settings.quality.value)
        scope.coroutineContext.job.cancelAndJoin()
    }

    @Test
    fun `choices are kept for the next start`() = runBlocking {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        val settings = open(scope)
        settings.setWifiOnly(false)
        settings.setLimitBytes(2_000_000_000)
        settings.setQuality(Quality.High)
        withTimeout(10_000) {
            settings.wifiOnly.first { !it }
            settings.limitBytes.first { it == 2_000_000_000L }
            settings.quality.first { it == Quality.High }
        }
        scope.coroutineContext.job.cancelAndJoin()

        val later = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        val again = open(later)

        assertEquals(OfflinePreferences(wifiOnly = false, limitBytes = 2_000_000_000, quality = Quality.High), again.current())
        withTimeout(10_000) { again.quality.first { it == Quality.High } }
        later.coroutineContext.job.cancelAndJoin()
    }

    @Test
    fun `no limit is a choice of its own, not the default`() = runBlocking {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        val settings = open(scope)

        settings.setLimitBytes(null)
        assertNull(settings.current().limitBytes)
        withTimeout(10_000) { settings.limitBytes.first { it == null } }

        settings.setLimitBytes(-5)
        assertEquals(0L, settings.current().limitBytes)
        scope.coroutineContext.job.cancelAndJoin()
    }
}
