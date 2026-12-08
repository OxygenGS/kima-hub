package io.github.oxygengs.kimahub.core.offline

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.model.PlaylistDetail
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import io.github.oxygengs.kimahub.core.net.testConnections
import java.io.Closeable
import java.io.File
import java.nio.file.Files
import java.util.concurrent.atomic.AtomicInteger
import kotlin.random.Random
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest
import okio.Buffer

/**
 * Everything offline listening is made of, put together as the app does it, against a stand-in server
 * and a folder that is thrown away afterwards.
 */
class OfflineBench : Closeable {
    val kima = FakeServer()
    private val folder: File = Files.createTempDirectory("kima-offline").toFile()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    val db: OfflineDb = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), OfflineDb::class.java)
        .allowMainThreadQueries().build()

    /** What the device says it has left. */
    @Volatile
    var freeBytes = 64L * 1024 * 1024 * 1024
    val files = OfflineFiles(File(folder, "offline")) { freeBytes }
    val settings = OfflineSettings(PreferenceDataStoreFactory.create(scope = scope) { File(folder, "offline.preferences_pb") }, scope)

    @Volatile
    var account: Account? = Account(userId = "u", username = "listener")

    @Volatile
    var linked = true
    var clock = 1_000_000L
    val kicks = AtomicInteger()

    // No silent second try by the HTTP client: a test that drops an answer wants to see it dropped.
    val connection = testConnections(ConnectionFactory.baseClient().newBuilder().retryOnConnectionFailure(false).build())
        .open(kima.address, key = { "the-key" })
    val offline = Offline(db, files, settings, { account }, scope, { clock }, { kicks.incrementAndGet() })
    val downloader = Downloader(db, files, settings, { if (linked) connection else null }, { clock }, retryPauseMillis = 0)
    val outbox = Outbox(db, { if (linked) connection.api else null }) { clock }
    val sync = OfflineSync(db, offline) { if (linked) connection.api else null }

    /** Serves the audio of a track the way the real server does: whole, or from a byte on with `206`. */
    fun audio(id: String, bytes: ByteArray, etag: String = "\"v1\"", shape: MockResponse.Builder.(RecordedRequest) -> Unit = {}) {
        kima.on("GET", streamPath(id)) { request -> audioAnswer(request, bytes, etag).apply { shape(request) }.build() }
    }

    fun streamRequests(id: String): List<RecordedRequest> = kima.requestsTo(streamPath(id))

    fun streamPath(id: String) = "/api/library/tracks/$id/stream"

    fun album(id: String, vararg trackIds: String) {
        kima.on("GET", "/api/library/albums/$id") {
            json(200, """{"id":"$id","title":"Album $id","artist":{"id":"ar","name":"Artist"},"tracks":[${trackIds.joinToString(",") { """{"id":"$it","title":"Track $it","duration":180}""" }}]}""")
        }
    }

    fun playlist(id: String, vararg trackIds: String, name: String = "Playlist $id") {
        val items = trackIds.mapIndexed { index, track ->
            """{"id":"item-$track","type":"track","rank":"${'a' + index}","track":{"id":"$track","title":"Track $track","duration":180,"album":{"id":"al","title":"Album","artist":{"id":"ar","name":"Artist"}}}}"""
        }
        kima.on("GET", "/api/playlists/$id") { json(200, """{"id":"$id","name":"$name","isOwner":true,"trackCount":${trackIds.size},"items":[${items.joinToString(",")}]}""") }
    }

    fun revision(token: String) = kima.on("GET", "/api/library/revision") { json(200, """{"revision":"$token"}""") }

    suspend fun row(id: String): SavedTrack? = db.tracks().get(id)

    suspend fun state(id: String): SavedState? = row(id)?.state

    /** Waits until the map the screens watch has caught up with the database. */
    suspend fun awaitShown(id: String, state: SavedState?) {
        withTimeout(10_000) { offline.trackStates.first { it[id] == state } }
    }

    override fun close() {
        scope.cancel()
        db.close()
        kima.close()
        folder.deleteRecursively()
    }

    companion object {
        fun track(id: String, playable: Boolean = true) =
            Track(id = id, title = "Track $id", albumId = "al", albumTitle = "Album", artistName = "Artist", durationSeconds = 180, playable = playable)

        fun albumOf(id: String, vararg trackIds: String) =
            AlbumDetail(Album(id = id, title = "Album $id", artistName = "Artist", coverArt = "cover-$id"), trackIds.map { track(it) })

        fun playlistOf(id: String, vararg trackIds: String) =
            PlaylistDetail(Playlist(id = id, name = "Playlist $id", ownerName = "listener", isOwner = true), trackIds.map { track(it) })

        /** Bytes that are not the same anywhere, so a file put together wrongly is noticed. */
        fun sound(size: Int, seed: Int = size): ByteArray = Random(seed).nextBytes(size)

        fun audioAnswer(request: RecordedRequest, bytes: ByteArray, etag: String): MockResponse.Builder {
            val answer = MockResponse.Builder().addHeader("Content-Type", "audio/flac").addHeader("Accept-Ranges", "bytes").addHeader("ETag", etag)
            val from = request.headers["Range"]?.removePrefix("bytes=")?.substringBefore("-")?.toInt() ?: return answer.code(200).body(Buffer().write(bytes))
            if (from >= bytes.size) return answer.code(416).addHeader("Content-Range", "bytes */${bytes.size}")
            return answer.code(206)
                .addHeader("Content-Range", "bytes $from-${bytes.size - 1}/${bytes.size}")
                .body(Buffer().write(bytes, from, bytes.size - from))
        }
    }
}
