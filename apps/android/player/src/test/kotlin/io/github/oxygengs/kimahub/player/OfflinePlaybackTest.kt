package io.github.oxygengs.kimahub.player

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.test.utils.FakeClock
import androidx.media3.test.utils.TestExoPlayerBuilder
import androidx.media3.test.utils.robolectric.RobolectricUtil
import androidx.media3.test.utils.robolectric.TestPlayerRunHelper
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineDb
import io.github.oxygengs.kimahub.core.offline.OfflineFiles
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.offline.OutboxKind
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SavedState
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.Interceptor
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * Listening without a connection: the real player and engine, with the offline store put together as
 * the app does it. Tracks are downloaded from the stand-in server first, and then played with that
 * server gone.
 */
@RunWith(RobolectricTestRunner::class)
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class OfflinePlaybackTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val kima = FakeKima()

    /** Every request the app makes, whether or not there is a server to receive it. */
    private val asked = AtomicInteger()
    private val base = ConnectionFactory.baseClient().newBuilder()
        .addInterceptor(Interceptor { chain ->
            asked.incrementAndGet()
            chain.proceed(chain.request())
        })
        .retryOnConnectionFailure(false)
        .build()
    private val connection = ConnectionFactory(base, ClientIdentity("test")).open(ServerAddress.of(kima.server.url("/")), key = { "the-key" })

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val background = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val db = Room.inMemoryDatabaseBuilder(context, OfflineDb::class.java).allowMainThreadQueries().build()
    private val settings by lazy { OfflineSettings(PreferenceDataStoreFactory.create(scope = background) { File(folder.root, "offline.preferences_pb") }, background) }
    private val files by lazy { OfflineFiles(File(folder.root, "offline")) { 64L * 1024 * 1024 * 1024 } }
    private val offline by lazy { Offline(db, files, settings, { Account(userId = "u", username = "listener") }, background) }
    private val downloader by lazy { Downloader(db, files, settings, { connection }, retryPauseMillis = 0) }
    private val outbox = Outbox(db, { connection.api })

    private var quality = Quality.Original
    private var noConnection = false
    private val clock = FakeClock(/* isAutoAdvancing= */ true)
    private val players = mutableListOf<ExoPlayer>()
    private var engine: PlaybackEngine? = null

    private fun player(): ExoPlayer {
        val source = KimaDataSource({ connection }, { quality }, base, localTrack = offline::localFile)
        return TestExoPlayerBuilder(context)
            .setClock(clock)
            .setMediaSourceFactory(DefaultMediaSourceFactory(source.factory()).setLoadErrorHandlingPolicy(PatientLoadPolicy(moveOn = { engine?.shouldMoveOn() == true })))
            .build()
            .also { players += it }
    }

    private fun engine(player: Player) = PlaybackEngine(
        player = player,
        store = QueueStore(File(folder.root, "player")),
        preferences = MutableStateFlow(PlaybackPreferences(followDevices = false)),
        quality = { quality },
        api = { connection.api },
        stopRequests = MutableSharedFlow(),
        scope = scope,
        reports = background,
        io = Dispatchers.Unconfined,
        elapsedMillis = { clock.elapsedRealtime() },
        retryDelaysMillis = listOf(10, 10),
        onDevice = { offline.trackStates.value[it] == SavedState.DONE },
        offline = { noConnection },
        playLater = outbox::playLater,
        wallClockMillis = { HEARD_AT },
    ).also {
        engine = it
        it.attach()
    }

    private fun track(id: String) = QueueTrack(id = id, title = "Title $id", artistName = "Artist", albumTitle = "Album", durationSeconds = FakeKima.SECONDS)

    /** Puts [ids] on the device, the way the app does: saved, then fetched by the downloader. */
    private fun download(vararg ids: String) = runBlocking {
        ids.forEach { offline.saveTrack(Track(id = it, title = "Title $it", durationSeconds = FakeKima.SECONDS)) }
        assertEquals(QueueResult.Finished, downloader.runQueue())
        withTimeout(10_000) { offline.trackStates.first { states -> ids.all { states[it] == SavedState.DONE } } }
        ids.forEach { assertNotNull(offline.localFile(it)) }
    }

    private fun ExoPlayer.playToTheEnd(vararg ids: String) {
        setMediaItems(ids.map { track(it).toMediaItem() })
        prepare()
        play()
        RobolectricUtil.runMainLooperUntil { playbackState == Player.STATE_ENDED }
    }

    private fun await(what: String, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!condition()) {
            if (System.currentTimeMillis() > deadline) throw AssertionError("Timed out waiting for $what")
            Thread.sleep(20)
        }
    }

    private fun kept() = runBlocking { db.outbox().all() }

    private fun streamsOf(id: String) = kima.streams().count { it.url.pathSegments[3] == id }

    @After
    fun close() {
        players.forEach { it.release() }
        scope.cancel()
        background.cancel()
        db.close()
        kima.close()
    }

    @Test
    fun `a downloaded track plays with the server shut down, and nothing at all is asked of it`() {
        download("t1")
        kima.close()
        noConnection = true
        // A transcode is chosen for streaming: the copy on the device is played all the same.
        quality = Quality.Low
        asked.set(0)

        val player = player()
        engine(player)
        player.playToTheEnd("t1")

        assertEquals("t1", player.currentMediaItem?.mediaId)
        assertEquals(null, player.playerError)
        await("the listen to be kept for later") { kept().isNotEmpty() }
        assertEquals("Not one request was made, to the stream, to warm up or to report", 0, asked.get())
    }

    @Test
    fun `a track that is not downloaded still streams, and only that one`() {
        download("t1")
        quality = Quality.Medium
        val player = player()
        engine(player)

        player.playToTheEnd("t2", "t1")

        assertEquals("The download itself, and nothing after", 1, streamsOf("t1"))
        assertEquals(1, streamsOf("t2"))
        assertEquals("medium", kima.streams().last { it.url.pathSegments[3] == "t2" }.url.queryParameter("quality"))
        assertTrue("A track that is on the device needs no warming up on the server: ${kima.prewarms()}", kima.prewarms().isEmpty())
        await("both listens reported") { kima.plays().size == 2 }
    }

    @Test
    fun `without a connection the queue goes on with the next downloaded track`() {
        download("t1", "t3")
        kima.close()
        noConnection = true
        val player = player()
        engine(player)
        val played = mutableListOf<String?>()
        player.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) played += player.currentMediaItem?.mediaId
            }
        })

        player.playToTheEnd("t1", "t2", "t3")

        assertEquals("The track in between that is not on the device is left out", listOf("t1", "t3"), played.distinct())
        await("both listens kept for later") { kept().size == 2 }
        assertEquals(listOf("t1", "t3"), kept().map { it.trackId })
    }

    @Test
    fun `without a connection a track that is not downloaded stops playback on that track, and the queue stays`() {
        download("t1")
        kima.close()
        noConnection = true
        val player = player()
        engine(player)
        player.setMediaItems(listOf("t2", "t4").map { track(it).toMediaItem() })
        player.prepare()
        player.play()

        TestPlayerRunHelper.runUntilError(player)
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)

        assertEquals("Nothing is stepped over: the track plays again when there is a connection", "t2", player.currentMediaItem?.mediaId)
        assertEquals(2, player.mediaItemCount)
        assertEquals(Player.STATE_IDLE, player.playbackState)
    }

    @Test
    fun `a listen the server could not be told about is kept once, with the moment it ended`() {
        download("t1")
        kima.close()
        // The app does not know yet that the server is gone: it tries, and tries again.
        asked.set(0)
        val player = player()
        engine(player)

        player.playToTheEnd("t1")

        await("the listen to be kept") { kept().isNotEmpty() }
        Thread.sleep(200)
        val entry = kept().single()
        assertEquals(OutboxKind.PLAY, entry.kind)
        assertEquals("t1", entry.trackId)
        assertEquals(FakeKima.SECONDS, entry.seconds)
        assertEquals(HEARD_AT, entry.at)
        assertEquals("The report itself, and the two further tries", 3, asked.get())
    }

    @Test
    fun `a listen the server was told about is not kept as well`() {
        download("t1")
        val player = player()
        engine(player)

        player.playToTheEnd("t1")

        await("the report") { kima.plays().size == 1 }
        Thread.sleep(200)
        assertEquals(emptyList<Any>(), kept())
        assertEquals(1, kima.plays().size)
    }

    @Test
    fun `a listen the server refused is settled, and is not kept either`() {
        download("t1")
        kima.refusePlays = 400
        val player = player()
        engine(player)

        player.playToTheEnd("t1")

        await("the report") { kima.plays().size == 1 }
        Thread.sleep(200)
        assertEquals(emptyList<Any>(), kept())
    }

    private companion object {
        const val HEARD_AT = 1_780_000_000_000L
    }
}
