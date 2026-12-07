package io.github.oxygengs.kimahub.player

import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.test.utils.FakeClock
import androidx.media3.test.utils.TestExoPlayerBuilder
import androidx.media3.test.utils.robolectric.TestPlayerRunHelper
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.PasswordResult
import io.github.oxygengs.kimahub.core.auth.PasswordSignIn
import io.github.oxygengs.kimahub.core.contract.PlayReportWire
import io.github.oxygengs.kimahub.core.contract.PlayRequest
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The real player and engine against a real Kima (the throwaway server of `apps/testing`): the files
 * are fetched and read as on a phone; only the sound itself is not made. Skipped unless the server's
 * address is given:
 *
 *     ./gradlew :player:testDebugUnitTest -PkimaTestServer=http://127.0.0.1:3140
 */
@RunWith(RobolectricTestRunner::class)
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class RealServerPlaybackTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val address: String? = System.getProperty("kima.test.server")?.trim()?.takeIf { it.isNotEmpty() }
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val base = ConnectionFactory.baseClient()
    private val connections = ConnectionFactory(base, ClientIdentity("integration-test"))
    private val clock = FakeClock(/* isAutoAdvancing= */ true)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val reportScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val reports = CopyOnWriteArrayList<Pair<PlayRequest, PlayReportWire>>()
    private var quality = Quality.Original
    private var player: ExoPlayer? = null
    private lateinit var credentials: Credentials
    private lateinit var kima: ServerConnection

    @Before
    fun linkToTheServer() {
        assumeTrue("No test server given (-PkimaTestServer=…)", address != null)
        val server = requireNotNull(ServerAddress.stored(address!!.trimEnd('/')))
        val signedIn = runBlocking { PasswordSignIn().signIn(connections.open(server), "test-listener", "kima-test-listener-only", null, "Integration player") }
        credentials = (signedIn as PasswordResult.SignedIn).credentials
        kima = connections.open(server, key = { credentials.apiKey })
    }

    @After
    fun unlink() {
        player?.release()
        scope.cancel()
        if (::kima.isInitialized) runBlocking { runCatching { kima.api.removeCurrentKey() } }
        reportScope.cancel()
    }

    /** The server's own API, with every play report and its answer noted on the way. */
    private fun noting(api: KimaApi): KimaApi = object : KimaApi by api {
        override suspend fun reportPlay(body: PlayRequest): PlayReportWire = api.reportPlay(body).also { reports += body to it }
    }

    private fun start(): ExoPlayer {
        val source = KimaDataSource({ kima }, { quality }, base)
        val exoPlayer = TestExoPlayerBuilder(context)
            .setClock(clock)
            .setMediaSourceFactory(DefaultMediaSourceFactory(source.factory()).setLoadErrorHandlingPolicy(PatientLoadPolicy()))
            .build()
        player = exoPlayer
        val api = noting(kima.api)
        PlaybackEngine(
            player = exoPlayer,
            store = QueueStore(File(folder.root, "player")),
            // Playback alone is looked at here. The account's saved queue (and its shuffle), which other
            // tests leave behind on the same server, is not followed.
            preferences = MutableStateFlow(PlaybackPreferences(followDevices = false)),
            quality = { quality },
            api = { api },
            stopRequests = MutableSharedFlow(),
            scope = scope,
            reports = reportScope,
            io = Dispatchers.Unconfined,
            elapsedMillis = { clock.elapsedRealtime() },
        ).attach()
        return exoPlayer
    }

    /** The first album of the generated library: FLAC files of 40, 35 and 45 seconds. */
    private fun album(): List<QueueTrack> = runBlocking {
        val first = kima.api.albums(limit = 1, offset = 0).albums.single()
        kima.api.album(first.id).tracks.map { QueueTrack(id = it.id, title = it.title, albumId = first.id, durationSeconds = it.duration) }
    }

    private fun ExoPlayer.playToTheEnd(tracks: List<QueueTrack>, fromMillis: Long = 0): List<String> {
        val heard = mutableListOf<String>()
        addListener(object : Player.Listener {
            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                mediaItem?.let { heard += it.mediaId }
            }
        })
        setMediaItems(tracks.map { it.toMediaItem() })
        prepare()
        if (fromMillis > 0) seekTo(0, fromMillis)
        play()
        TestPlayerRunHelper.runUntilPlaybackState(this, Player.STATE_ENDED)
        assertNull("Nothing went wrong on the way", playerError)
        return heard
    }

    private fun awaitReports(count: Int) {
        val deadline = System.currentTimeMillis() + 10_000
        while (reports.size < count) {
            if (System.currentTimeMillis() > deadline) throw AssertionError("Only ${reports.size} of $count plays reached the server: $reports")
            Thread.sleep(20)
        }
    }

    @Test
    fun `an album plays from the first track to the last, and the server counts each play`() {
        val tracks = album()
        assertEquals(3, tracks.size)
        val heard = start().playToTheEnd(tracks)
        assertEquals("Each track once, in the album's order", tracks.map { it.id }, heard)

        awaitReports(3)
        assertEquals(tracks.map { it.id }.toSet(), reports.map { it.first.trackId }.toSet())
        for ((asked, answer) in reports) {
            val length = tracks.first { it.id == asked.trackId }.durationSeconds
            assertTrue("Listened ${asked.secondsListened}s of a track of ${length}s", asked.secondsListened in (length - 2)..(length + 1))
            assertTrue("The server took it as a full listen: $answer", answer.counted())
        }
    }

    /**
     * Counted, or recognised as the listen it already has: the server does not count the same track twice
     * within that track's own length, and these tests play an album in less time than that.
     */
    private fun PlayReportWire.counted() = recorded || reason == "duplicate"

    /** Has the server make its converted copies now. In a test, time runs faster than a server can convert. */
    private fun convertAhead(tracks: List<QueueTrack>) {
        for (track in tracks) {
            base.newCall(okhttp3.Request.Builder().url(kima.streamUrl(track.id, quality)).header("X-API-Key", credentials.apiKey).build()).execute().use {
                assertEquals("A converted copy of ${track.title}", 200, it.code)
                assertTrue(it.body.bytes().isNotEmpty())
            }
        }
    }

    @Test
    fun `the same album plays as a converted copy when a lower quality is chosen`() {
        quality = Quality.Low
        val tracks = album()
        convertAhead(tracks)
        val heard = start().playToTheEnd(tracks)
        assertEquals(tracks.map { it.id }, heard)
        awaitReports(3)
        assertTrue("$reports", reports.all { it.second.counted() })
    }

    @Test
    fun `playing from the middle of a track reads from there, and only what sounded is reported`() {
        val track = album().first()
        start().playToTheEnd(listOf(track), fromMillis = 25_000)
        awaitReports(1)
        val listened = reports.single().first.secondsListened
        assertTrue("About fifteen seconds of a ${track.durationSeconds}s track sounded, reported $listened", listened in 13..17)
    }
}
