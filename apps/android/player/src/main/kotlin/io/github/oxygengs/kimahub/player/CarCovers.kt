package io.github.oxygengs.kimahub.player

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.session.MediaSessionManager
import android.net.Uri
import android.os.Binder
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.Process
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import okhttp3.Request
import okio.buffer
import okio.sink

/**
 * Pictures for a car. A car draws the tree itself, in its own process, and cannot fetch a cover from the
 * server: that needs the device's key, which never leaves the app. So an entry of the tree names its
 * picture by an address of the app's own, `content://<app>.covers/<name>`, and when the car opens it
 * ([CoverProvider]) the app fetches the picture with its own connection and hands over the bytes.
 *
 * The name says nothing about the server or the cover: it is a keyed digest of the cover's reference,
 * made with a secret that only this installation has, so a name cannot be made up for a cover the tree
 * never showed. Only names that were handed out are served: those of this run of the app ([known]), and
 * those whose picture is still in the folder from an earlier run.
 *
 * A cover that is saved for offline use is served from there. Anything else is fetched once and kept in
 * the app's cache folder, a few hundred pictures at most.
 *
 * [connection] is the signed-in server, or null when the device is not linked. [local] gives the file of
 * a cover that is on the device.
 */
class CarCovers(
    private val authority: String,
    private val folder: File,
    private val secretFile: File,
    private val connection: () -> ServerConnection?,
    private val local: (reference: String) -> File? = { null },
) : SessionCleanup {
    private val known = Remembered<String, String>(MOST_KNOWN)

    @Volatile
    private var secret: ByteArray? = null

    /** The address a car can open for the cover [reference], or null when there is no cover. */
    fun uriFor(reference: String?): Uri? {
        if (reference.isNullOrBlank()) return null
        val name = name(reference)
        known[name] = reference
        return Uri.Builder().scheme("content").authority(authority).appendPath(name).build()
    }

    /**
     * The file of the picture [uri] names, fetched now when it has to be. Null when the address is not
     * one that was handed out, or the picture cannot be had. Waits for the server: not for the main thread.
     */
    fun open(uri: Uri): File? {
        if (uri.scheme != "content" || uri.authority != authority) return null
        val name = uri.pathSegments.singleOrNull()?.takeIf { NAME.matches(it) } ?: return null
        val reference = known[name]
        val kept = File(folder, name)
        reference?.let(local)?.takeIf { it.isFile }?.let { saved ->
            // A square cover is handed over as it is; another shape gets a square copy, as a fetched one does.
            if (Square.isSquareOrUnknown(saved)) return saved
            if (kept.isFile) return kept
            return if (Square.copy(saved, kept, folder)) kept else saved
        }
        if (kept.isFile) {
            // Kept by an earlier version of the app, before covers were made square.
            Square.inPlace(kept)
            // Opened again: it is not among the first to go when the folder is made smaller.
            kept.setLastModified(System.currentTimeMillis())
            return kept
        }
        // Never shown by the tree, or shown before the app was unlinked: nothing is fetched for it.
        if (reference == null) return null
        val server = connection() ?: return null
        return if (fetch(server, reference, kept)) kept else null
    }

    /** The device was unlinked: the pictures and the names belonged to the account that was signed in. */
    override suspend fun clear() {
        known.clear()
        folder.deleteRecursively()
        synchronized(this) {
            secretFile.delete()
            secret = null
        }
    }

    private fun fetch(server: ServerConnection, reference: String, into: File): Boolean {
        val part = File(folder, "${into.name}.${System.nanoTime()}$PART")
        try {
            server.http.newCall(Request.Builder().url(server.coverUrl(reference, PIXELS)).build()).execute().use { response ->
                if (!response.isSuccessful) return false
                if (!folder.isDirectory && !folder.mkdirs() && !folder.isDirectory) return false
                val source = response.body.source()
                part.sink().buffer().use { out ->
                    var written = 0L
                    while (true) {
                        val read = source.read(out.buffer, CHUNK_BYTES)
                        if (read == -1L) break
                        written += read
                        // Not a cover: nothing the server makes at this size is anywhere near as large.
                        if (written > MAX_BYTES) return false
                        out.emitCompleteSegments()
                    }
                }
            }
            // A car draws every cover in a square and stretches one of another shape to fill it.
            Square.inPlace(part)
            Files.move(part.toPath(), into.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            trim()
            return true
        } catch (_: IOException) {
            return false
        } finally {
            part.delete()
        }
    }

    /** Keeps the folder small: when it is over [MOST_FILES], the pictures opened longest ago go. */
    private fun trim() {
        val files = folder.listFiles()?.filter { !it.name.endsWith(PART) } ?: return
        if (files.size <= MOST_FILES) return
        files.sortedBy { it.lastModified() }.take(files.size - MOST_FILES * 3 / 4).forEach { it.delete() }
    }

    private fun name(reference: String): String {
        val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(secret(), "HmacSHA256")) }
        return mac.doFinal(reference.toByteArray()).take(NAME_BYTES).joinToString("") { "%02x".format(it) }
    }

    private fun secret(): ByteArray {
        secret?.let { return it }
        return synchronized(this) {
            secret ?: run {
                val stored = runCatching { secretFile.takeIf { it.isFile }?.readBytes() }.getOrNull()?.takeIf { it.size == SECRET_BYTES }
                val made = stored ?: ByteArray(SECRET_BYTES).also { fresh ->
                    SecureRandom().nextBytes(fresh)
                    // When it cannot be stored, the names simply change with the next start of the app.
                    runCatching {
                        secretFile.parentFile?.mkdirs()
                        secretFile.writeBytes(fresh)
                    }
                }
                secret = made
                made
            }
        }
    }

    /**
     * Makes a picture square by keeping its middle, the way the app's own screens show a cover. A car stretches
     * a picture of another shape to fill its square tile. Bytes that are not a picture are left as they are.
     */
    internal object Square {
        fun isSquareOrUnknown(file: File): Boolean {
            val (width, height) = size(file) ?: return true
            return width == height
        }

        /** Replaces [file] with its square middle when it has another shape. */
        fun inPlace(file: File) {
            if (isSquareOrUnknown(file)) return
            val cropped = File(file.path + ".square")
            try {
                if (write(file, cropped)) Files.move(cropped.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
            } finally {
                cropped.delete()
            }
        }

        /** Writes the square middle of [from] to [into]. False when [from] cannot be read as a picture. */
        fun copy(from: File, into: File, folder: File): Boolean {
            if (!folder.isDirectory && !folder.mkdirs() && !folder.isDirectory) return false
            val part = File(folder, "${into.name}.${System.nanoTime()}$PART")
            try {
                if (!write(from, part)) return false
                Files.move(part.toPath(), into.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
                return true
            } catch (_: IOException) {
                return false
            } finally {
                part.delete()
            }
        }

        private fun size(file: File): Pair<Int, Int>? {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            runCatching { BitmapFactory.decodeFile(file.path, bounds) }
            return if (bounds.outWidth > 0 && bounds.outHeight > 0) bounds.outWidth to bounds.outHeight else null
        }

        private fun write(from: File, into: File): Boolean {
            val picture = runCatching { BitmapFactory.decodeFile(from.path) }.getOrNull() ?: return false
            try {
                val side = minOf(picture.width, picture.height)
                val middle = Bitmap.createBitmap(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side)
                try {
                    return into.outputStream().use { middle.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, it) }
                } finally {
                    if (middle !== picture) middle.recycle()
                }
            } catch (_: IOException) {
                return false
            } finally {
                picture.recycle()
            }
        }
    }

    companion object {
        private const val JPEG_QUALITY = 90

        /** A car draws covers as tiles and in lists; the player's own large picture comes with the session. */
        const val PIXELS = 320
        const val MOST_FILES = 400
        private const val MOST_KNOWN = 4_000
        private const val MAX_BYTES = 4L * 1024 * 1024
        private const val CHUNK_BYTES = 16L * 1024
        private const val NAME_BYTES = 16
        private const val SECRET_BYTES = 32
        private const val PART = ".part"
        private val NAME = Regex("[0-9a-f]{${NAME_BYTES * 2}}")

        fun authority(context: Context): String = context.packageName + ".covers"
    }
}

