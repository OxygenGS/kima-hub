package io.github.oxygengs.kimahub.core.offline

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Embedded
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import kotlinx.coroutines.flow.Flow

/**
 * What is kept on the device for listening without a connection, and what was done without one and
 * still has to be told to the server.
 *
 * This is not the library cache, and it is kept apart from it on purpose: the cache may be thrown away
 * at any time and fetched again, while a download cost the person time and data, and an entry of the
 * outbox exists nowhere else. So a new layout of this database is always converted, never started empty.
 */
@Database(
    entities = [SavedTrack::class, SavedGroup::class, GroupTrack::class, OutboxEntry::class, OfflineNote::class],
    version = 2,
    exportSchema = true,
)
abstract class OfflineDb : RoomDatabase() {
    abstract fun tracks(): SavedTrackDao
    abstract fun groups(): SavedGroupDao
    abstract fun outbox(): OutboxDao
    abstract fun notes(): OfflineNoteDao

    companion object {
        const val FILE_NAME = "offline.db"

        /**
         * Version 2 lets the outbox keep the place in a podcast episode or an audiobook: which show an
         * episode belongs to, the place and the length in seconds, and whether it was heard to the end.
         * Four columns are added, empty for everything that was already waiting; nothing else changes.
         */
        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE outbox ADD COLUMN podcastId TEXT")
                db.execSQL("ALTER TABLE outbox ADD COLUMN position REAL")
                db.execSQL("ALTER TABLE outbox ADD COLUMN duration REAL")
                db.execSQL("ALTER TABLE outbox ADD COLUMN finished INTEGER")
            }
        }

        /** Every conversion there is, for whoever opens the database. */
        val MIGRATIONS: Array<Migration> = arrayOf(MIGRATION_1_2)
    }
}

/** Where a track stands on its way onto the device. */
enum class SavedState {
    /** Waiting for its turn, or for a connection, or for room. */
    QUEUED,

    /** Being downloaded right now. */
    RUNNING,

    /** On the device and playable without a connection. */
    DONE,

    /** Given up on until the person asks again; [SavedTrack.failure] says why. */
    FAILED,

    /** No longer on the server. */
    GONE,
}

/** What the person asked to keep: a whole album, a whole playlist, one track by itself, or one podcast episode. */
enum class GroupKind(private val prefix: String) {
    ALBUM("album"),
    PLAYLIST("playlist"),
    TRACK("track"),
    EPISODE("episode");

    /** The name of the saved group for the album, playlist, track or episode with [id]. */
    fun key(id: String): String = "$prefix/$id"
}

/** [EPISODE_PLACE] and [BOOK_PLACE] are where listening stopped in a podcast episode and in an audiobook. */
enum class OutboxKind { LIKE, UNLIKE, PLAY, PLAYLIST_ADD, PLAYLIST_REMOVE, EPISODE_PLACE, BOOK_PLACE }

/**
 * One track that is on the device or on its way there. A row exists exactly as long as at least one
 * group needs the track.
 *
 * A podcast episode is kept the same way. Its [trackId] is not the episode's bare id but the name
 * [io.github.oxygengs.kimahub.core.model.SpokenIds.episode] gives it, which no track can have; its
 * [json] is the episode, and [quality] means nothing for it: the file is taken as the server has it.
 *
 * [json] is the track as the app shows it, so that it can be listed and played with no server in reach.
 * [quality] is the one it was, or will be, downloaded at. [bytesDone] is what is on disk, also of a
 * download that is not finished; [etag] names the version of the file those bytes belong to. [failure]
 * is a short word for the reason, for the screen to translate: see [SavedTrack.Companion].
 */
@Entity(tableName = "saved_tracks")
data class SavedTrack(
    @PrimaryKey val trackId: String,
    val json: String,
    val quality: String,
    val state: SavedState,
    val bytesDone: Long = 0,
    val bytesTotal: Long? = null,
    val etag: String? = null,
    val fileName: String? = null,
    val failure: String? = null,
    val attempts: Int = 0,
    val addedAt: Long,
    val doneAt: Long? = null,
) {
    companion object {
        /** The server answered that it will not give this file (a `4xx` other than "gone"). */
        const val REFUSED = "refused"

        /** The server or the connection failed several times in a row for this one track. */
        const val SERVER = "server"
    }
}

