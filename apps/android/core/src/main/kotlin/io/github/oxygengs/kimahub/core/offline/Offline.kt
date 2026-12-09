package io.github.oxygengs.kimahub.core.offline

import androidx.room.withTransaction
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.model.PlaylistDetail
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.withContext

/** What asking to keep something did. */
enum class SaveResult {
    /** It is kept; what is not on the device yet is waiting to be downloaded. */
    Saved,

    /** The account may not keep music on a device. Nothing was changed. */
    NotAllowed,

    /** There was no track in it that can be played. Nothing was changed. */
    NothingToSave,
}

/**
 * A saved album, playlist, single track or podcast episode as a screen lists it. [bytes] is what it
 * takes on disk now. For an episode [refId] is the episode's id, [subtitle] the show's name, and
 * [tracks] is 1.
 */
data class SavedGroupView(
    val key: String,
    val kind: GroupKind,
    val refId: String,
    val title: String,
    val subtitle: String,
    val coverArt: String?,
    val tracks: Int,
    val done: Int,
    val failed: Int,
    /** Tracks the server no longer has. */
    val gone: Int,
    val bytes: Long,
) {
    val complete: Boolean get() = tracks > 0 && done == tracks
}

/**
 * Music kept on the device: what the screens save, remove and list, and where the player finds a file
 * to play without a connection.
 *
 * The person saves groups: an album, a playlist, or one track. A track is on the device as long as at
 * least one group needs it, so removing an album leaves a track that a saved playlist also has. Saving
 * only notes what is wanted and calls [kick]; the bytes are fetched by [Downloader], which the app runs
 * in the background.
 *
 * A podcast episode can be kept as well, under the same permission, limit and connection rules, and is
 * listed as a group of its own kind. In [trackStates] and for [localFile] it goes by the name
 * [SpokenIds.episode] gives it, never by its bare id. Audiobooks are not kept: they are streamed.
 *
 * [account] is the signed-in account, or null when the device is not linked. Whether music may be kept
 * at all is the account's `canKeepOffline`: the server cannot enforce it, so the app follows it here.
 */
