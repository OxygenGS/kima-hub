package io.github.oxygengs.kimahub.player

import android.content.Context
import android.net.Uri
import androidx.media3.common.Player
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.test.utils.FakeClock
import androidx.media3.test.utils.TestExoPlayerBuilder
import androidx.media3.common.C
import androidx.media3.test.utils.robolectric.RobolectricUtil
import androidx.media3.test.utils.robolectric.TestPlayerRunHelper
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import java.io.File
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The real player and the real engine against a stand-in server, on the JVM: tracks are streamed over
 * HTTP, played back to back, and everything the engine does around them is checked.
 */
@RunWith(RobolectricTestRunner::class)
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class PlaybackEngineTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val kima = FakeKima()
    private val base = ConnectionFactory.baseClient()
    private var connection: ServerConnection? =
        ConnectionFactory(base, ClientIdentity("test")).open(ServerAddress.of(kima.server.url("/")), key = { "the-key" })
    private var quality = Quality.Original
    private val preferences = MutableStateFlow(PlaybackPreferences())
    private val stop = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    private val clock = FakeClock(/* isAutoAdvancing= */ true)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val reports = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val players = mutableListOf<ExoPlayer>()

    private fun store() = QueueStore(File(folder.root, "player"))

    private fun player(): ExoPlayer {
        val source = KimaDataSource({ connection }, { quality }, base)
        return TestExoPlayerBuilder(context)
            .setClock(clock)
            .setMediaSourceFactory(DefaultMediaSourceFactory(source.factory()).setLoadErrorHandlingPolicy(PatientLoadPolicy()))
            .build()
            .also { players += it }
    }

    private fun engine(player: Player) = PlaybackEngine(
        player = player,
        store = store(),
        preferences = preferences,
        quality = { quality },
        api = { connection?.api },
        stopRequests = stop,
        scope = scope,
        reports = reports,
        io = Dispatchers.Unconfined,
        elapsedMillis = { clock.elapsedRealtime() },
        retryDelaysMillis = listOf(10, 10),
    ).also { it.attach() }

    private fun track(id: String, loudness: Double? = null) =
        QueueTrack(id = id, title = "Title $id", artistName = "Artist", albumTitle = "Album", coverArt = "native:albums/$id.png", durationSeconds = FakeKima.SECONDS, loudness = loudness)

    private fun ExoPlayer.playAll(vararg tracks: QueueTrack) {
        setMediaItems(tracks.map { it.toMediaItem() })
        prepare()
        play()
        TestPlayerRunHelper.runUntilPlaybackState(this, Player.STATE_ENDED)
    }

    /** Waits for the background reports to reach the server. */
    private fun await(what: String, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!condition()) {
            if (System.currentTimeMillis() > deadline) throw AssertionError("Timed out waiting for $what")
            Thread.sleep(20)
        }
    }

    @After
    fun close() {
        players.forEach { it.release() }
        scope.cancel()
        reports.cancel()
        kima.close()
    }

    @Test
    fun `three tracks play back to back, each streamed with the key and each reported`() {
        val player = player()
        engine(player)
        player.playAll(track("t1"), track("t2"), track("t3"))

        assertEquals(listOf("t1", "t2", "t3"), kima.streams().map { it.url.pathSegments[3] }.distinct())
        assertTrue(kima.streams().all { it.headers["X-API-Key"] == "the-key" })
        assertTrue(kima.streams().all { it.url.queryParameter("quality") == "original" })
        assertTrue("The key is in a header and nowhere in the address", kima.streams().none { it.url.toString().contains("the-key") })

        await("three play reports") { kima.plays().size == 3 }
        val seconds = "\"secondsListened\":${FakeKima.SECONDS}"
        assertEquals(setOf("t1", "t2", "t3"), kima.plays().map { Regex("\"trackId\":\"(t\\d)\"").find(it)!!.groupValues[1] }.toSet())
        assertTrue("Each track is reported with the time it sounded: ${kima.plays()}", kima.plays().all { it.contains(seconds) })
        assertTrue("Original quality needs no warming up", kima.prewarms().isEmpty())
    }

    @Test
    fun `with a transcode chosen, the stream asks for it and the next track is warmed up`() {
        quality = Quality.Medium
        val player = player()
        engine(player)
        player.playAll(track("t1"), track("t2"), track("t3"))
        assertTrue(kima.streams().all { it.url.queryParameter("quality") == "medium" })
        await("prewarm requests") { kima.prewarms().size == 2 }
        assertEquals(
            setOf("/api/library/tracks/t2/prewarm?quality=medium", "/api/library/tracks/t3/prewarm?quality=medium"),
            kima.prewarms().toSet(),
        )
    }

    @Test
    fun `levelling lowers loud tracks at each change, and does nothing when switched off`() {
        val player = player()
        engine(player)
        val volumes = mutableListOf<Pair<String?, Float>>()
        player.addListener(object : Player.Listener {
            override fun onVolumeChanged(volume: Float) {
                volumes += player.currentMediaItem?.mediaId to volume
            }
        })
        preferences.value = PlaybackPreferences(levelling = true)
        player.playAll(track("t1", loudness = -10.0), track("t2", loudness = -20.0), track("t3", loudness = -14.0))
        assertEquals(listOf("t1" to 0.5012f, "t2" to 1f, "t3" to 0.7943f), volumes.map { it.first to Math.round(it.second * 10_000) / 10_000f })

        preferences.value = PlaybackPreferences(levelling = false)
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        assertEquals(1f, player.volume, 0f)
    }

    @Test
    fun `the queue is remembered and comes back paused after the app was killed, without touching the network`() {
        val first = player()
        val engine = engine(first)
        first.setMediaItems(listOf(track("t1", -12.0), track("t2"), track("t3")).map { it.toMediaItem() }, 1, 1_500)
        first.shuffleModeEnabled = true
        first.repeatMode = Player.REPEAT_MODE_ALL
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(first)
        engine.detach()
        first.release()
        val asked = kima.requests.size

        // A new process: a new player, a new engine, the same files.
        val second = player()
        engine(second)
        assertEquals(listOf("t1", "t2", "t3"), (0 until second.mediaItemCount).map { second.getMediaItemAt(it).mediaId })
        assertEquals(1, second.currentMediaItemIndex)
        assertEquals(1_500, second.currentPosition)
        assertTrue(second.shuffleModeEnabled)
        assertEquals(Player.REPEAT_MODE_ALL, second.repeatMode)
        assertEquals(Player.STATE_IDLE, second.playbackState)
        assertFalse(second.playWhenReady)
        assertEquals(track("t1", -12.0), second.getMediaItemAt(0).toQueueTrack())
        assertEquals("Nothing is loaded until someone presses play", asked, kima.requests.size)
    }

    @Test
    fun `shuffle plays the whole queue once, from the track that is playing`() {
        val player = player()
        val engine = engine(player).also { it.attach() }
        val ids = (1..8).map { "t$it" }
        fun order() = generateSequence(player.currentMediaItemIndex) { index ->
            player.currentTimeline.getNextWindowIndex(index, Player.REPEAT_MODE_OFF, true).takeIf { it != C.INDEX_UNSET }
        }.take(20).map { ids[it] }.toList()

        // Switched on in the middle of a queue.
        player.setMediaItems(ids.map { track(it).toMediaItem() }, 5, 0)
        player.shuffleModeEnabled = true
        RobolectricUtil.runMainLooperUntil { player.currentTimeline.windowCount == ids.size }
        assertEquals("t6", order().first())
        assertEquals("Nothing is left out and nothing comes twice", ids.toSet(), order().toSet())
        assertEquals(ids.size, order().size)

        // A new queue started while shuffle is on.
        player.setMediaItems(ids.map { track(it).toMediaItem() }, 2, 0)
        RobolectricUtil.runMainLooperUntil { player.currentMediaItemIndex == 2 && player.currentTimeline.getFirstWindowIndex(true) == 2 }
        assertEquals("t3", order().first())
        assertEquals(ids.sorted(), order().sorted())
        engine.detach()
        player.release()
    }

    @Test
    fun `a track whose file is gone is stepped over`() {
        kima.broken["t2"] = 404
        val player = player()
        engine(player)
        player.setMediaItems(listOf(track("t1"), track("t2"), track("t3")).map { it.toMediaItem() })
        player.prepare()
        player.play()
        // The engine steps over the failure itself, so the player is simply run until the queue has ended.
        RobolectricUtil.runMainLooperUntil { player.playbackState == Player.STATE_ENDED }
        assertEquals("t3", player.currentMediaItem?.mediaId)
        await("two play reports") { kima.plays().size == 2 }
        assertTrue(kima.plays().none { it.contains("\"t2\"") })
        assertEquals("The track before the broken one and the one after it both played in full", 2, kima.plays().count { it.contains("\"secondsListened\":${FakeKima.SECONDS}") })
        assertEquals(1, kima.streams().count { it.url.pathSegments[3] == "t2" })
    }

    @Test
    fun `after three unplayable tracks in a row the player stops instead of racing through the queue`() {
        listOf("t1", "t2", "t3", "t4", "t5", "t6").forEach { kima.broken[it] = 404 }
        val player = player()
        engine(player)
        player.setMediaItems(listOf("t1", "t2", "t3", "t4", "t5", "t6").map { track(it).toMediaItem() })
        player.prepare()
        player.play()
        RobolectricUtil.runMainLooperUntil { player.playerError != null && kima.streams().any { it.url.pathSegments[3] == "t4" } }
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        assertEquals(Player.STATE_IDLE, player.playbackState)
        assertEquals("t4", player.currentMediaItem?.mediaId)
        assertEquals(4, kima.streams().map { it.url.pathSegments[3] }.distinct().size)
    }

    @Test
    fun `a refused key stops playback and is not stepped over`() {
        listOf("t1", "t2").forEach { kima.broken[it] = 401 }
        val player = player()
        engine(player)
        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        player.prepare()
        player.play()
        TestPlayerRunHelper.runUntilError(player)
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        assertEquals("t1", player.currentMediaItem?.mediaId)
        assertEquals(listOf("t1"), kima.streams().map { it.url.pathSegments[3] }.distinct())
    }

    @Test
    fun `unlinking stops playback and forgets the queue`() {
        val player = player()
        engine(player)
        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        assertFalse(store().read().isEmpty)
        stop.tryEmit(Unit)
        org.robolectric.shadows.ShadowLooper.idleMainLooper()
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        assertEquals(0, player.mediaItemCount)
        assertTrue(store().read().isEmpty)
    }

    @Test
    fun `without a link nothing is loaded and the error is final`() {
        connection = null
        val source = KimaDataSource({ connection }, { quality }, base)
        val error = runCatching { source.resolve(DataSpec(KimaUris.track("t1"))) }.exceptionOrNull()
        assertTrue(error is NotLinkedException)
        assertTrue(PatientLoadPolicy.isFinal(IOException(error)))
    }

    @Test
    fun `in-app addresses become the server's, and other addresses are left alone`() {
        val source = KimaDataSource({ connection }, { Quality.High }, base)
        val home = kima.server.url("/").toString().trimEnd('/')
        assertEquals("$home/api/library/tracks/track%201/stream?quality=high", source.resolve(DataSpec(KimaUris.track("track 1"))).uri.toString())
        assertEquals(
            "$home/api/library/cover-art?url=native%3Aalbums%2Fa.png&size=640",
            source.resolve(DataSpec(KimaUris.cover("native:albums/a.png"))).uri.toString(),
        )
        val other = Uri.parse("https://example.org/x.mp3")
        assertEquals(other, source.resolve(DataSpec(other)).uri)
        assertEquals("track 1", KimaUris.trackId(KimaUris.track("track 1")))
        assertEquals("native:albums/a b.png", KimaUris.coverReference(KimaUris.cover("native:albums/a b.png")))
        assertNull(KimaUris.trackId(other))
    }

    @Test
    fun `what will not change by asking again is not retried, a dropped connection is`() {
        fun status(code: Int) = HttpDataSource.InvalidResponseCodeException(code, null, null, emptyMap(), DataSpec(Uri.EMPTY), ByteArray(0))
        assertTrue(PatientLoadPolicy.isFinal(status(404)))
        assertTrue(PatientLoadPolicy.isFinal(status(401)))
        assertTrue(PatientLoadPolicy.isFinal(IOException(status(416))))
        assertFalse(PatientLoadPolicy.isFinal(status(503)))
        assertFalse(PatientLoadPolicy.isFinal(status(429)))
        assertFalse(PatientLoadPolicy.isFinal(java.net.SocketTimeoutException("timeout")))
        assertFalse(PatientLoadPolicy.isFinal(java.net.UnknownHostException("no network")))
    }

    @Test
    fun `a queue entry carries everything across to the service and back`() {
        val original = QueueTrack("t1", "Daybreak", "Aurora Fields", "First Light", "al1", "ar1", "native:albums/a.png", 40, -14.2)
        val item = original.toMediaItem()
        assertEquals(original, item.toQueueTrack())
        assertEquals("kimahub://track/t1", item.localConfiguration?.uri.toString())
        assertEquals("kimahub", item.mediaMetadata.artworkUri?.scheme)
        assertEquals(QueueTrack("t2", "Bare"), QueueTrack("t2", "Bare").toMediaItem().toQueueTrack())
    }
}