/**
 * [checkedAt] is when the group was last compared with the server; 0 when it never was, which is the
 * case right after saving, because what a screen had in hand may have come from the cache.
 */
@Entity(tableName = "saved_groups")
data class SavedGroup(
    @PrimaryKey val key: String,
    val kind: GroupKind,
    val refId: String,
    val title: String,
    val subtitle: String,
    val coverArt: String? = null,
    val addedAt: Long,
    val checkedAt: Long = 0,
)

/** Which tracks a group needs, in the order the album or playlist has them. */
@Entity(tableName = "group_tracks", primaryKeys = ["groupKey", "position"])
data class GroupTrack(val groupKey: String, val position: Int, val trackId: String)

/**
 * Something done without a connection. [at] is when it happened, in milliseconds since 1970; [seconds]
 * is how long was listened, for a play; [playlistId] is set for the two playlist kinds.
 *
 * For the place in an episode or a book, [trackId] is the episode's or the book's id, [podcastId] the
 * episode's show, [position] and [duration] are seconds (over the whole book), and [finished] says it
 * was heard to the end.
 */
@Entity(tableName = "outbox")
data class OutboxEntry(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val kind: OutboxKind,
    val trackId: String,
    val playlistId: String? = null,
    val seconds: Int? = null,
    val at: Long,
    val attempts: Int = 0,
    val podcastId: String? = null,
    val position: Double? = null,
    val duration: Double? = null,
    val finished: Boolean? = null,
)

/** A small fact to remember between runs, such as the library revision of the last comparison. */
@Entity(tableName = "notes")
data class OfflineNote(@PrimaryKey val name: String, val value: String)

data class TrackStateRow(val trackId: String, val state: SavedState)

/** A group with how far its tracks are. [bytes] counts what is on disk, unfinished downloads included. */
data class GroupProgress(
    @Embedded val group: SavedGroup,
    val tracks: Int,
    val done: Int,
    val failed: Int,
    val gone: Int,
    val bytes: Long,
)

@Dao
interface SavedTrackDao {
    @Query("SELECT * FROM saved_tracks WHERE trackId = :trackId")
    suspend fun get(trackId: String): SavedTrack?

    @Query("SELECT * FROM saved_tracks WHERE trackId IN (:trackIds)")
    suspend fun among(trackIds: List<String>): List<SavedTrack>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun add(track: SavedTrack)

    @Query("UPDATE saved_tracks SET json = :json WHERE trackId = :trackId")
    suspend fun describe(trackId: String, json: String)

    /** The oldest waiting track; tracks added together keep the order they were added in. */
    @Query("SELECT * FROM saved_tracks WHERE state = 'QUEUED' ORDER BY addedAt, rowid LIMIT 1")
    suspend fun nextQueued(): SavedTrack?

    @Query("SELECT COUNT(*) FROM saved_tracks WHERE state = 'QUEUED'")
    suspend fun countQueued(): Int

    /*
     * Every change a download makes names the state it expects. A row that was removed or changed in the
     * meantime (the person removed the album, the permission went) is then left alone, and the number of
     * changed rows tells the download that its track is no longer wanted.
     */

    @Query("UPDATE saved_tracks SET state = 'RUNNING' WHERE trackId = :trackId AND state = 'QUEUED'")
    suspend fun claim(trackId: String): Int

    @Query("UPDATE saved_tracks SET bytesDone = :bytesDone, bytesTotal = :bytesTotal, etag = :etag WHERE trackId = :trackId AND state = 'RUNNING'")
    suspend fun started(trackId: String, bytesDone: Long, bytesTotal: Long?, etag: String?): Int

    @Query("UPDATE saved_tracks SET bytesDone = :bytesDone WHERE trackId = :trackId AND state = 'RUNNING'")
    suspend fun progress(trackId: String, bytesDone: Long): Int

    /** Back in the queue without blame: stopped for room, for the link, or because the work was cancelled. */
    @Query("UPDATE saved_tracks SET state = 'QUEUED', bytesDone = :bytesDone WHERE trackId = :trackId AND state = 'RUNNING'")
    suspend fun release(trackId: String, bytesDone: Long): Int

