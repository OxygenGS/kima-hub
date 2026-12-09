package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.model.SpokenIds
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * Where the downloaded audio lives: one file per track under `tracks/`, named by the track's id, and
 * the same name with `.part` while it is being downloaded. A finished file is only ever made by renaming
 * a complete `.part`, so a file without that ending is always whole.
 *
 * Podcast episodes live next to them under `episodes/`, named by the episode's id. They are asked for by
 * the name [SpokenIds.episode] gives an episode, so a track and an episode can never be taken for each
 * other, here or in the database, whatever their ids are.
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
    private val episodes = File(root, "episodes")

    /** The folder and the file name for [id], or null when no file may be named after it. */
    private fun place(id: String): Pair<File, String>? {
        val episodeId = SpokenIds.episodeId(id)
        return when {
            episodeId != null -> if (SAFE.matches(episodeId)) episodes to episodeId else null
            SAFE.matches(id) -> tracks to id
            else -> null
        }
    }

    /** The file a download of [trackId] writes to. Throws for an id that is not safe as a file name. */
    fun part(trackId: String): File {
        val (folder, name) = requireNotNull(place(trackId)) { "Not an id that can name a file" }
        if (!folder.isDirectory && !folder.mkdirs() && !folder.isDirectory) throw IOException("The folder for downloads cannot be made")
        return File(folder, name + PART)
    }

    /** The whole file of [trackId], or null when there is none. */
    fun finished(trackId: String): File? = place(trackId)?.let { (folder, name) -> File(folder, name).takeIf { it.isFile } }

    /** Bytes of [trackId] that an unfinished download left behind. */
    fun partBytes(trackId: String): Long = place(trackId)?.let { (folder, name) -> File(folder, name + PART).length() } ?: 0

    /** Makes the finished download of [trackId] the track's file, in one step: it is there whole or not at all. */
    fun promote(trackId: String): File {
        val from = part(trackId)
        val to = File(from.parentFile, from.name.removeSuffix(PART))
        Files.move(from.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        return to
    }

    /** Removes what there is of [trackId], finished or not. */
    fun delete(trackId: String) {
        val (folder, name) = place(trackId) ?: return
        File(folder, name).delete()
        File(folder, name + PART).delete()
    }

    fun deletePart(trackId: String) {
        place(trackId)?.let { (folder, name) -> File(folder, name + PART).delete() }
    }

    fun deleteAll() {
        root.deleteRecursively()
    }

    /** The ids that have a file here, finished or not: tracks by their id, episodes by their [SpokenIds.episode] name. */
    fun ids(): Set<String> =
        tracks.list().orEmpty().map { it.removeSuffix(PART) }.toSet() + episodes.list().orEmpty().map { SpokenIds.episode(it.removeSuffix(PART)) }

    fun bytesUsed(): Long = listOf(tracks, episodes).sumOf { folder -> folder.listFiles().orEmpty().sumOf { it.length() } }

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

        /** Whether a file can be kept for [id]: a safe track id, or the name of an episode whose own id is safe. */
        fun canKeep(id: String): Boolean = SpokenIds.episodeId(id)?.let(SAFE::matches) ?: SAFE.matches(id)
    }
}
