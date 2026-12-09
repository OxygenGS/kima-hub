package io.github.oxygengs.kimahub.core.offline

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.model.SpokenPlace
import io.github.oxygengs.kimahub.core.net.Outcome
import java.io.File
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The offline database of an app that was installed before podcasts and audiobooks, opened by this
 * one. The old database is made from the schema that version exported, filled as that version filled
 * it, and then opened through the app's own conversions: nothing in it may be lost, and Room itself
 * checks that what comes out is exactly the database this version expects.
 */
@RunWith(RobolectricTestRunner::class)
class OfflineMigrationTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val file: File = context.getDatabasePath("offline-migration-test.db")
    private var opened: OfflineDb? = null

    @After
    fun close() {
        opened?.close()
        file.delete()
    }

    private fun schema(version: Int) =
        KimaJson.parseToJsonElement(File(System.getProperty("kima.offline.schemas"), "${OfflineDb::class.java.name}/$version.json").readText()).jsonObject.getValue("database").jsonObject

    /** Makes the database as the app of [version] made it. */
    private fun create(version: Int, fill: (SQLiteDatabase) -> Unit) {
        file.parentFile!!.mkdirs()
        SQLiteDatabase.openOrCreateDatabase(file, null).use { db ->
            val schema = schema(version)
            for (entity in schema.getValue("entities").jsonArray) {
                val table = entity.jsonObject.getValue("tableName").jsonPrimitive.content
                db.execSQL(entity.jsonObject.getValue("createSql").jsonPrimitive.content.replace("\${TABLE_NAME}", table))
                for (index in entity.jsonObject["indices"]?.jsonArray.orEmpty()) {
                    db.execSQL(index.jsonObject.getValue("createSql").jsonPrimitive.content.replace("\${TABLE_NAME}", table))
                }
            }
            for (query in schema.getValue("setupQueries").jsonArray) db.execSQL(query.jsonPrimitive.content)
            db.version = version
            fill(db)
        }
    }

    private fun open(): OfflineDb =
        Room.databaseBuilder(context, OfflineDb::class.java, file.name).addMigrations(*OfflineDb.MIGRATIONS).allowMainThreadQueries().build().also { opened = it }

    @Test
    fun `a database of version 1 is taken over with everything in it`() = runBlocking {
        create(1) { db ->
            db.execSQL("INSERT INTO saved_tracks (trackId, json, quality, state, bytesDone, bytesTotal, etag, fileName, failure, attempts, addedAt, doneAt) VALUES ('t1', '{\"id\":\"t1\",\"title\":\"Kept\"}', 'original', 'DONE', 300, 300, '\"v1\"', NULL, NULL, 0, 10, 20)")
            db.execSQL("INSERT INTO saved_tracks (trackId, json, quality, state, bytesDone, bytesTotal, etag, fileName, failure, attempts, addedAt, doneAt) VALUES ('t2', '{\"id\":\"t2\",\"title\":\"Half\"}', 'original', 'QUEUED', 100, 400, '\"v7\"', NULL, NULL, 1, 11, NULL)")
            db.execSQL("INSERT INTO saved_groups (`key`, kind, refId, title, subtitle, coverArt, addedAt, checkedAt) VALUES ('album/al', 'ALBUM', 'al', 'Album', 'Artist', 'cover-al', 5, 6)")
            db.execSQL("INSERT INTO group_tracks (groupKey, position, trackId) VALUES ('album/al', 0, 't1'), ('album/al', 1, 't2')")
            db.execSQL("INSERT INTO outbox (kind, trackId, playlistId, seconds, at, attempts) VALUES ('LIKE', 't1', NULL, NULL, 100, 0), ('PLAY', 't2', NULL, 180, 200, 2), ('PLAYLIST_ADD', 't1', 'p1', NULL, 300, 0)")
            db.execSQL("INSERT INTO notes (name, value) VALUES ('revision', 'abc')")
        }

        val db = open()

        // Opening is what converts; a database Room does not accept as version 2 fails right here.
        assertEquals(2, db.openHelper.readableDatabase.version)
        val done = db.tracks().get("t1")!!
        assertEquals(SavedState.DONE, done.state)
        assertEquals(300L, done.bytesTotal)
        assertEquals(20L, done.doneAt)
        val half = db.tracks().get("t2")!!
        assertEquals("What was fetched of a download stays usable", 100L to "\"v7\"", half.bytesDone to half.etag)
        assertEquals(1, half.attempts)
        val group = db.groups().all().single()
        assertEquals(listOf("album/al", "Album", "cover-al"), listOf(group.key, group.title, group.coverArt))
        assertEquals(GroupKind.ALBUM, group.kind)
        assertEquals(listOf("t1", "t2"), db.tracks().ofGroup("album/al").map { it.trackId })
        assertEquals("abc", db.notes().get("revision"))

        val waiting = db.outbox().all()
        assertEquals(listOf(OutboxKind.LIKE, OutboxKind.PLAY, OutboxKind.PLAYLIST_ADD), waiting.map { it.kind })
        assertEquals(180, waiting[1].seconds)
        assertEquals(2, waiting[1].attempts)
        assertEquals("p1", waiting[2].playlistId)
        assertTrue("What is new is empty for what was there", waiting.all { it.podcastId == null && it.position == null && it.duration == null && it.finished == null })
    }

    @Test
    fun `after the conversion the database takes what is new`() = runBlocking {
        create(1) { db -> db.execSQL("INSERT INTO outbox (kind, trackId, playlistId, seconds, at, attempts) VALUES ('UNLIKE', 't1', NULL, NULL, 100, 0)") }
        val db = open()
        val outbox = Outbox(db, { null })

        outbox.placeLater(SpokenPlace(SpokenKind.Episode, "e1", "p1", seconds = 61.5, durationSeconds = 1800.0, finished = false, atMillis = 5_000))
        outbox.placeLater(SpokenPlace(SpokenKind.Book, "b1", seconds = 7200.5, durationSeconds = 7200.5, finished = true, atMillis = 6_000))

        val places = outbox.places()
        assertEquals(SpokenPlace(SpokenKind.Episode, "e1", "p1", 61.5, 1800.0, false, 5_000), places[SpokenPlace.key(SpokenKind.Episode, "e1")])
        assertEquals(SpokenPlace(SpokenKind.Book, "b1", null, 7200.5, 7200.5, true, 6_000), places[SpokenPlace.key(SpokenKind.Book, "b1")])
        assertEquals("The like that waited is still first in line", OutboxKind.UNLIKE, db.outbox().oldest()!!.kind)
        assertTrue("Unlinked: nothing is sent, nothing is lost", outbox.flush() is Outcome.Failed)
    }

    @Test
    fun `the conversion makes exactly the database this version exports`() {
        create(1) {}
        open().openHelper.readableDatabase
        opened!!.close()
        opened = null

        SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READONLY).use { db ->
            fun columns(table: String) = db.rawQuery("PRAGMA table_info(`$table`)", null).use { cursor ->
                generateSequence { if (cursor.moveToNext()) "${cursor.getString(1)} ${cursor.getString(2)} ${if (cursor.getInt(3) == 1) "NOT NULL" else "NULL"}" else null }.toSet()
            }
            for (entity in schema(2).getValue("entities").jsonArray) {
                val table = entity.jsonObject.getValue("tableName").jsonPrimitive.content
                val expected = entity.jsonObject.getValue("fields").jsonArray.map {
                    val field = it.jsonObject
                    "${field.getValue("columnName").jsonPrimitive.content} ${field.getValue("affinity").jsonPrimitive.content} ${if (field["notNull"]?.jsonPrimitive?.content == "true") "NOT NULL" else "NULL"}"
                }.toSet()
                assertEquals(table, expected, columns(table))
            }
            val hash = db.rawQuery("SELECT identity_hash FROM room_master_table WHERE id = 42", null).use { it.moveToFirst(); it.getString(0) }
            assertEquals(schema(2).getValue("identityHash").jsonPrimitive.content, hash)
        }
        assertNull(opened)
    }
}