    /** Back in the queue after an attempt that went wrong. */
    @Query("UPDATE saved_tracks SET state = 'QUEUED', bytesDone = :bytesDone, attempts = attempts + 1 WHERE trackId = :trackId AND state = 'RUNNING'")
    suspend fun retryLater(trackId: String, bytesDone: Long): Int

    @Query(
        "UPDATE saved_tracks SET state = 'DONE', bytesDone = :bytes, bytesTotal = :bytes, fileName = :fileName, failure = NULL, doneAt = :doneAt " +
            "WHERE trackId = :trackId AND state = 'RUNNING'",
    )
    suspend fun finish(trackId: String, bytes: Long, fileName: String, doneAt: Long): Int

    @Query("UPDATE saved_tracks SET state = :state, failure = :failure WHERE trackId = :trackId AND state IN ('RUNNING', 'QUEUED')")
    suspend fun settle(trackId: String, state: SavedState, failure: String?): Int

    /** Nothing of the file is on disk any more: the next attempt starts from the first byte. */
    @Query("UPDATE saved_tracks SET bytesDone = 0, bytesTotal = NULL, etag = NULL WHERE trackId = :trackId")
    suspend fun forgetBytes(trackId: String)

    /** After the process was killed in the middle of a download. */
    @Query("UPDATE saved_tracks SET state = 'QUEUED' WHERE state = 'RUNNING'")
    suspend fun requeueRunning(): Int

    @Query("UPDATE saved_tracks SET state = 'QUEUED', failure = NULL, attempts = 0 WHERE state = 'FAILED'")
    suspend fun retryFailed(): Int

    @Query("UPDATE saved_tracks SET state = 'QUEUED', failure = NULL, attempts = 0 WHERE trackId = :trackId AND state = 'GONE'")
    suspend fun requeueGone(trackId: String): Int

    @Query("SELECT trackId, state FROM saved_tracks")
    fun states(): Flow<List<TrackStateRow>>

    @Query("SELECT COALESCE(SUM(bytesDone), 0) FROM saved_tracks")
    fun bytesUsed(): Flow<Long>

    @Query("SELECT COALESCE(SUM(bytesDone), 0) FROM saved_tracks")
    suspend fun totalBytes(): Long

    /** Music only: an episode is kept under a name with a colon in it, which no track has. */
    @Query("SELECT * FROM saved_tracks WHERE state = 'DONE' AND trackId NOT LIKE '%:%' ORDER BY doneAt DESC, rowid")
    suspend fun downloaded(): List<SavedTrack>

    @Query("SELECT * FROM saved_tracks WHERE state = 'DONE' AND trackId LIKE 'episode:%' ORDER BY doneAt DESC, rowid")
    suspend fun downloadedEpisodes(): List<SavedTrack>

    @Query("SELECT * FROM saved_tracks WHERE trackId LIKE 'episode:%'")
    suspend fun episodes(): List<SavedTrack>

    @Query("SELECT t.* FROM group_tracks g JOIN saved_tracks t ON t.trackId = g.trackId WHERE g.groupKey = :groupKey ORDER BY g.position")
    suspend fun ofGroup(groupKey: String): List<SavedTrack>

    @Query("SELECT trackId FROM saved_tracks")
    suspend fun ids(): List<String>

    @Query("SELECT trackId FROM saved_tracks WHERE state = 'GONE'")
    suspend fun goneIds(): List<String>

    /** Every saved track as it was described, for what has to be known of all of them (their covers). */
    @Query("SELECT json FROM saved_tracks")
    suspend fun descriptions(): List<String>

    @Query("SELECT trackId FROM saved_tracks WHERE trackId NOT IN (SELECT trackId FROM group_tracks)")
    suspend fun unneeded(): List<String>

    @Query("DELETE FROM saved_tracks WHERE trackId NOT IN (SELECT trackId FROM group_tracks)")
    suspend fun deleteUnneeded()

    @Query("DELETE FROM saved_tracks")
    suspend fun clear()
}