class Offline(
    private val db: OfflineDb,
    private val files: OfflineFiles,
    private val settings: OfflineSettings,
    private val account: () -> Account?,
    scope: CoroutineScope,
    private val now: () -> Long = System::currentTimeMillis,
    private val kick: () -> Unit = {},
) : SessionCleanup {
    @Volatile
    private var statesKnown = false

    /**
     * Every track that is saved or on its way, by id: for a small mark next to a track anywhere in the
     * app. One map for all screens, kept up to date from the database; a track that is not in it is not
     * saved.
     */
    val trackStates: StateFlow<Map<String, SavedState>> = db.tracks().states()
        .map { rows -> rows.associate { it.trackId to it.state } }
        .onEach { statesKnown = true }
        .stateIn(scope, SharingStarted.Eagerly, emptyMap())

    val groups: Flow<List<SavedGroupView>> = db.groups().progress().map { rows ->
        rows.map {
            SavedGroupView(
                key = it.group.key,
                kind = it.group.kind,
                refId = it.group.refId,
                title = it.group.title,
                subtitle = it.group.subtitle,
                coverArt = it.group.coverArt,
                tracks = it.tracks,
                done = it.done,
                failed = it.failed,
                gone = it.gone,
                bytes = it.bytes,
            )
        }
    }

    /** Bytes on disk, unfinished downloads included. */
    val bytesUsed: Flow<Long> = db.tracks().bytesUsed()

    fun isSaved(groupKey: String): Flow<Boolean> = db.groups().exists(groupKey)

    suspend fun saveAlbum(detail: AlbumDetail): SaveResult = save(
        SavedGroup(GroupKind.ALBUM.key(detail.album.id), GroupKind.ALBUM, detail.album.id, detail.album.title, detail.album.artistName, detail.album.coverArt, now()),
        detail.tracks,
    )

    suspend fun savePlaylist(detail: PlaylistDetail): SaveResult = save(describe(detail), detail.tracks)

    suspend fun saveTrack(track: Track): SaveResult = save(
        SavedGroup(GroupKind.TRACK.key(track.id), GroupKind.TRACK, track.id, track.title, track.artistName, track.coverArt, now()),
        listOf(track),
    )

    /**
     * Keeps one podcast episode. The file is taken as the server has it, whatever quality is chosen for
     * music. Asking again for an episode that was given up on, or is gone, puts it back in the queue.
     */
    suspend fun saveEpisode(episode: Episode): SaveResult {
        if (account()?.canKeepOffline == false) return SaveResult.NotAllowed
        val name = SpokenIds.episode(episode.id)
        if (!OfflineFiles.canKeep(name) || episode.podcastId.isBlank()) return SaveResult.NothingToSave
        val key = GroupKind.EPISODE.key(episode.id)
        // Where the person stopped is not part of what is kept: it changes, and the server is asked for it.
        val json = KimaJson.encodeToString(Episode.serializer(), episode.copy(progress = null))
        var queued = false
        db.withTransaction {
            val before = db.groups().get(key)
            db.groups().put(SavedGroup(key, GroupKind.EPISODE, episode.id, episode.title, episode.podcastTitle, episode.cover, before?.addedAt ?: now()))
            db.groups().clearMembers(key)
            db.groups().addMembers(listOf(GroupTrack(key, 0, name)))
            val row = db.tracks().get(name)
            when {
                row == null -> {
                    db.tracks().add(SavedTrack(trackId = name, json = json, quality = AS_IT_IS, state = SavedState.QUEUED, addedAt = now()))
                    queued = true
                }
                else -> {
                    if (row.json != json) db.tracks().describe(name, json)
                    if (row.state == SavedState.GONE && db.tracks().requeueGone(name) > 0) queued = true
                }
            }
        }
        if (queued) kick()
        return SaveResult.Saved
    }

    /** Stops keeping one episode. */
    suspend fun removeEpisode(episodeId: String) = remove(GroupKind.EPISODE.key(episodeId))

    /**
     * Stops keeping every episode of one show: called when the account stops following it. The server
     * would refuse the audio from then on anyway, and what is kept should be what the person follows.
     */
    suspend fun removeEpisodesOf(podcastId: String) {
        db.tracks().episodes().filter { it.episode()?.podcastId == podcastId }.forEach { row ->
            SpokenIds.episodeId(row.trackId)?.let { removeEpisode(it) }
        }
    }

    /** Every episode that can be played without a connection, the newest download first. */
    suspend fun downloadedEpisodes(): List<Episode> = db.tracks().downloadedEpisodes().mapNotNull { it.episode() }

    /** The saved episode with [episodeId] as it was described when it was kept, or null. */
    suspend fun savedEpisode(episodeId: String): Episode? = db.tracks().get(SpokenIds.episode(episodeId))?.episode()

    /** Stops keeping a group. Tracks that no other group needs leave the device with it. */
    suspend fun remove(groupKey: String) {
        val released = db.withTransaction {
            db.groups().delete(groupKey)
            db.groups().clearMembers(groupKey)
            dropUnneeded()
        }
        deleteFiles(released)
    }

    /** Puts every track that was given up on back in the queue. */
    suspend fun retryFailed() {
        if (db.tracks().retryFailed() > 0) kick()
    }

    /** The tracks of a saved group in its order, whether they are on the device yet or not. */
    suspend fun tracksOf(groupKey: String): List<Track> = db.tracks().ofGroup(groupKey).mapNotNull { it.track() }

    /** The episode of a saved group of the kind [GroupKind.EPISODE], or null. */
    suspend fun episodeOf(groupKey: String): Episode? = db.tracks().ofGroup(groupKey).firstNotNullOfOrNull { it.episode() }

    /** Every track that can be played without a connection, the newest download first. */
    suspend fun downloadedTracks(): List<Track> = db.tracks().downloaded().mapNotNull { it.track() }

    /**
     * The file to play [trackId] from, or null when the track is not on the device. Does not wait for
     * anything, so the player may ask on the thread that loads its media.
     *
     * In the first moment after the app started, before the database was read, the file's presence
     * alone answers: a file without `.part` is always a whole download.
     */
    fun localFile(trackId: String): File? {
        if (statesKnown && trackStates.value[trackId] != SavedState.DONE) return null
        return files.finished(trackId)
    }

    /**
     * Removes every download when the account may no longer keep music on a device. What waits in the
     * outbox stays: likes and plays are the account's own and still have to reach the server. Call it
     * after every refresh of the account.
     */
    suspend fun enforcePermission() {
        if (account()?.canKeepOffline != false) return
        db.withTransaction {
            db.tracks().clear()
            db.groups().clearGroups()
            db.groups().clearAllMembers()
            db.notes().clear()
        }
        withContext(Dispatchers.IO) { files.deleteAll() }
    }

    /** The device was unlinked: every file and every row goes, the outbox included. */
    override suspend fun clear() = withContext(Dispatchers.IO) {
        db.clearAllTables()
        files.deleteAll()
    }

    /** What the server now says a saved album holds. Does nothing when the album is no longer saved. */
    internal suspend fun follow(detail: AlbumDetail) {
        val album = detail.album
        store(SavedGroup(GroupKind.ALBUM.key(album.id), GroupKind.ALBUM, album.id, album.title, album.artistName, album.coverArt, now()), detail.tracks, fromServer = true)
    }

    internal suspend fun follow(detail: PlaylistDetail) {
        store(describe(detail), detail.tracks, fromServer = true)
    }

    private fun describe(detail: PlaylistDetail): SavedGroup {
        val playlist = detail.playlist
        val cover = playlist.covers.firstOrNull() ?: detail.tracks.firstNotNullOfOrNull { it.coverArt }
        return SavedGroup(GroupKind.PLAYLIST.key(playlist.id), GroupKind.PLAYLIST, playlist.id, playlist.name, playlist.ownerName, cover, now())
    }

    private suspend fun save(group: SavedGroup, tracks: List<Track>): SaveResult {
        if (account()?.canKeepOffline == false) return SaveResult.NotAllowed
        if (tracks.none { it.playable && OfflineFiles.isSafe(it.id) }) return SaveResult.NothingToSave
        store(group, tracks, fromServer = false)
        return SaveResult.Saved
    }

    /**
     * Makes [group] need exactly [tracks], in that order. New tracks are queued at the quality chosen
     * now; tracks the group had before and has no more are released.
     *
     * A track that cannot be played is not fetched. One that is already on the device is kept all the
     * same: the copy here still plays, whatever happened to the server's file.
     *
     * [fromServer] says the list was just read from the server, by [OfflineSync]. Then a group that was
     * removed in the meantime is not brought back, and a track the server could not deliver is not
     * asked for again on every comparison; saving by hand does ask again.
     */
    private suspend fun store(group: SavedGroup, tracks: List<Track>, fromServer: Boolean) {
        val quality = settings.current().quality.wire
        var queued = false
        val released = db.withTransaction {
            val before = db.groups().get(group.key)
            if (fromServer && before == null) return@withTransaction emptyList()
            val candidates = tracks.filter { OfflineFiles.isSafe(it.id) }.distinctBy { it.id }
            val known = candidates.map { it.id }.chunked(IDS_PER_QUERY).flatMap { db.tracks().among(it) }.associateBy { it.trackId }
            val wanted = candidates.filter { it.playable || it.id in known }

            db.groups().put(group.copy(addedAt = before?.addedAt ?: group.addedAt, checkedAt = if (fromServer) now() else 0))
            db.groups().clearMembers(group.key)
            db.groups().addMembers(wanted.mapIndexed { position, track -> GroupTrack(group.key, position, track.id) })
            for (track in wanted) {
                val json = KimaJson.encodeToString(Track.serializer(), track)
                val row = known[track.id]
                if (row == null) {
                    db.tracks().add(SavedTrack(trackId = track.id, json = json, quality = quality, state = SavedState.QUEUED, addedAt = now()))
                    queued = true
                    continue
                }
                if (row.json != json) db.tracks().describe(track.id, json)
                if (row.state == SavedState.GONE && !fromServer && db.tracks().requeueGone(track.id) > 0) queued = true
            }
            dropUnneeded()
        }
        deleteFiles(released)
        if (queued) kick()
    }

    /** Inside a transaction: removes the rows of tracks no group needs, and names them so their files can go. */
    private suspend fun dropUnneeded(): List<String> {
        val unneeded = db.tracks().unneeded()
        if (unneeded.isNotEmpty()) db.tracks().deleteUnneeded()
        return unneeded
    }

    /** After the rows are gone: a download that is still writing notices the missing row and stops by itself. */
    private suspend fun deleteFiles(trackIds: List<String>) {
        if (trackIds.isNotEmpty()) withContext(Dispatchers.IO) { trackIds.forEach(files::delete) }
    }

    /** Null for a row written by a version of the app whose track this one cannot read, and for an episode. */
    private fun SavedTrack.track(): Track? =
        if (SpokenIds.isEpisode(trackId)) null else runCatching { KimaJson.decodeFromString(Track.serializer(), json) }.getOrNull()

    private fun SavedTrack.episode(): Episode? =
        if (SpokenIds.isEpisode(trackId)) runCatching { KimaJson.decodeFromString(Episode.serializer(), json) }.getOrNull() else null

    private companion object {
        /** SQLite takes a limited number of values in one question. */
        const val IDS_PER_QUERY = 500

        /** What an episode's row says for quality: there is no choice, the file is taken as the server has it. */
        const val AS_IT_IS = "original"
    }
}
