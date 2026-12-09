package io.github.oxygengs.kimahub.player

import android.os.Looper
import androidx.media3.common.Player
import androidx.media3.common.SimpleBasePlayer
import com.google.common.collect.ImmutableList
import io.github.oxygengs.kimahub.core.model.SpokenIds
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** What the widget and the tile are told of the player, with and without the playback service. */
@RunWith(RobolectricTestRunner::class)
class NowPlayingTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val tracks = listOf(
        QueueTrack(id = "t1", title = "Daybreak", artistName = "Aurora Fields", coverArt = "native:albums/a.png"),
        QueueTrack(id = "t2", title = "Low Tide", artistName = "Aurora Fields"),
    )

    private fun store() = QueueStore(File(folder.root, "player"))

    /** A player that is in the given state and does nothing. */
    private class Standing(private val queue: List<QueueTrack>, private val index: Int, private val playWhenReady: Boolean, private val playback: Int) : SimpleBasePlayer(Looper.getMainLooper()) {
        override fun getState(): State = State.Builder()
            .setAvailableCommands(Player.Commands.Builder().addAllCommands().build())
            .setPlaylist(ImmutableList.copyOf(queue.mapIndexed { at, track -> MediaItemData.Builder(at.toLong()).setMediaItem(track.toMediaItem()).build() }))
            .setCurrentMediaItemIndex(if (queue.isEmpty()) 0 else index)
            .setPlayWhenReady(playWhenReady, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
            .setPlaybackState(playback)
            .build()
    }

    @Test
    fun `before the service has run, it is what was kept of the queue, and paused`() {
        val store = store().apply {
            writeTracks(tracks)
            writePlace(index = 1, positionMillis = 5_000, shuffle = false, repeat = 0)
        }
        val now = NowPlaying(store)
        assertNull(now.state.value.entry)

        now.recall()

        assertEquals("Low Tide", now.state.value.entry?.title)
        assertFalse(now.state.value.isPlaying)
    }

    @Test
    fun `nothing kept is nothing queued`() {
        val now = NowPlaying(store())
        now.recall()
        assertEquals(Playing(), now.state.value)
    }

    @Test
    fun `the service says what plays, and whether it does`() {
        val now = NowPlaying(store())

        now.tell(Standing(tracks, index = 0, playWhenReady = true, playback = Player.STATE_READY))
        assertEquals("Daybreak", now.state.value.entry?.title)
        assertEquals("native:albums/a.png", now.state.value.entry?.coverArt)
        assertTrue(now.state.value.isPlaying)

        // A track that was asked for and is still loading counts as playing: the button shows "pause".
        now.tell(Standing(tracks, index = 1, playWhenReady = true, playback = Player.STATE_BUFFERING))
        assertEquals("Low Tide", now.state.value.entry?.title)
        assertTrue(now.state.value.isPlaying)

        now.tell(Standing(tracks, index = 1, playWhenReady = false, playback = Player.STATE_READY))
        assertFalse(now.state.value.isPlaying)

        // At the end of the queue the button is "play" again.
        now.tell(Standing(tracks, index = 1, playWhenReady = true, playback = Player.STATE_ENDED))
        assertFalse(now.state.value.isPlaying)

        now.tell(Standing(emptyList(), index = 0, playWhenReady = true, playback = Player.STATE_IDLE))
        assertEquals(Playing(), now.state.value)
    }

    @Test
    fun `an episode is told as spoken, for the buttons that skip`() {
        val now = NowPlaying(store())
        val episode = QueueTrack(id = SpokenIds.episode("e1"), title = "Episode one", artistName = "The Show", kind = MediaKind.Episode, podcastId = "p1", episodeId = "e1")
        now.tell(Standing(listOf(episode), index = 0, playWhenReady = true, playback = Player.STATE_READY))
        assertTrue(now.state.value.entry!!.isSpoken)
    }

    @Test
    fun `what the service said is not overwritten by what was kept before`() {
        val store = store().apply {
            writeTracks(tracks)
            writePlace(index = 1, positionMillis = 0, shuffle = false, repeat = 0)
        }
        val now = NowPlaying(store)
        now.tell(Standing(tracks, index = 0, playWhenReady = true, playback = Player.STATE_READY))

        now.recall()

        assertEquals("Daybreak", now.state.value.entry?.title)
        assertTrue(now.state.value.isPlaying)
    }

    @Test
    fun `when the service goes, the queue stays and nothing plays`() {
        val now = NowPlaying(store())
        now.tell(Standing(tracks, index = 0, playWhenReady = true, playback = Player.STATE_READY))

        now.stopped()

        assertEquals("Daybreak", now.state.value.entry?.title)
        assertFalse(now.state.value.isPlaying)
    }

    @Test
    fun `unlinking forgets what was queued, and does not read it back`() {
        val store = store().apply {
            writeTracks(tracks)
            writePlace(index = 0, positionMillis = 0, shuffle = false, repeat = 0)
        }
        val now = NowPlaying(store)
        now.recall()

        runBlocking { now.clear() }
        now.recall()

        assertEquals(Playing(), now.state.value)
    }
}
