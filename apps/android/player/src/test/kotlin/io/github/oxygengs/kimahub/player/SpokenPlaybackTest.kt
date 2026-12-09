package io.github.oxygengs.kimahub.player

import android.content.Context
import android.os.SystemClock
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.datasource.DataSpec
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.test.utils.FakeClock
import androidx.media3.test.utils.TestExoPlayerBuilder
import androidx.media3.test.utils.robolectric.RobolectricUtil
import androidx.media3.test.utils.robolectric.TestPlayerRunHelper
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Audiobook
import io.github.oxygengs.kimahub.core.model.AudiobookDetail
import io.github.oxygengs.kimahub.core.model.BookFile
import io.github.oxygengs.kimahub.core.model.Chapter
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.ListenProgress
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.ServerEvent
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineDb
import io.github.oxygengs.kimahub.core.offline.OfflineFiles
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.offline.OutboxKind
import io.github.oxygengs.kimahub.core.offline.QueueResult
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import java.io.File
import kotlin.math.abs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * Podcast episodes and audiobooks in the real player with the real engine, against a stand-in server:
 * where they start, what is told to the server about the place in them and when, how a book in several
 * files is one book, and that none of what is done for music is done for them.
 */
@RunWith(RobolectricTestRunner::class)
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class SpokenPlaybackTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val kima = FakeKima()
    private val base = ConnectionFactory.baseClient().newBuilder().retryOnConnectionFailure(false).build()
    private var connection: ServerConnection? = ConnectionFactory(base, ClientIdentity("test")).open(ServerAddress.of(kima.server.url("/")), key = { "the-key" })
    private var quality = Quality.Original
    private val preferences = MutableStateFlow(PlaybackPreferences())
    private val stop = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    private val clock = FakeClock(/* isAutoAdvancing= */ true)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val background = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val players = mutableListOf<ExoPlayer>()
    private val sleep = SleepTimer()

    private val db = Room.inMemoryDatabaseBuilder(context, OfflineDb::class.java).allowMainThreadQueries().build()
    private val settings by lazy { OfflineSettings(PreferenceDataStoreFactory.create(scope = background) { File(folder.root, "offline.preferences_pb") }, background) }
    private val files by lazy { OfflineFiles(File(folder.root, "offline")) { 64L * 1024 * 1024 * 1024 } }
    private val offline by lazy { Offline(db, files, settings, { Account(userId = "u", username = "listener") }, background) }
    private val downloader by lazy { Downloader(db, files, settings, { connection }, retryPauseMillis = 0) }
    private val outbox = Outbox(db, { connection?.api })
    private var noConnection = false
    private val spoken = SpokenProgress({ connection?.api }, outbox) { noConnection }

    private fun store() = QueueStore(File(folder.root, "player"))

    private fun player(): ExoPlayer {
        val source = KimaDataSource({ connection }, { quality }, base, localTrack = { offline.localFile(it) })
        return TestExoPlayerBuilder(context)
            .setClock(clock)
            .setMediaSourceFactory(DefaultMediaSourceFactory(source.factory()).setLoadErrorHandlingPolicy(PatientLoadPolicy()))
            .build()
            .also { players += it }
    }

    private fun engine(player: Player, events: () -> Flow<ServerEvent>? = { null }) = PlaybackEngine(
        player = player,
        store = store(),
        preferences = preferences,
        quality = { quality },
        api = { connection?.api },
        stopRequests = stop,
        scope = scope,
        reports = background,
        io = Dispatchers.Unconfined,
        elapsedMillis = { clock.elapsedRealtime() },
        retryDelaysMillis = listOf(10, 10),
        sleep = sleep,
        events = events,
        deviceName = { "Test phone" },
        onDevice = { offline.trackStates.value[it] == SavedState.DONE },
        offline = { noConnection },
        playLater = outbox::playLater,
        wallClockMillis = { HEARD_AT },
        spoken = spoken,
    ).also { it.attach() }

    @After
    fun close() {
        players.forEach { it.release() }
        scope.cancel()
        background.cancel()
        db.close()
        kima.close()
    }

    private fun pass(millis: Long) = org.robolectric.shadows.ShadowLooper.idleMainLooper(millis, java.util.concurrent.TimeUnit.MILLISECONDS)

    private fun await(what: String, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 8_000
        while (!condition()) {
            if (System.currentTimeMillis() > deadline) throw AssertionError("Timed out waiting for $what; told ${told()}, waiting ${waiting()}")
            org.robolectric.shadows.ShadowLooper.idleMainLooper()
            Thread.sleep(20)
        }
    }

    private fun track(id: String) = QueueTrack(id = id, title = "Title $id", artistName = "Artist", albumTitle = "Album", durationSeconds = FakeKima.SECONDS)

    /** An episode whose audio is [seconds] long on the stand-in server. */
    private fun episode(id: String = "e1", seconds: Int = 60, progress: ListenProgress? = null): Episode {
        kima.spokenSeconds[id] = seconds
        return Episode(id = id, podcastId = "p1", title = "Episode $id", podcastTitle = "The Quiet Hours", durationSeconds = seconds, cover = "/podcasts/p1/cover", progress = progress)
    }

    /** A book in three files of twenty seconds, with four chapters: the second ends with the first file, the third runs across two files. */
    private fun book(id: String = "b1", chapters: Boolean = true): AudiobookDetail {
        (1..3).forEach { kima.spokenSeconds["$id/$it"] = FILE }
        return AudiobookDetail(
            book = Audiobook(id = id, title = "The Long Winter", author = "Ingrid Solheim", durationSeconds = 3.0 * FILE),
            files = (1..3).map { BookFile(it, (it - 1.0) * FILE, FILE.toDouble()) },
            chapters = if (chapters) listOf(Chapter(1, "One", 0.0), Chapter(2, "Two", 10.0), Chapter(3, "Three", 20.0), Chapter(4, "Four", 50.0)) else emptyList(),
        )
    }

    private data class Told(val path: String, val seconds: Double, val length: Double?, val finished: Boolean)

    private fun told(): List<Told> = kima.places().map { (path, body) ->
        val json: JsonObject = KimaJson.parseToJsonElement(body).jsonObject
        Told(path, json.getValue("currentTime").jsonPrimitive.content.toDouble(), json["duration"]?.jsonPrimitive?.content?.toDouble(), json.getValue("isFinished").jsonPrimitive.content.toBoolean())
    }

    /**
     * Plays [entries] from [at] until something was heard, then pauses. Gives the place at the moment the
     * pause was asked for: the stand-in clock runs ahead on its own while the player's thread takes the
     * pause, so on a busy machine the player can stop seconds later than a phone would.
     */
    private fun ExoPlayer.startAndPause(entries: List<QueueTrack>, at: Double): Long {
        playSpoken(entries, at)
        // Something of it was heard: a pause at its very first moment would say nothing.
        RobolectricUtil.runMainLooperUntil { isPlaying && wholePositionMillis() > (at * 1000).toLong() }
        val asked = currentPosition
        pause()
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(this)
        return asked
    }

    /**
     * The first of [places] that is well away from where the player stands. Where a pause lands is
     * chance, and a place within a second of the one told last is not told again.
     */
    private fun ExoPlayer.awayFromHere(vararg places: Long): Long = places.first { abs(it - wholePositionMillis()) > 2_000 }

    private fun waiting() = runBlocking { db.outbox().all() }

    // ---- Where it starts ----

    @Test
    fun `an episode starts where the account stopped, streamed from its own route with the key`() {
        val player = player()
        engine(player)
        val stopped = episode(progress = ListenProgress(seconds = 20.0, percent = 33.3))

        player.playSpoken(listOf(stopped.toQueueTrack()), stopped.progress!!.resumeSeconds)
        assertEquals("Before anything is loaded, the place is the saved one", 20_000, player.currentPosition)
        RobolectricUtil.runMainLooperUntil { player.isPlaying }

        assertTrue(player.currentPosition >= 20_000)
        val request = kima.streams().first()
        assertEquals("/api/podcasts/p1/episodes/e1/stream", request.url.encodedPath)
        assertEquals("the-key", request.headers["X-API-Key"])
        assertNull("No quality, and never a key, in the address", request.url.query)
        assertEquals(SpokenIds.episode("e1"), player.currentMediaItem?.mediaId)
    }

    @Test
    fun `an episode heard to the end starts from the beginning, and one never started too`() {
        assertEquals(0.0, ListenProgress(seconds = 1800.0, percent = 100.0, finished = true).resumeSeconds, 0.0)
        assertEquals(600.0, ListenProgress(seconds = 600.0).resumeSeconds, 0.0)
        val player = player()
        engine(player)

        player.playSpoken(listOf(episode().toQueueTrack()), 0.0)

        assertEquals(0, player.currentPosition)
        assertFalse("One episode is not shuffled or repeated", player.shuffleModeEnabled || player.repeatMode != Player.REPEAT_MODE_OFF)
    }

    // ---- The place is told ----

    @Test
    fun `the place is told at a pause, after a seek and at the end, and only the end is finished`() {
        val player = player()
        engine(player)
        val asked = player.startAndPause(listOf(episode().toQueueTrack()), 0.0)
        await("the pause is told") { told().size == 1 }

        val atPause = told().single()
        assertEquals("/api/podcasts/p1/episodes/e1/progress", atPause.path)
        // The place is read when the pause is asked for; the player may settle a few hundredths further.
        assertEquals(asked / 1000.0, atPause.seconds, 0.5)
        assertEquals(60.0, atPause.length!!, 0.0)
        assertFalse(atPause.finished)

        val sought = player.awayFromHere(30_000, 40_000)
        player.seekTo(sought)
        await("the seek is told") { told().size == 2 }
        assertEquals(Told(atPause.path, sought / 1000.0, 60.0, false), told()[1])

        // Nearly at the end is not the end.
        player.seekTo(59_000)
        await("the second seek is told") { told().size == 3 }
        assertFalse(told()[2].finished)

        player.play()
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_ENDED)
        await("the end is told") { told().size == 4 }
        assertEquals("At the end the place is the whole length", Told(atPause.path, 60.0, 60.0, true), told()[3])
        pass(500)
        Thread.sleep(100)
        assertEquals("And it is told once", 4, told().size)
        assertTrue("Nothing waits: the server took everything", waiting().isEmpty())
    }

    @Test
    fun `while it plays the place is told every fifteen seconds`() {
        val player = player()
        engine(player)
        // The time of the main thread, which the engine's timer counts in: starting to play takes some of it.
        val started = SystemClock.uptimeMillis()
        player.playSpoken(listOf(episode(seconds = 300).toQueueTrack()), 0.0)
        RobolectricUtil.runMainLooperUntil { player.isPlaying && player.currentPosition > 0 }
        assertTrue(told().isEmpty())

        pass((started + PlaybackEngine.PLACE_EVERY_MILLIS - 1_000 - SystemClock.uptimeMillis()).coerceAtLeast(0))
        assertTrue("Not before its time", told().isEmpty())
        pass(1_000)
        await("the first place while playing") { told().isNotEmpty() }

        val first = told().first()
        assertTrue(first.seconds > 0 && !first.finished)
        assertEquals(300.0, first.length!!, 0.0)
    }

    @Test
    fun `opening something without listening says nothing about its place`() {
        val player = player()
        engine(player)
        player.setMediaItems(listOf(episode().toQueueTrack().toMediaItem()))
        player.prepare()
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_READY)

        // Replaced before a second of it was heard.
        player.setMediaItems(listOf(track("t1").toMediaItem()))
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        pass(500)
        Thread.sleep(150)

        assertTrue("A place at the very start would wipe the one of another device", told().isEmpty())
    }

    @Test
    fun `what was playing when something else is chosen keeps its place, and so does what plays when the service goes`() {
        val player = player()
        val engine = engine(player)
        player.playSpoken(listOf(episode("e1", seconds = 300).toQueueTrack()), 10.0)
        RobolectricUtil.runMainLooperUntil { player.isPlaying }

        player.playSpoken(listOf(episode("e2", seconds = 300).toQueueTrack()), 5.0)
        await("the first episode's place") { told().any { it.path.contains("/e1/") } }
        val first = told().last { it.path.contains("/e1/") }
        assertTrue("Where it was, not where the new one starts", first.seconds >= 10.0 && !first.finished)

        RobolectricUtil.runMainLooperUntil { player.isPlaying }
        engine.detach()
        await("the second episode's place") { told().any { it.path.contains("/e2/") } }
        assertTrue(told().last { it.path.contains("/e2/") }.seconds >= 5.0)
    }

    @Test
    fun `a server out of reach leaves one place waiting, the newest, which is sent when it is back`() {
        kima.placeAnswer = FakeKima.NO_ANSWER
        val player = player()
        engine(player)
        player.startAndPause(listOf(episode().toQueueTrack()), 0.0)
        await("the place waits") { waiting().size == 1 }

        val newer = player.awayFromHere(20_000, 30_000)
        player.seekTo(newer)
        await("the newer place took its place") { waiting().singleOrNull()?.position == newer / 1000.0 }
        player.seekTo(45_000)
        await("and the newest after it") { waiting().singleOrNull()?.position == 45.0 }

        val entry = waiting().single()
        assertEquals(listOf(OutboxKind.EPISODE_PLACE, "e1", "p1", 60.0, false, HEARD_AT), listOf(entry.kind, entry.trackId, entry.podcastId, entry.duration, entry.finished, entry.at))

        kima.placeAnswer = null
        val before = told().size
        assertTrue(runBlocking { outbox.flush() } is io.github.oxygengs.kimahub.core.net.Outcome.Ok)

        assertEquals("One request, for the newest place", listOf(45.0), told().drop(before).map { it.seconds })
        assertTrue(waiting().isEmpty())
    }

    @Test
    fun `an answer that will not change is not kept, and neither is anything after unlinking`() {
        kima.placeAnswer = 404
        val player = player()
        engine(player)
        player.startAndPause(listOf(episode().toQueueTrack()), 0.0)
        await("the place was sent") { told().size == 1 }
        pass(200)
        Thread.sleep(150)
        assertTrue("The show is no longer followed: nothing to keep", waiting().isEmpty())

        // Unlinked while the episode sits there: its place is nobody's any more.
        kima.placeAnswer = null
        player.seekTo(player.awayFromHere(40_000, 20_000))
        await("the seek is told") { told().size == 2 }
        stop.tryEmit(Unit)
        org.robolectric.shadows.ShadowLooper.idleMainLooper()
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        pass(500)
        Thread.sleep(150)

        assertEquals(0, player.mediaItemCount)
        assertEquals(2, told().size)
    }

    // ---- A book in several files ----

    @Test
    fun `a book plays from one file into the next and is finished at the end of the last one`() {
        val player = player()
        engine(player)

        player.playSpoken(book().toQueue(), 0.0)
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_ENDED)
        await("the end of the book is told") { told().lastOrNull()?.finished == true }

        val asked = kima.streams().map { "${it.url.encodedPath}?${it.url.encodedQuery}" }.distinct()
        assertEquals(listOf(1, 2, 3).map { "/api/audiobooks/b1/stream?trackIndex=$it" }, asked)
        assertTrue(kima.streams().all { it.headers["X-API-Key"] == "the-key" })
        assertEquals(Told("/api/audiobooks/b1/progress", 60.0, 60.0, true), told().last())
        assertTrue("The end of a file is not the end of the book", told().dropLast(1).none { it.finished })
        assertEquals(2, player.currentMediaItemIndex)
    }

    @Test
    fun `a place in the whole book is a file and a second in it, both ways`() {
        val player = player()
        engine(player)
        val queue = book().toQueue()

        player.playSpoken(queue, 25.5)
        assertEquals("In the second file", 1 to 5_500L, player.currentMediaItemIndex to player.currentPosition)
        assertEquals(25_500, player.wholePositionMillis())
        assertEquals(60_000, player.wholeDurationMillis())
        RobolectricUtil.runMainLooperUntil { player.isPlaying }
        player.pause()
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        await("the pause is told") { told().isNotEmpty() }

        val atPause = told().last()
        assertEquals("/api/audiobooks/b1/progress", atPause.path)
        assertEquals("Counted from the start of the book, not of the file", player.wholePositionMillis() / 1000.0, atPause.seconds, 0.05)
        assertTrue(atPause.seconds >= 25.5 && player.currentMediaItemIndex >= 1)
        assertEquals(60.0, atPause.length!!, 0.0)

        val sought = player.awayFromHere(45_000, 50_000)
        player.seekWhole(sought)
        assertEquals(2 to sought - 40_000, player.currentMediaItemIndex to player.currentPosition)
        await("the new place is told") { told().last().seconds == sought / 1000.0 }
        player.seekWhole(45_000)

        player.skipBy(-Skip.BACK_MILLIS)
        assertEquals("Ten seconds back is in the file before", 1 to 15_000L, player.currentMediaItemIndex to player.currentPosition)
        player.skipBy(-Skip.BACK_MILLIS)
        player.skipBy(-Skip.BACK_MILLIS)
        assertEquals(0 to 15_000L, player.currentMediaItemIndex to player.currentPosition)
        player.skipBy(Skip.FORWARD_MILLIS)
        assertEquals("Thirty seconds forward crosses a whole file", 2 to 5_000L, player.currentMediaItemIndex to player.currentPosition)
        player.seekWhole(3_000)
        player.skipBy(-Skip.BACK_MILLIS)
        assertEquals("Not before the start", 0 to 0L, player.currentMediaItemIndex to player.currentPosition)
        await("the last place is told") { told().size >= 2 && waiting().isEmpty() }
        assertTrue(told().none { it.finished })
    }

    @Test
    fun `playing on from the end of one file, the place goes on counting over the whole book`() {
        val player = player()
        engine(player)

        player.playSpoken(book().toQueue(), 19.0)
        // Well into the second file. On the test's clock the player now and then has to wait for the
        // audio, where the first file ends for instance. That is a pause too, and it is told; a pause
        // within a second of it is the same place and is not told again. So what was told last is the
        // place of the pause that was asked for, or one less than a second before it.
        RobolectricUtil.runMainLooperUntil { player.currentMediaItemIndex >= 1 && player.isPlaying && player.wholePositionMillis() >= (FILE + 2) * 1000L }
        player.pause()
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        val stands = player.wholePositionMillis() / 1000.0
        await("the pause is told") { told().lastOrNull()?.let { it.seconds <= stands + 0.05 && it.seconds > stands - PlaybackEngine.SAME_PLACE_SECONDS } == true }

        assertTrue(player.currentMediaItemIndex >= 1)
        assertEquals("It stands where it was paused", stands, player.wholePositionMillis() / 1000.0, 0.0)
        assertTrue("More than the first file holds", told().last().seconds >= FILE)
    }

    // ---- Chapters and the sleep timer ----

    @Test
    fun `the sleep timer stops at the end of the chapter, inside a file, at its end, and across files`() {
        val player = player()
        engine(player)
        player.setMediaItems(book().toQueue().map { it.toMediaItem() })
        player.prepare()

        // Chapter one ends ten seconds into the first file.
        sleep.atEndOfChapter()
        player.play()
        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }
        assertEquals(0, player.currentMediaItemIndex)
        assertTrue("Stopped at the chapter's end, not the file's: ${player.currentPosition}", player.currentPosition in 10_000..11_000)
        assertNull("The timer has done its work and is off again", sleep.state.value)

        // Chapter two ends where the first file ends.
        sleep.atEndOfChapter()
        player.play()
        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }
        assertEquals(0, player.currentMediaItemIndex)
        assertNull(sleep.state.value)
        assertTrue(player.wholePositionMillis() in 19_000..20_000)

        // Chapter three runs through the whole second file and ten seconds into the third.
        sleep.atEndOfChapter()
        player.play()
        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }
        assertEquals("The end of the second file was not the chapter's", 2, player.currentMediaItemIndex)
        assertTrue("${player.currentPosition}", player.currentPosition in 10_000..11_000)
        assertNull(sleep.state.value)

        // The last chapter ends with the book.
        sleep.atEndOfChapter()
        player.play()
        RobolectricUtil.runMainLooperUntil { !player.isPlaying && sleep.state.value == null }
        assertEquals(2, player.currentMediaItemIndex)
        assertTrue(player.wholePositionMillis() >= 59_000)
    }

    @Test
    fun `a seek while the timer waits moves the stop to the chapter that then sounds`() {
        val player = player()
        engine(player)
        player.setMediaItems(book().toQueue().map { it.toMediaItem() })
        player.prepare()
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_READY)

        // Set in chapter two, which ends with the file; then back into chapter one.
        player.seekTo(12_000)
        sleep.atEndOfChapter()
        player.seekTo(3_000)
        player.play()
        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }
        assertTrue("${player.currentPosition}", player.currentPosition in 10_000..11_000)

        // Set in chapter one; then forward into chapter two: the stop at ten seconds is gone.
        player.seekTo(3_000)
        sleep.atEndOfChapter()
        player.seekTo(12_000)
        player.play()
        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }
        assertTrue("${player.currentPosition}", player.currentPosition >= 19_000)
        assertEquals(0, player.currentMediaItemIndex)

        // A timer that is switched off in time does nothing.
        player.seekTo(3_000)
        sleep.atEndOfChapter()
        sleep.cancel()
        player.play()
        RobolectricUtil.runMainLooperUntil { player.currentMediaItemIndex == 1 }
        assertTrue(player.playWhenReady)
    }

    @Test
    fun `without chapters the end of the chapter is the end of what plays, for a book, an episode and music`() {
        val player = player()
        engine(player)

        player.setMediaItems(book(chapters = false).toQueue().map { it.toMediaItem() })
        player.prepare()
        sleep.atEndOfChapter()
        player.play()
        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }
        assertEquals("A book without chapters stops with its file", 0, player.currentMediaItemIndex)
        assertNull(sleep.state.value)

        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        player.prepare()
        sleep.atEndOfChapter()
        player.play()
        RobolectricUtil.runMainLooperUntil { !player.playWhenReady }
        assertEquals("t1", player.currentMediaItem?.mediaId)
        assertNull(sleep.state.value)
    }

    // ---- Speed ----

    @Test
    fun `episodes and books play at their own remembered speeds with the voice at its pitch, and music at its own`() {
        preferences.value = PlaybackPreferences(podcastSpeed = 1.5f, bookSpeed = 0.75f)
        val player = player()
        engine(player)

        player.playSpoken(listOf(episode().toQueueTrack()), 0.0)
        assertEquals(PlaybackParameters(1.5f, 1f), player.playbackParameters)

        preferences.value = preferences.value.copy(podcastSpeed = 3f)
        await("the new speed") { player.playbackParameters.speed == 3f }
        assertEquals(1f, player.playbackParameters.pitch, 0f)

        player.playSpoken(book().toQueue(), 0.0)
        assertEquals(PlaybackParameters(0.75f, 1f), player.playbackParameters)
        RobolectricUtil.runMainLooperUntil { player.currentMediaItemIndex == 1 }
        assertEquals("The same book, the next file", 0.75f, player.playbackParameters.speed, 0f)

        player.setMediaItems(listOf(track("t1").toMediaItem()))
        player.prepare()
        player.play()
        assertEquals("Music is never sped up", PlaybackParameters.DEFAULT, player.playbackParameters)
        preferences.value = preferences.value.copy(bookSpeed = 2f, podcastSpeed = 2f)
        pass(100)
        assertEquals(PlaybackParameters.DEFAULT, player.playbackParameters)
    }

    // ---- What is done for music is not done here ----

    @Test
    fun `an episode is no play, is not levelled, warmed up or shared, and another device's music does not take its place`() {
        quality = Quality.Low
        preferences.value = PlaybackPreferences(levelling = true)
        val events = MutableSharedFlow<ServerEvent>(extraBufferCapacity = 4)
        val player = player()
        engine(player, events = { events })
        pass(200)

        player.playSpoken(listOf(episode(seconds = 20).toQueueTrack()), 0.0)
        RobolectricUtil.runMainLooperUntil { player.isPlaying }
        val entries = listOf("x", "y").joinToString(",") { """{"id":"$it","title":"Title $it","duration":${FakeKima.SECONDS}}""" }
        kima.onAnotherDevice = """{"playbackType":"track","trackId":"x","queue":[$entries],"currentIndex":0,"isShuffle":false,"position":0,"changedBy":"Tablet","updatedAt":"2026-01-01T13:00:00.000Z"}"""
        assertTrue(events.tryEmit(ServerEvent(ServerEvent.PLAYBACK_STATE, buildJsonObject { put("updatedAt", "2026-01-01T13:00:00.000Z") })))
        pass(1_500)
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_ENDED)
        await("the end is told") { told().lastOrNull()?.finished == true }
        // Time for anything that would wrongly be sent: the settle of a queue save, the report of a play.
        pass(PlaybackEngine.SAVE_EVERY_MILLIS * PlaybackEngine.SHARE_EVERY_SAVES)
        Thread.sleep(200)
        pass(1_500)

        assertEquals(SpokenIds.episode("e1"), player.currentMediaItem?.mediaId)
        assertEquals(1, player.mediaItemCount)
        assertEquals("Not a play", emptyList<String>(), kima.plays())
        assertEquals("Nothing to prepare", emptyList<String>(), kima.prewarms())
        assertEquals("Not the account's queue", emptyList<String>(), kima.savedStates())
        assertTrue("Its loudness is not asked", kima.requests.none { it.url.encodedPath == "/api/library/tracks/loudness" })
        assertTrue("Nor is Flow", kima.flowRequests().isEmpty())
        assertEquals(1f, player.volume, 0f)
        assertTrue("Nothing of it waits as a play either", waiting().isEmpty())
    }

    @Test
    fun `music after a book is music as before, and the book kept its place`() {
        quality = Quality.Low
        val player = player()
        engine(player)
        pass(200)
        player.startAndPause(book().toQueue(), 30.0)
        await("the book's pause is told") { told().isNotEmpty() }
        val places = told().size

        player.setMediaItems(listOf(track("t1"), track("t2")).map { it.toMediaItem() })
        player.prepare()
        player.play()
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_ENDED)

        await("both tracks reported") { kima.plays().size == 2 }
        assertTrue(kima.plays().all { it.contains(""""trackId":"t""") })
        assertEquals("The next track was warmed up", listOf("/api/library/tracks/t2/prewarm?quality=low"), kima.prewarms())
        assertEquals(PlaybackParameters.DEFAULT, player.playbackParameters)
        await("the music queue is shared") {
            pass(500)
            kima.savedStates().isNotEmpty()
        }
        assertTrue(kima.savedStates().last().contains(""""playbackType":"track""""))
        assertTrue(kima.savedStates().none { it.contains("book:") || it.contains("episode:") })
        assertTrue("No place of a track is ever told", told().drop(places).all { it.path == "/api/audiobooks/b1/progress" && !it.finished })
        assertEquals(listOf("t1", "t2"), store().read().tracks.map { it.id })
    }

    @Test
    fun `a file of a book that cannot be played is not stepped over`() {
        val detail = book()
        kima.broken["b1/2"] = 404
        val player = player()
        engine(player)

        player.playSpoken(detail.toQueue(), 0.0)
        RobolectricUtil.runMainLooperUntil { player.playerError != null }
        pass(500)

        assertTrue("Still where it failed, not in the third file", player.currentMediaItemIndex <= 1)
        assertTrue(kima.streams().none { it.url.queryParameter("trackIndex") == "3" })
    }

    // ---- Kept on the device ----

    @Test
    fun `a downloaded episode plays with the server shut down, and its place waits for the server`() {
        val kept = episode(seconds = 20)
        runBlocking {
            offline.saveEpisode(kept)
            assertEquals(QueueResult.Finished, downloader.runQueue())
            withTimeout(10_000) { offline.trackStates.first { it[SpokenIds.episode("e1")] == SavedState.DONE } }
        }
        assertNotNull(offline.localFile(SpokenIds.episode("e1")))
        val fetched = kima.requests.size
        noConnection = true

        val player = player()
        engine(player)
        player.playSpoken(listOf(kept.toQueueTrack()), 5.0)
        TestPlayerRunHelper.runUntilPlaybackState(player, Player.STATE_ENDED)
        await("the end waits to be told") { waiting().singleOrNull()?.finished == true }

        assertNull(player.playerError)
        // (Looking at the account's saved queue when the player starts is the one thing that is asked.)
        assertTrue("Not one request for audio: it came from the device", kima.requests.drop(fetched).all { it.url.encodedPath == "/api/playback-state" && it.method == "GET" })
        val entry = waiting().single()
        assertEquals(listOf(OutboxKind.EPISODE_PLACE, "e1", "p1", 20.0, 20.0), listOf(entry.kind, entry.trackId, entry.podcastId, entry.position, entry.duration))

        noConnection = false
        assertTrue(runBlocking { outbox.flush() } is io.github.oxygengs.kimahub.core.net.Outcome.Ok)
        assertEquals(Told("/api/podcasts/p1/episodes/e1/progress", 20.0, 20.0, true), told().single())
    }

    // ---- Addresses, entries and the buttons of a headset ----

    @Test
    fun `episodes and books are addressed inside the app without the server or the key, and resolved when loaded`() {
        val entry = episode().toQueueTrack()
        val file = book().toQueue()[1]
        assertEquals("kimahub://episode/p1/e1", entry.toMediaItem().localConfiguration?.uri.toString())
        assertEquals("kimahub://book/b1/2", file.toMediaItem().localConfiguration?.uri.toString())
        assertEquals("kimahub://book/b1", KimaUris.book("b1", null).toString())
        assertEquals("p1" to "e1", KimaUris.episodeOf(KimaUris.episode("p1", "e1")))
        assertEquals("b1" to 2, KimaUris.bookOf(KimaUris.book("b1", 2)))
        assertEquals("b1" to null, KimaUris.bookOf(KimaUris.book("b1", null)))
        assertNull(KimaUris.bookOf(KimaUris.track("b1")))
        assertNull(KimaUris.episodeOf(KimaUris.book("p1", 1)))
        assertNull("A track's address is never an episode's", KimaUris.trackId(KimaUris.episode("p1", "e1")))

        val source = KimaDataSource({ connection }, { Quality.Low }, base)
        val home = kima.server.url("/").toString().trimEnd('/')
        assertEquals("$home/api/podcasts/p1/episodes/e1/stream", source.resolve(DataSpec(KimaUris.episode("p1", "e1"))).uri.toString())
        assertEquals("$home/api/audiobooks/b1/stream?trackIndex=2", source.resolve(DataSpec(KimaUris.book("b1", 2))).uri.toString())
        assertEquals("$home/api/audiobooks/b1/stream", source.resolve(DataSpec(KimaUris.book("b1", null))).uri.toString())
        assertEquals("$home/api/podcasts/p1/cover", source.resolve(DataSpec(KimaUris.cover("/podcasts/p1/cover"))).uri.toString())
        connection = null
        assertTrue(runCatching { source.resolve(DataSpec(KimaUris.episode("p1", "e1"))) }.exceptionOrNull() is NotLinkedException)
    }

    @Test
    fun `an entry carries everything across to the service and back, and comes back after the app was killed`() {
        val entry = episode().toQueueTrack()
        val queue = book().toQueue()
        assertEquals(entry, entry.toMediaItem().toQueueTrack())
        assertEquals(queue, queue.map { it.toMediaItem().toQueueTrack() })
        assertEquals(MediaKind.BookFile, queue[0].toMediaItem().kind)
        assertEquals(MediaKind.Music, track("t1").toMediaItem().kind)
        assertNull("Music entries carry nothing new", track("t1").toMediaItem().mediaMetadata.extras?.getString("kima.kind"))
        // What a controller hands over comes without its address; the service gives it back by kind.
        assertEquals("kimahub://book/b1/3", addressOf(queue[2].toMediaItem().buildUpon().setUri(null as String?).build()).toString())
        assertEquals("kimahub://track/t1", addressOf(track("t1").toMediaItem()).toString())

        val first = player()
        val engine = engine(first)
        first.setMediaItems(queue.map { it.toMediaItem() }, 1, 7_000)
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(first)
        engine.detach()
        first.release()

        val second = player()
        engine(second)
        assertEquals(queue, (0 until second.mediaItemCount).map { second.getMediaItemAt(it).toQueueTrack() })
        assertEquals(1 to 7_000L, second.currentMediaItemIndex to second.currentPosition)
        assertEquals(27_000, second.wholePositionMillis())
        pass(300)
        Thread.sleep(100)
        assertTrue("A queue that was only put back tells no place", told().isEmpty())
    }

    @Test
    fun `for the lock screen and a headset, previous and next are ten seconds back and thirty forward, and for music what they were`() {
        val player = player()
        engine(player)
        val shown = SpokenSessionPlayer(player)
        player.startAndPause(listOf(episode(seconds = 120).toQueueTrack()), 50.0)
        player.seekTo(50_000)

        for (command in listOf(Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_PREVIOUS, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)) {
            assertTrue("A queue of one still has the two buttons", shown.isCommandAvailable(command) && shown.availableCommands.contains(command))
        }
        assertFalse("The player itself has no next for a queue of one", player.isCommandAvailable(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM))
        shown.seekToNext()
        assertEquals(80_000, player.currentPosition)
        shown.seekToPrevious()
        assertEquals(70_000, player.currentPosition)
        shown.seekToNextMediaItem()
        shown.seekToPreviousMediaItem()
        assertEquals(90_000, player.currentPosition)
        shown.seekBack()
        shown.seekForward()
        assertEquals(110_000, player.currentPosition)
        shown.seekToNext()
        assertTrue("Past the end is the end: ${player.currentPosition}", player.currentPosition in 119_000..120_000)
        shown.shuffleModeEnabled = true
        assertFalse(player.shuffleModeEnabled)

        // A book: the buttons skip inside it, across its files, instead of jumping from file to file.
        player.startAndPause(book().toQueue(), 15.0)
        player.seekWhole(15_000)
        shown.seekToNext()
        assertEquals(2 to 5_000L, player.currentMediaItemIndex to player.currentPosition)
        shown.seekToPrevious()
        assertEquals(1 to 15_000L, player.currentMediaItemIndex to player.currentPosition)

        // Music: exactly the player's own.
        player.setMediaItems(listOf(track("t1"), track("t2"), track("t3")).map { it.toMediaItem() }, 1, 0)
        TestPlayerRunHelper.runUntilPendingCommandsAreFullyHandled(player)
        assertEquals(player.availableCommands, shown.availableCommands)
        shown.seekToNext()
        assertEquals("t3", player.currentMediaItem?.mediaId)
        assertFalse(shown.hasNextMediaItem())
        shown.seekToPreviousMediaItem()
        assertEquals("t2", player.currentMediaItem?.mediaId)
        shown.shuffleModeEnabled = true
        assertTrue(player.shuffleModeEnabled)
    }

    private companion object {
        const val FILE = 20
        const val HEARD_AT = 1_767_268_800_000L
    }
}
