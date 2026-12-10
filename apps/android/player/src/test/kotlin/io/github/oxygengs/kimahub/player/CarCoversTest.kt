package io.github.oxygengs.kimahub.player

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.Signature
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.os.Process
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import java.io.File
import java.io.FileNotFoundException
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.GraphicsMode
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import java.io.ByteArrayOutputStream

/**
 * Pictures for a car: what the address of one gives away (nothing), who may open one, and that only a
 * picture the library showed is ever fetched.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CarCoversTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val kima = FakeKima()
    private val served = FakeLibrary(kima)
    private var connection: ServerConnection? = ConnectionFactory(ConnectionFactory.baseClient(), ClientIdentity("test")).open(ServerAddress.of(kima.server.url("/")), key = { THE_KEY })
    private val onDevice = HashMap<String, File>()
    private val covers by lazy { covers() }
    private var letIn = true
    private val provider by lazy {
        Robolectric.buildContentProvider(CoverProvider::class.java).create(AUTHORITY).get().also { it.access = CoverProvider.Access(covers) { _, _, _ -> letIn } }
    }

    private fun covers() = CarCovers(AUTHORITY, File(folder.root, "car-covers"), File(folder.root, "names"), { connection }, { onDevice[it] })

    @After
    fun close() = kima.close()

    private fun coverRequests() = kima.requests.filter { it.url.encodedPath == "/api/library/cover-art" }

    private fun read(uri: Uri): ByteArray = ParcelFileDescriptor.AutoCloseInputStream(provider.openFile(uri, "r")).use { it.readBytes() }

    @Test
    fun `the address of a picture names neither the server, nor the key, nor the cover`() {
        val uri = covers.uriFor("cover-al1")!!

        assertEquals("content", uri.scheme)
        assertEquals(AUTHORITY, uri.authority)
        assertTrue(uri.toString(), Regex("content://$AUTHORITY/[0-9a-f]{32}").matches(uri.toString()))
        listOf(THE_KEY, kima.server.hostName, kima.server.port.toString(), "cover-al1", "api").forEach { assertFalse("$uri says $it", uri.toString().contains(it)) }
        assertEquals("The same cover has the same address", uri, covers.uriFor("cover-al1"))
        assertNotEquals(uri, covers.uriFor("cover-al2"))
        assertNull(covers.uriFor(null))
        assertNull(covers.uriFor(" "))
    }

    @Test
    fun `the app fetches the picture itself, with the key in its header, and hands over the bytes`() {
        val uri = covers.uriFor("cover-al1")!!

        assertArrayEquals(FakeLibrary.PICTURE, read(uri))

        val asked = coverRequests().single()
        assertEquals("cover-al1", asked.url.queryParameter("url"))
        assertEquals("320", asked.url.queryParameter("size"))
        assertEquals(THE_KEY, asked.headers["X-API-Key"])
        assertFalse("The key is in the header only", asked.url.toString().contains(THE_KEY))
        // A second look costs the server nothing.
        assertArrayEquals(FakeLibrary.PICTURE, read(uri))
        assertEquals(1, coverRequests().size)
    }

    @Test
    fun `a podcast's picture is fetched from its own route`() {
        assertArrayEquals(FakeLibrary.PICTURE, read(covers.uriFor("/podcasts/pod1/cover")!!))
        assertEquals("/api/podcasts/pod1/cover", kima.requests.single().url.encodedPath)
    }

    @Test
    fun `a name that was never handed out opens nothing, and nothing is asked of the server`() {
        covers.uriFor("cover-al1")
        val madeUp = listOf(
            "content://$AUTHORITY/${"0".repeat(32)}",
            "content://$AUTHORITY/cover-al1",
            "content://$AUTHORITY/..%2F..%2Fnames",
            "content://$AUTHORITY/../names",
            "content://$AUTHORITY/",
            "content://$AUTHORITY/${"0".repeat(32)}/more",
            "content://elsewhere/${covers.uriFor("cover-al1")!!.lastPathSegment}",
        )

        madeUp.forEach { address -> assertThrows(address, FileNotFoundException::class.java) { provider.openFile(Uri.parse(address), "r") } }
        assertEquals(0, kima.requests.size)
    }

    @Test
    fun `a secret of another installation gives other names`() {
        val elsewhere = CarCovers(AUTHORITY, File(folder.root, "other"), File(folder.root, "other-names"), { connection })

        assertNotEquals(covers.uriFor("cover-al1"), elsewhere.uriFor("cover-al1"))
        // And the name of this one is not served there.
        assertNull(elsewhere.open(covers.uriFor("cover-al1")!!))
    }

    @Test
    fun `after a restart of the app a picture that is still kept is served, and its name is the same`() {
        val uri = covers.uriFor("cover-al1")!!
        read(uri)
        val restarted = covers()

        assertArrayEquals(FakeLibrary.PICTURE, restarted.open(uri)!!.readBytes())
        assertEquals(uri, restarted.uriFor("cover-al1"))
        // One that was named and never fetched is not known any more: the car asks the library again.
        val unseen = covers.uriFor("cover-al2")!!
        assertNull(covers().open(unseen))
        assertEquals(1, coverRequests().size)
    }

    @Test
    fun `a cover that is saved for offline use is served from the device`() {
        onDevice["cover-al3"] = folder.newFile("saved-cover").apply { writeBytes(byteArrayOf(1, 2, 3)) }
        connection = null

        assertArrayEquals(byteArrayOf(1, 2, 3), read(covers.uriFor("cover-al3")!!))
        assertEquals(0, kima.requests.size)
    }

    @Test
    fun `a picture the server does not have, or cannot be asked for, is simply not there`() {
        served.failing["/api/library/cover-art"] = 404
        val uri = covers.uriFor("cover-al1")!!

        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
        assertEquals("Nothing half is left behind", emptyList<String>(), File(folder.root, "car-covers").list().orEmpty().toList())

        kima.close()
        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
        connection = null
        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
    }

    @Test
    fun `unlinking forgets the pictures and their names`() {
        val uri = covers.uriFor("cover-al1")!!
        read(uri)

        runBlocking { covers.clear() }

        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
        assertNotEquals("The next account's covers get other names", uri, covers.uriFor("cover-al1"))
    }

    @Test
    fun `a caller that may not browse the library gets no picture, and nobody may write`() {
        val uri = covers.uriFor("cover-al1")!!
        assertThrows(SecurityException::class.java) { provider.openFile(uri, "w") }
        assertThrows(SecurityException::class.java) { provider.openFile(uri, "rw") }

        letIn = false

        assertThrows(SecurityException::class.java) { provider.openFile(uri, "r") }
        assertEquals(0, kima.requests.size)
        assertNull(provider.query(uri, null, null, null, null))
        assertNull(provider.insert(uri, null))
        assertEquals(0, provider.delete(uri, null, null))
        assertEquals(0, provider.update(uri, null, null, null))
    }

    @Test
    fun `the folder of pictures stays small`() {
        val kept = File(folder.root, "car-covers").apply { mkdirs() }
        repeat(CarCovers.MOST_FILES) { File(kept, "%032x".format(it)).apply { writeBytes(byteArrayOf(1)) }.setLastModified(1_000L * it) }

        read(covers.uriFor("cover-al1")!!)

        val left = kept.list()!!
        assertTrue("${left.size} pictures", left.size <= CarCovers.MOST_FILES * 3 / 4 + 1)
        assertTrue("The newest is kept", covers.uriFor("cover-al1")!!.lastPathSegment in left)
        assertFalse("The oldest went first", "%032x".format(0) in left)
    }

    // ---- Who is let in ----

    private val trust = CallerTrust(context, ownUid = Process.myUid())

    private fun install(name: String, uid: Int, certificate: ByteArray) {
        @Suppress("DEPRECATION")
        val info = PackageInfo().apply {
            packageName = name
            signatures = arrayOf(Signature(certificate))
            signingInfo = android.content.pm.SigningInfo().also { shadowOf(it).setSignatures(arrayOf(Signature(certificate))) }
            applicationInfo = android.content.pm.ApplicationInfo().apply { packageName = name; this.uid = uid }
        }
        shadowOf(context.packageManager).installPackage(info)
        shadowOf(context.packageManager).setPackagesForUid(uid, name)
    }

    @Test
    fun `the app itself, the system, and what the system vouches for are let in`() {
        assertTrue(trust.trusted(context.packageName, Process.myUid(), vouched = false))
        assertTrue(trust.trusted("android", Process.SYSTEM_UID, vouched = false))
        assertTrue(trust.trusted("some.listener", 10_777, vouched = true))
    }

    @Test
    fun `an unknown app is not let in, and neither is one that only carries a known name`() {
        install("some.app", 10_500, byteArrayOf(1, 2, 3))
        install("com.google.android.projection.gearhead", 10_501, byteArrayOf(4, 5, 6))

        assertFalse(trust.trusted("some.app", 10_500, vouched = false))
        assertFalse("A copy signed by someone else", trust.trusted("com.google.android.projection.gearhead", 10_501, vouched = false))
        assertFalse("A name that is not the caller's own", trust.trusted("com.google.android.projection.gearhead", 10_500, vouched = false))
        assertFalse(trust.trusted(null, 10_500, vouched = false))
        assertFalse(trust.trusted("not.installed", 10_999, vouched = false))
    }

    @Test
    fun `the car's app is told by the certificate it is signed with`() {
        // The real certificates are not in this repository, so the rule is tried with a list of its own:
        // a known name is let in exactly when the digest of its certificate is one of those listed for it.
        val certificate = byteArrayOf(7, 7, 7)
        install("com.google.android.projection.gearhead", 10_600, certificate)
        install("some.app", 10_601, certificate)
        val listed = CallerTrust(context, Process.myUid(), mapOf("com.google.android.projection.gearhead" to setOf(CallerTrust.sha256(certificate))))

        assertTrue(listed.trusted("com.google.android.projection.gearhead", 10_600, vouched = false))
        assertFalse("The same certificate under another name", listed.trusted("some.app", 10_601, vouched = false))
        assertFalse("With the real list this certificate is nobody's", trust.trusted("com.google.android.projection.gearhead", 10_600, vouched = false))
        assertEquals(setOf("com.google.android.projection.gearhead", "com.google.android.wearable.app", "com.google.android.googlequicksearchbox", "com.google.android.carassistant"), CallerTrust.KNOWN.keys)
        assertEquals("039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81", CallerTrust.sha256(byteArrayOf(1, 2, 3)))
        assertTrue(CallerTrust.KNOWN.values.flatten().all { Regex("[0-9a-f]{64}").matches(it) })
    }

    @Test
    fun `an app signed like the system itself is let in`() {
        val platform = byteArrayOf(9, 9, 9)
        install("android", Process.SYSTEM_UID, platform)
        install("com.android.car.media", 10_700, platform)
        install("com.other.media", 10_701, byteArrayOf(8))

        assertTrue(trust.trusted("com.android.car.media", 10_700, vouched = false))
        assertFalse(trust.trusted("com.other.media", 10_701, vouched = false))
    }


    @Test
    fun `a wide picture kept by an earlier version is made square when it is opened again`() {
        val uri = covers.uriFor("cover-kept")!!
        val name = uri.lastPathSegment!!
        File(folder.root, "car-covers").apply { mkdirs() }.resolve(name).writeBytes(png(60, 20))

        assertSquareMiddle(read(uri), 20)
        assertTrue("Nothing was fetched for it", coverRequests().isEmpty())
    }
    private companion object {
        const val AUTHORITY = "test.covers"
        const val THE_KEY = "the-device-key"
    }

    private fun png(width: Int, height: Int): ByteArray {
        val picture = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        // Red at the sides, green in the middle: a square crop keeps only green.
        for (x in 0 until width) for (y in 0 until height) {
            val side = if (width >= height) minOf(x, width - 1 - x) < (width - height) / 2 else minOf(y, height - 1 - y) < (height - width) / 2
            picture.setPixel(x, y, if (side) Color.RED else Color.GREEN)
        }
        return ByteArrayOutputStream().also { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    }

    private fun assertSquareMiddle(bytes: ByteArray, side: Int) {
        val picture = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        assertEquals(side, picture.width)
        assertEquals(side, picture.height)
        listOf(0 to 0, side - 1 to side - 1, side / 2 to side / 2).forEach { (x, y) ->
            val pixel = picture.getPixel(x, y)
            assertTrue("($x,$y) is from the middle", Color.green(pixel) > 200 && Color.red(pixel) < 60)
        }
    }

    @Test
    fun `a wide picture reaches the car as its square middle, not stretched`() {
        served.picture = png(60, 20)

        assertSquareMiddle(read(covers.uriFor("cover-wide")!!), 20)
    }

    @Test
    fun `a tall picture reaches the car as its square middle, not stretched`() {
        served.picture = png(20, 60)

        assertSquareMiddle(read(covers.uriFor("cover-tall")!!), 20)
    }

    @Test
    fun `a square picture is handed over byte for byte`() {
        val square = png(30, 30)
        served.picture = square

        assertArrayEquals(square, read(covers.uriFor("cover-square")!!))
    }

    @Test
    fun `a wide cover saved on the device reaches the car square, and the saved file is left as it is`() {
        val wide = png(60, 20)
        val saved = folder.newFile("saved-wide").apply { writeBytes(wide) }
        onDevice["cover-saved-wide"] = saved

        assertSquareMiddle(read(covers.uriFor("cover-saved-wide")!!), 20)
        assertArrayEquals(wide, saved.readBytes())
        assertTrue("Nothing was fetched for it", coverRequests().isEmpty())
    }
}
