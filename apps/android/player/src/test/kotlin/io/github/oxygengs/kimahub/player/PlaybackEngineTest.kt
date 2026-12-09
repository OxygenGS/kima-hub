package io.github.oxygengs.kimahub.player

import io.github.oxygengs.kimahub.core.net.ServerEvent
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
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
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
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

    private val sleep = SleepTimer()
    private val flow = FlowMode()

    private fun engine(player: Player, events: () -> Flow<ServerEvent>? = { null }, linked: Flow<Any?> = flowOf(Unit), note: (String) -> Unit = {}) = PlaybackEngine(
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
        sleep = sleep,
        events = events,
        linked = linked,
        deviceName = { "Test phone" },
        flow = flow,
        note = note,
    ).also { it.attach() }

    /** Lets time pass on the main thread, where the engine waits for things. */
    private fun pass(millis: Long) = org.robolectric.shadows.ShadowLooper.idleMainLooper(millis, java.util.concurrent.TimeUnit.MILLISECONDS)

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

    /** Waits for something the engine does on the main thread once the server has answered. */
    private fun awaitHere(what: String, condition: () -> Boolean) = await(what) {
        org.robolectric.shadows.ShadowLooper.idleMainLooper()
        condition()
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
    fun `the queue is remembered and comes back paused after the app was killed, without loading any of it`() {
        val first = player()
        val engine = engine(first)
        first.setMediaItems(listOf(track("t1", -12.0), track("t2"), track("t3")).map { it.toMediaItem() }, 1, 1_500)
        first.shuffleModeEnabled = true
        first.repeatMode = Player.REPEAT_MODE_ALL
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(first)
        engine.detach()
        first.release()
        val loaded = kima.streams().size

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
        // Time for a player that would load something to do so. (A look at the account's saved queue is
        // not that: it is asked of the server at every start, and whether it arrives before or after
        // this line is chance.)
        pass(500)
        assertEquals("Nothing is loaded until someone presses play", loaded, kima.streams().size)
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
    fun `tracks added to a shuffled queue leave its order alone, and play next comes next`() {
        val player = player()
        val engine = engine(player)
        val ids = (1..6).map { "t$it" }
        fun order() = generateSequence(player.currentTimeline.getFirstWindowIndex(true)) { index ->
            player.currentTimeline.getNextWindowIndex(index, Player.REPEAT_MODE_OFF, true).takeIf { it != C.INDEX_UNSET }
        }.take(20).map { player.getMediaItemAt(it).mediaId }.toList()

        player.shuffleModeEnabled = true
        player.setMediaItems(ids.map { track(it).toMediaItem() }, 0, 0)
        RobolectricUtil.runMainLooperUntil { player.currentTimeline.windowCount == ids.size }
        val before = order()
        assertEquals("t1", before.first())

        // Two tracks on, in the order of shuffle: those two have been heard.
        player.seekToNextMediaItem()
        player.seekToNextMediaItem()
        val playing = player.currentMediaItem!!.mediaId
        assertEquals(before[2], playing)

        val at = player.currentMediaItemIndex + 1
        player.addMediaItems(at, listOf(track("n1"), track("n2")).map { it.toMediaItem() })
        engine.playNextInOrder(at, 2)
        RobolectricUtil.runMainLooperUntil { player.currentTimeline.windowCount == ids.size + 2 }

        assertEquals(before.take(3) + listOf("n1", "n2") + before.drop(3), order())
        assertEquals(playing, player.currentMediaItem!!.mediaId)

        // Taking a track away does not start the order over either, and a track that is added plays last:
        // left to itself the player could put it among the tracks already heard, where it would never play.
        player.removeMediaItem((0 until player.mediaItemCount).first { player.getMediaItemAt(it).mediaId == before[4] })
        player.addMediaItem(track("last").toMediaItem())
        RobolectricUtil.runMainLooperUntil { player.currentTimeline.windowCount == ids.size + 2 && order().last() == "last" }
        assertEquals(before.take(3) + listOf("n1", "n2") + (before.drop(3) - before[4]) + "last", order())
        assertEquals(playing, player.currentMediaItem!!.mediaId)
        engine.detach()
    }

    @Test
    fun `the sleep timer stops the music at the end of the track, and play goes on with the next`() {
        val player = player()
        engine(player)
        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        player.prepare()
        sleep.atEndOfTrack()
        player.play()

        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }
        assertEquals("t1", player.currentMediaItem?.mediaId)
        assertNull("The timer has done its work and is off again", sleep.state.value)
        assertTrue(kima.streams().none { it.url.pathSegments[3] == "t2" } || player.currentMediaItemIndex == 0)

        player.play()
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_ENDED)
        assertEquals("t2", player.currentMediaItem?.mediaId)
        await("both tracks reported") { kima.plays().size == 2 }
    }

    @Test
    fun `the sleep timer stops the music after its time, and keeps the queue`() {
        val player = player()
        engine(player)
        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        player.prepare()
        player.play()
        RobolectricUtil.runMainLooperUntil { player.isPlaying }

        sleep.until(sleep.now() + 300)
        assertTrue(sleep.remainingMillis()!! in 1..300)
        pass(400)
        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }

        assertEquals(2, player.mediaItemCount)
        assertEquals("t1", player.currentMediaItem?.mediaId)
        assertNull(sleep.state.value)

        // A timer that is switched off in time does nothing.
        player.play()
        sleep.until(sleep.now() + 300)
        sleep.cancel()
        pass(400)
        assertTrue(player.playWhenReady)
    }

    @Test
    fun `a track that came without its loudness is levelled once the server has been asked`() {
        kima.loudness["t1"] = -10.0
        preferences.value = PlaybackPreferences(levelling = true)
        val player = player()
        engine(player)
        player.setMediaItems(listOf(track("t1"), track("t2"), track("t3", loudness = -12.0)).map { it.toMediaItem() })
        // Not set playing: on the test's clock a track is over in a few milliseconds, and the server's
        // answer, which takes real time, would now and then find the next track playing.
        player.prepare()

        RobolectricUtil.runMainLooperUntil { Math.round(player.volume * 10_000) == 5012 }
        val asked = kima.requests.filter { it.url.encodedPath == "/api/library/tracks/loudness" }
        assertEquals("One question, for the tracks that had none", listOf("t1,t2"), asked.map { it.url.queryParameter("ids") })

        // A track the server has not measured plays at full volume, and is not asked about again.
        player.seekToNextMediaItem()
        RobolectricUtil.runMainLooperUntil { player.currentMediaItem?.mediaId == "t2" && player.volume == 1f }
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        assertEquals(1, kima.requests.count { it.url.encodedPath == "/api/library/tracks/loudness" })
    }

    @Test
    fun `what plays here is told to the account's other devices a moment later, with this device's name`() {
        val player = player()
        engine(player)
        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() }, 1, 0)
        // The engine first looks at what the server has, then waits a moment before it saves.
        awaitHere("the queue is saved") {
            pass(500)
            kima.savedStates().isNotEmpty()
        }
        val saved = kima.savedStates().last()
        assertTrue(saved, saved.contains(""""trackId":"t2"""") && saved.contains(""""currentIndex":1""") && saved.contains(""""changedBy":"Test phone""""))
        assertTrue(saved, saved.contains(""""queue":[{"id":"t1""""))
    }

    @Test
    fun `another device's queue is taken over paused and at its second`() {
        val player = player()
        val engine = engine(player)
        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        player.prepare()
        player.play()
        RobolectricUtil.runMainLooperUntil { player.isPlaying }

        engine.adopt(SharedQueue(listOf(track("x"), track("y"), track("z")), index = 1, shuffle = true), positionMillis = 2_500)
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)

        assertFalse("Two devices of one account do not play against each other", player.playWhenReady)
        assertEquals(listOf("x", "y", "z"), (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaId })
        assertEquals("y", player.currentMediaItem?.mediaId)
        assertEquals(2_500, player.currentPosition)
        assertTrue(player.shuffleModeEnabled)
        assertEquals("It is remembered like any queue", listOf("x", "y", "z"), store().read().tracks.map { it.id })
    }

    @Test
    fun `a device that is linked while the player is there follows the account from that moment`() {
        val server = connection
        connection = null
        val link = MutableStateFlow<Any?>(null)
        val notes = mutableListOf<String>()
        val player = player()
        engine(player, linked = link, note = { notes += it })
        pass(500)
        assertEquals("Not linked: nothing to take over", 0, player.mediaItemCount)

        val entries = listOf("x", "y").joinToString(",") { """{"id":"$it","title":"Title $it","duration":${FakeKima.SECONDS}}""" }
        kima.onAnotherDevice = """{"playbackType":"track","trackId":"x","queue":[$entries],"currentIndex":0,"isShuffle":false,"position":0,"updatedAt":"2026-01-01T13:00:00.000Z"}"""
        connection = server
        link.value = "linked"
        awaitHere("the account's queue is here") {
            pass(100)
            player.mediaItemCount == 2
        }
        assertFalse("What is taken over waits for the person", player.playWhenReady)
        assertTrue("The diagnosis says what happened: $notes", notes.any { it.startsWith("devices: taking over the account's queue, 2 tracks") })
    }

    @Test
    fun `what the server says another device chose is taken over, and is not sent back as this device's choice`() {
        val player = player()
        val events = MutableSharedFlow<ServerEvent>(extraBufferCapacity = 4)
        engine(player, events = { events })
        // Nothing plays here, so nothing changes by itself while the other device's choice arrives.
        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        player.prepare()
        awaitHere("this device's own queue is saved") {
            pass(500)
            kima.savedStates().isNotEmpty()
        }
        val saves = kima.savedStates().size

        val entries = listOf("x", "y", "z").joinToString(",") { """{"id":"$it","title":"Title $it","duration":${FakeKima.SECONDS}}""" }
        kima.onAnotherDevice =
            """{"playbackType":"track","trackId":"y","queue":[$entries],"currentIndex":1,"isShuffle":false,"position":2500,"changedBy":"Tablet","updatedAt":"2026-01-01T13:00:00.000Z"}"""
        assertTrue(events.tryEmit(ServerEvent(ServerEvent.PLAYBACK_STATE, buildJsonObject { put("updatedAt", "2026-01-01T13:00:00.000Z") })))
        awaitHere("the other device's queue is here") {
            pass(100)
            player.currentMediaItem?.mediaId == "y"
        }
        assertEquals(listOf("x", "y", "z"), (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaId })
        assertEquals(2_500, player.currentPosition)
        assertFalse(player.playWhenReady)

        // Time for a save to be made, if one were wrongly waiting.
        pass(1_500)
        Thread.sleep(200)
        pass(1_500)
        assertEquals("Nothing was sent as this device's own choice", emptyList<String>(), kima.savedStates().drop(saves))
    }

    @Test
    fun `Flow asks for more when few tracks are left, and ends when the server has nothing more`() {
        kima.flowBatches += listOf("f3", "f4", "f5")
        val player = player()
        engine(player)
        // Play is pressed first; nothing sounds until the queue is prepared, further down.
        player.play()
        flow.start(listOf("f1", "f2", "f3"))
        player.setMediaItems(listOf(track("f1"), track("f2"), track("f3")).map { it.toMediaItem() })
        awaitHere("the next tracks of Flow") { player.mediaItemCount == 5 }

        assertEquals(listOf("f1", "f2", "f3", "f4", "f5"), (0 until 5).map { player.getMediaItemAt(it).mediaId })
        assertEquals("What Flow adds is its own: the session goes on", listOf("f1", "f2", "f3", "f4", "f5"), flow.session.value?.trackIds)
        val asked = kima.flowRequests().single()
        assertTrue("Flow continues from the last track: $asked", asked.contains("\"seedTrackId\":\"f3\""))
        assertTrue("What is queued is not chosen again: $asked", asked.contains("\"excludeTrackIds\":[\"f1\",\"f2\",\"f3\"]"))

        player.prepare()
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_ENDED)
        awaitHere("the end of Flow") { flow.session.value == null }
        assertEquals("An empty answer adds nothing", 5, player.mediaItemCount)
        assertEquals(listOf("f1", "f2", "f3", "f4", "f5"), kima.streams().map { it.url.pathSegments[3] }.distinct())
    }

    @Test
    fun `a queue someone changed by hand is no longer Flow's, and is not extended`() {
        val player = player()
        engine(player)
        flow.start(listOf("f1", "f2"))
        player.setMediaItems(listOf(track("f1"), track("f2")).map { it.toMediaItem() })
        assertEquals(true, flow.session.value?.armed)

        player.addMediaItem(track("mine").toMediaItem())
        assertNull(flow.session.value)
        player.play()
        org.robolectric.shadows.ShadowLooper.idleMainLooper()
        assertTrue(kima.flowRequests().isEmpty())
    }

    @Test
    fun `shuffle ends Flow, and so does another queue`() {
        val player = player()
        engine(player)
        flow.start(listOf("f1", "f2"))
        player.setMediaItems(listOf(track("f1"), track("f2")).map { it.toMediaItem() })
        player.shuffleModeEnabled = true
        assertNull(flow.session.value)

        player.shuffleModeEnabled = false
        flow.start(listOf("f1", "f2"))
        player.setMediaItems(listOf(track("f1"), track("f2")).map { it.toMediaItem() })
        assertEquals(true, flow.session.value?.armed)
        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        assertNull(flow.session.value)
    }

    @Test
    fun `a Flow session is still there after the app was stopped`() {
        val files = store()
        val first = FlowMode(files, scope, Dispatchers.Unconfined)
        first.start(listOf("f1", "f2"))
        first.seen(listOf("f1", "f2"), shuffle = false)
        first.extended(listOf("f3"))

        val later = FlowMode(files, scope, Dispatchers.Unconfined)
        assertEquals(FlowSession(listOf("f1", "f2", "f3"), armed = true), later.session.value)
        later.stop()
        assertNull(FlowMode(files).session.value)
    }

    @Test
    fun `a session that has not reached the player yet waits for its queue`() {
        val mode = FlowMode()
        mode.start(listOf("f1", "f2"))
        // The queue that was there before is still what the player has.
        mode.seen(listOf("t1"), shuffle = false)
        assertEquals(false, mode.session.value?.armed)
        mode.seen(listOf("f1", "f2"), shuffle = false)
        assertEquals(true, mode.session.value?.armed)

        // A long queue lost its oldest tracks: they are remembered, so they are not chosen again at once.
        mode.extended(listOf("f3"), dropped = 1)
        assertEquals(FlowSession(listOf("f2", "f3"), recent = listOf("f1"), armed = true), mode.session.value)
        assertEquals(listOf("f1", "f2", "f3"), mode.session.value?.known())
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
