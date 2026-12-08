package io.github.oxygengs.kimahub.core.offline

import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * Where the downloaded audio lives: one file per track under `tracks/`, named by the track's id, and
 * the same name with `.part` while it is being downloaded. A finished file is only ever made by renaming
 * a complete `.part`, so a file without that ending is always whole.
 *
 * [root] is a directory in the app's private storage. Everything here touches the disk: call it from a
 * background thread. [free] says how many bytes the volume of an existing directory can still take; on a
 * device that is the system's own count, which this class does not know how to ask for.
 */
class OfflineFiles(
    private val root: File,
    private val free: (File) -> Long,
) {
    private val tracks = File(root, "tracks")

    /** The file a download of [trackId] writes to. Throws for an id that is not safe as a file name. */
    fun part(trackId: String): File {
        require(isSafe(trackId)) { "Not a track id that can name a file" }
        if (!tracks.isDirectory && !tracks.mkdirs() && !tracks.isDirectory) throw IOException("The folder for downloads cannot be made")
        return File(tracks, trackId + PART)
    }

    /** The whole file of [trackId], or null when there is none. */
    fun finished(trackId: String): File? = if (isSafe(trackId)) File(tracks, trackId).takeIf { it.isFile } else null

    /** Bytes of [trackId] that an unfinished download left behind. */
    fun partBytes(trackId: String): Long = if (isSafe(trackId)) File(tracks, trackId + PART).length() else 0

    /** Makes the finished download of [trackId] the track's file, in one step: it is there whole or not at all. */
    fun promote(trackId: String): File {
        val from = part(trackId)
        val to = File(tracks, trackId)
        Files.move(from.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        return to
    }

    /** Removes what there is of [trackId], finished or not. */
    fun delete(trackId: String) {
        if (!isSafe(trackId)) return
        File(tracks, trackId).delete()
        File(tracks, trackId + PART).delete()
    }

    fun deletePart(trackId: String) {
        if (isSafe(trackId)) File(tracks, trackId + PART).delete()
    }

    fun deleteAll() {
        root.deleteRecursively()
    }

    /** The ids that have a file here, finished or not. */
    fun ids(): Set<String> = tracks.list().orEmpty().map { it.removeSuffix(PART) }.toSet()

    fun bytesUsed(): Long = tracks.listFiles().orEmpty().sumOf { it.length() }

    /** Bytes the volume can still take. */
    fun freeBytes(): Long = free(generateSequence(root) { it.parentFile }.firstOrNull { it.exists() } ?: root)

    companion object {
        private const val PART = ".part"
        private val SAFE = Regex("[A-Za-z0-9_-]+")

        /**
         * Track ids are made by the server and look like `cmb1x…`. A path is still never built from
         * anything else than letters, digits, `_` and `-`: a name with a dot or a slash in it could
         * point outside the folder.
         */
        fun isSafe(trackId: String): Boolean = SAFE.matches(trackId)
    }
}