/**
 * Who, besides the app itself, may look into the library through the playback service and open a cover:
 * the system, what the system itself vouches for, and the few apps that show media in a car or on a
 * watch, each told by the certificate it is signed with and not by its name alone.
 */
fun interface Callers {
    /**
     * [packageName] and [uid] are the caller as the system reports it. [vouched] says the system trusts
     * it with media: it holds the permission to control media, or the person made it a notification listener.
     */
    fun trusted(packageName: String?, uid: Int, vouched: Boolean): Boolean
}

class CallerTrust(
    private val context: Context,
    private val ownUid: Int = Process.myUid(),
    /** Package name to the digests of the certificates its releases are signed with. */
    private val known: Map<String, Set<String>> = KNOWN,
) : Callers {
    override fun trusted(packageName: String?, uid: Int, vouched: Boolean): Boolean {
        if (uid == ownUid || uid == Process.SYSTEM_UID || vouched) return true
        val packages = context.packageManager
        // The name must be one of the uid that called: a name alone is only a claim.
        if (packageName == null || packages.getPackagesForUid(uid)?.contains(packageName) != true) return false
        val signed = signatures(packageName)
        if (signed.isEmpty()) return false
        // Signed like the system itself: the media centre and the launcher of a car, the system's own screens.
        val platform = signatures(PLATFORM)
        if (platform.isNotEmpty() && signed.any { it in platform }) return true
        return known[packageName]?.let { listed -> signed.any { it in listed } } == true
    }

    /** The SHA-256 of each certificate [packageName] is signed with, as lower-case hex. Empty when it is not installed. */
    private fun signatures(packageName: String): Set<String> = try {
        val certificates = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val info = context.packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo
            // With one signer: the certificate in use and the ones it was rotated from, which its owner vouched for.
            if (info == null) null else if (info.hasMultipleSigners()) info.apkContentsSigners else info.signingCertificateHistory
        } else {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures
        }
        certificates.orEmpty().filterNotNull().mapTo(HashSet()) { sha256(it.toByteArray()) }
    } catch (_: PackageManager.NameNotFoundException) {
        emptySet()
    }

    companion object {
        private const val PLATFORM = "android"

        fun sha256(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

        /**
         * The apps that show another app's media, by the certificates their releases are signed with.
         * These are the ones Google publishes for media apps to let in (its sample "allowed media browser
         * callers" list). A name that is not here, or a copy signed by someone else, is not let in this way.
         */
        internal val KNOWN: Map<String, Set<String>> = mapOf(
            // Android Auto: the release key and the one it was rotated to.
            "com.google.android.projection.gearhead" to setOf(
                "fdb00c43dbde8b51cb312aa81d3b5fa17713adb94b28f598d77f8eb89daceedf",
                "1ca8dcc0bed3cbd872d2cb791200c0292ca9975768a82d676b8b424fb65b5295",
            ),
            // Wear OS.
            "com.google.android.wearable.app" to setOf("85cd5973541be6f477d847a0bcc6aa2527684b819cd5968529664cb07157b6fe"),
            // The Google app, through which "play … on Kima Hub" arrives.
            "com.google.android.googlequicksearchbox" to setOf("f0fd6c5b410f25cb25c3b53346c8972fae30f8ee7411df910480ad6b2d60db83"),
            // The assistant of a car that runs Android itself.
            "com.google.android.carassistant" to setOf("74b6fbf710e8d90d44d340125889b42306a62c4379d0e5a66220e3a68abf90e2"),
        )
    }
}

