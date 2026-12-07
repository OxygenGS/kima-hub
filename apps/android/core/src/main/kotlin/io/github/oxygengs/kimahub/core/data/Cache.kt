package io.github.oxygengs.kimahub.core.data

import androidx.paging.PagingSource
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase

/**
 * What the app remembers of the library so that it opens at once and shows something on a bad
 * connection. It is a cache and nothing more: everything in it can be fetched again, it is emptied when
 * the device is unlinked, and a change of its layout simply starts it empty.
 */
@Database(entities = [ListRow::class, ListState::class, Document::class], version = 1, exportSchema = false)
abstract class LibraryCache : RoomDatabase() {
    abstract fun lists(): ListDao
    abstract fun documents(): DocumentDao

    companion object {
        const val FILE_NAME = "library-cache.db"
    }
}

/** One entry of a long list (all artists, all albums, all tracks), at the place the server gave it. */
@Entity(tableName = "list_rows", primaryKeys = ["list", "position"])
data class ListRow(val list: String, val position: Int, val id: String, val json: String)

@Entity(tableName = "list_states")
data class ListState(@PrimaryKey val list: String, val total: Int, val refreshedAt: Long)

/** One whole answer kept as it was understood: an album page, an artist page, the playlists. */
@Entity(tableName = "documents")
data class Document(@PrimaryKey val key: String, val json: String, val fetchedAt: Long)

@Dao
interface ListDao {
    @Query("SELECT * FROM list_rows WHERE list = :list ORDER BY position")
    fun paged(list: String): PagingSource<Int, ListRow>

    @Query("SELECT * FROM list_rows WHERE list = :list AND position >= :from ORDER BY position LIMIT :limit")
    suspend fun slice(list: String, from: Int, limit: Int): List<ListRow>

    @Query("SELECT COUNT(*) FROM list_rows WHERE list = :list")
    suspend fun count(list: String): Int

    @Query("SELECT position FROM list_rows WHERE list = :list AND id = :id ORDER BY position LIMIT 1")
    suspend fun positionOf(list: String, id: String): Int?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(rows: List<ListRow>)

    @Query("DELETE FROM list_rows WHERE list = :list")
    suspend fun clear(list: String)

    @Query("SELECT * FROM list_states WHERE list = :list")
    suspend fun state(list: String): ListState?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun setState(state: ListState)
}

@Dao
interface DocumentDao {
    @Query("SELECT * FROM documents WHERE `key` = :key")
    suspend fun get(key: String): Document?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun put(document: Document)

    @Query("DELETE FROM documents WHERE `key` = :key")
    suspend fun delete(key: String)
}