@Dao
interface SavedGroupDao {
    @Query(
        "SELECT g.*, COUNT(t.trackId) AS tracks, " +
            "COALESCE(SUM(t.state = 'DONE'), 0) AS done, " +
            "COALESCE(SUM(t.state = 'FAILED'), 0) AS failed, " +
            "COALESCE(SUM(t.state = 'GONE'), 0) AS gone, " +
            "COALESCE(SUM(t.bytesDone), 0) AS bytes " +
            "FROM saved_groups g " +
            "LEFT JOIN group_tracks m ON m.groupKey = g.`key` " +
            "LEFT JOIN saved_tracks t ON t.trackId = m.trackId " +
            "GROUP BY g.`key` ORDER BY g.addedAt DESC, g.`key`",
    )
    fun progress(): Flow<List<GroupProgress>>

    @Query("SELECT * FROM saved_groups ORDER BY addedAt, `key`")
    suspend fun all(): List<SavedGroup>

    @Query("SELECT * FROM saved_groups WHERE `key` = :key")
    suspend fun get(key: String): SavedGroup?

    @Query("SELECT EXISTS(SELECT 1 FROM saved_groups WHERE `key` = :key)")
    fun exists(key: String): Flow<Boolean>

    /** Which groups are saved, told again whenever one is added or removed. */
    @Query("SELECT `key` FROM saved_groups ORDER BY `key`")
    fun keys(): Flow<List<String>>

    @Query("SELECT coverArt FROM saved_groups WHERE coverArt IS NOT NULL")
    suspend fun covers(): List<String>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun put(group: SavedGroup)

    @Query("DELETE FROM saved_groups WHERE `key` = :key")
    suspend fun delete(key: String)

    @Query("SELECT trackId FROM group_tracks WHERE groupKey = :key ORDER BY position")
    suspend fun members(key: String): List<String>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun addMembers(members: List<GroupTrack>)

    @Query("DELETE FROM group_tracks WHERE groupKey = :key")
    suspend fun clearMembers(key: String)

    /** The groups that need a track the server no longer has. */
    @Query("SELECT DISTINCT m.groupKey FROM group_tracks m JOIN saved_tracks t ON t.trackId = m.trackId WHERE t.state = 'GONE'")
    suspend fun withGoneTracks(): List<String>

    @Query("DELETE FROM saved_groups")
    suspend fun clearGroups()

    @Query("DELETE FROM group_tracks")
    suspend fun clearAllMembers()
}

@Dao
interface OutboxDao {
    @Insert
    suspend fun add(entry: OutboxEntry): Long

    @Query("SELECT * FROM outbox ORDER BY id LIMIT 1")
    suspend fun oldest(): OutboxEntry?

    @Query("SELECT * FROM outbox ORDER BY id")
    suspend fun all(): List<OutboxEntry>

    @Query("SELECT * FROM outbox WHERE kind IN ('LIKE', 'UNLIKE') ORDER BY id")
    suspend fun likes(): List<OutboxEntry>

    @Query("DELETE FROM outbox WHERE id = :id")
    suspend fun delete(id: Long)

    @Query("UPDATE outbox SET attempts = attempts + 1 WHERE id = :id")
    suspend fun countAttempt(id: Long)

    @Query("DELETE FROM outbox WHERE kind IN ('LIKE', 'UNLIKE') AND trackId = :trackId")
    suspend fun deleteLikes(trackId: String)

    @Query("DELETE FROM outbox WHERE kind IN ('PLAYLIST_ADD', 'PLAYLIST_REMOVE') AND playlistId = :playlistId AND trackId = :trackId")
    suspend fun deletePlaylistChanges(playlistId: String, trackId: String)

    @Query("SELECT * FROM outbox WHERE kind IN ('EPISODE_PLACE', 'BOOK_PLACE') ORDER BY id")
    suspend fun places(): List<OutboxEntry>

    /** [kind] is one of the two place kinds; [id] the episode's or the book's. */
    @Query("DELETE FROM outbox WHERE kind = :kind AND trackId = :id")
    suspend fun deletePlaces(kind: OutboxKind, id: String)

    @Query("SELECT COUNT(*) FROM outbox")
    fun size(): Flow<Int>
}

@Dao
interface OfflineNoteDao {
    @Query("SELECT value FROM notes WHERE name = :name")
    suspend fun get(name: String): String?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun put(note: OfflineNote)

    @Query("DELETE FROM notes")
    suspend fun clear()
}