/**
 * Hands a car the bytes of a cover, see [CarCovers]. It can be reached from outside the app, because the
 * car's screen is drawn by another app, and so it does as little as can be: it opens pictures for
 * reading, for callers that may browse the library ([Callers]), and answers nothing else. There is
 * nothing to list, and a name that was not handed out opens nothing.
 */
class CoverProvider : ContentProvider() {
    /** What the provider works with. Taken from the app when it is first needed; a test gives its own. */
    class Access(val covers: CarCovers, val callers: Callers)

    @Volatile
    internal var access: Access? = null

    private fun access(): Access? {
        access?.let { return it }
        val app = context?.applicationContext ?: return null
        return runCatching { EntryPointAccessors.fromApplication(app, CoverEntryPoint::class.java) }.getOrNull()
            ?.let { Access(it.carCovers(), it.callers()) }
            ?.also { access = it }
    }

    override fun onCreate(): Boolean = true

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        if (mode != "r") throw SecurityException("Covers are only read")
        val access = access() ?: throw FileNotFoundException("Not ready")
        val uid = Binder.getCallingUid()
        if (!access.callers.trusted(callingPackage, uid, vouched(uid))) throw SecurityException("Not a caller that may see the library")
        // The picture is fetched as the app, not as whoever asked for it.
        val identity = Binder.clearCallingIdentity()
        val file = try {
            access.covers.open(uri)
        } finally {
            Binder.restoreCallingIdentity(identity)
        } ?: throw FileNotFoundException("No such cover")
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    /** Whether the system itself trusts the caller with media, as far as this version of Android can be asked. */
    private fun vouched(uid: Int): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false
        val name = callingPackage ?: return false
        return runCatching {
            context?.getSystemService(MediaSessionManager::class.java)
                ?.isTrustedForMediaControl(MediaSessionManager.RemoteUserInfo(name, Binder.getCallingPid(), uid))
        }.getOrNull() == true
    }

    override fun getType(uri: Uri): String = "image/*"

    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0
}

@EntryPoint
@InstallIn(SingletonComponent::class)
interface CoverEntryPoint {
    fun carCovers(): CarCovers

    fun callers(): Callers
}
