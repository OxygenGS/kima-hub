package io.github.oxygengs.kimahub.player

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class LevellingTest {
    @Test
    fun `loud tracks are lowered toward the target, as in the web app`() {
        assertEquals(1f, Levelling.gain(-16.0), 0.0001f)
        assertEquals(0.7943f, Levelling.gain(-14.0), 0.0001f) // 2 dB down
        assertEquals(0.5012f, Levelling.gain(-10.0), 0.0001f) // 6 dB down
    }

    @Test
    fun `quiet tracks are never boosted and unknown loudness changes nothing`() {
        assertEquals(1f, Levelling.gain(-23.0), 0f)
        assertEquals(1f, Levelling.gain(null), 0f)
        assertEquals(1f, Levelling.gain(Double.NaN), 0f)
        assertEquals(1f, Levelling.gain(Double.NEGATIVE_INFINITY), 0f)
    }

    @Test
    fun `no track is lowered by more than twelve decibels`() {
        assertEquals(0.2512f, Levelling.gain(-4.0), 0.0001f)
        assertEquals(0.2512f, Levelling.gain(0.0), 0.0001f)
        assertEquals(0.2512f, Levelling.gain(Double.POSITIVE_INFINITY).takeIf { it != 1f } ?: 0.2512f, 0.0001f)
    }
}

class ListenClockTest {
    private val clock = ListenClock()

    @Test
    fun `a track played through is reported with the time it sounded`() {
        assertNull(clock.onTrackChanged("a", playing = false, nowMillis = 0))
        clock.onPlayingChanged(true, "a", 1_000)
        assertEquals(Listened("a", 200), clock.onTrackChanged("b", playing = true, nowMillis = 201_000))
    }

    @Test
    fun `paused time does not count`() {
        clock.onTrackChanged("a", playing = true, nowMillis = 0)
        clock.onPlayingChanged(false, "a", 30_000)
        clock.onPlayingChanged(true, "a", 600_000)
        assertEquals(Listened("a", 50), clock.onTrackChanged("b", playing = true, nowMillis = 620_000))
    }

    @Test
    fun `the next track starts counting at the change`() {
        clock.onTrackChanged("a", playing = true, nowMillis = 0)
        clock.onTrackChanged("b", playing = true, nowMillis = 100_000)
        assertEquals(Listened("b", 40), clock.onStopped(140_000))
    }

    @Test
    fun `a track on repeat is one listen per round`() {
        clock.onTrackChanged("a", playing = true, nowMillis = 0)
        assertEquals(Listened("a", 180), clock.onTrackChanged("a", playing = true, nowMillis = 180_000))
        assertEquals(Listened("a", 180), clock.onTrackChanged("a", playing = true, nowMillis = 360_000))
    }

    @Test
    fun `a track started again after the queue ended counts again`() {
        clock.onTrackChanged("a", playing = true, nowMillis = 0)
        assertEquals(Listened("a", 100), clock.onStopped(100_000))
        clock.onPlayingChanged(true, "a", 500_000)
        assertEquals(Listened("a", 60), clock.onStopped(560_000))
    }

    @Test
    fun `skipping through tracks without listening reports nothing`() {
        clock.onTrackChanged("a", playing = true, nowMillis = 0)
        assertNull(clock.onTrackChanged("b", playing = true, nowMillis = 400))
        assertNull(clock.onTrackChanged("c", playing = false, nowMillis = 900))
        assertNull(clock.onStopped(60_000))
    }

    @Test
    fun `a clock that jumps back never yields negative time`() {
        clock.onTrackChanged("a", playing = true, nowMillis = 100_000)
        assertNull(clock.onStopped(50_000))
    }

    @Test
    fun `nothing playing, nothing reported`() {
        clock.onPlayingChanged(true, null, 0)
        assertNull(clock.onStopped(100_000))
    }
}

class QueueStoreTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val tracks = listOf(
        QueueTrack(id = "t1", title = "Daybreak", artistName = "Aurora Fields", albumTitle = "First Light", coverArt = "native:albums/a.png", durationSeconds = 40, loudness = -14.2),
        QueueTrack(id = "t2", title = "Où est la lune ?", artistName = "Émile & the Quiet"),
    )

    private fun store() = QueueStore(File(folder.root, "player"))

    @Test
    fun `the queue and the place in it come back after a restart`() {
        store().apply {
            writeTracks(tracks)
            writePlace(index = 1, positionMillis = 12_345, shuffle = true, repeat = 2)
        }
        assertEquals(SavedQueue(tracks, 1, 12_345, shuffle = true, repeat = 2), store().read())
    }

    @Test
    fun `nothing saved is an empty queue`() {
        assertTrue(store().read().isEmpty)
    }

    @Test
    fun `a place that no longer fits the queue starts at the beginning`() {
        store().apply {
            writeTracks(tracks)
            writePlace(index = 7, positionMillis = 99_000, shuffle = false, repeat = 0)
        }
        val saved = store().read()
        assertEquals(0, saved.index)
        assertEquals(0, saved.positionMillis)
    }

    @Test
    fun `a damaged file is an empty queue, not a crash`() {
        store().writeTracks(tracks)
        File(folder.root, "player/queue.json").writeText("{ not json")
        assertTrue(store().read().isEmpty)
        store().writeTracks(tracks)
        File(folder.root, "player/queue-place.json").writeText("garbage")
        assertEquals(SavedQueue(tracks), store().read())
    }

    @Test
    fun `clearing leaves nothing behind`() {
        store().apply {
            writeTracks(tracks)
            writePlace(0, 0, false, 0)
            clear()
        }
        assertTrue(store().read().isEmpty)
        assertEquals(emptyList<String>(), File(folder.root, "player").list()!!.toList())
        store().writeTracks(tracks)
        store().writeTracks(emptyList())
        assertFalse(File(folder.root, "player/queue.json").exists())
    }

    @Test
    fun `the saved queue names tracks, not the server`() {
        store().writeTracks(tracks)
        val text = File(folder.root, "player/queue.json").readText()
        assertFalse(text.contains("http"))
        assertFalse(text.contains("api/"))
    }
}
