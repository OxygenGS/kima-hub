package io.github.oxygengs.kimahub.surfaces

import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import android.service.quicksettings.Tile
import android.view.KeyEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.media3.session.MediaButtonReceiver
import androidx.test.core.app.ApplicationProvider
import io.github.oxygengs.kimahub.AppShortcut
import io.github.oxygengs.kimahub.MainActivity
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.ShortcutInbox
import io.github.oxygengs.kimahub.player.MediaKind
import io.github.oxygengs.kimahub.player.Playing
import io.github.oxygengs.kimahub.player.QueueTrack
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.util.ReflectionHelpers

/**
 * The widget on the home screen, the tile in the quick settings and the shortcuts of the app's icon:
 * what each shows for what the player does, and where a press goes.
 */
@RunWith(RobolectricTestRunner::class)
class SurfacesTest {
    private val context: Context = ApplicationProvider.getApplicationContext()

    private val song = QueueTrack(id = "t1", title = "Harbour Lights", artistName = "The Lanterns", coverArt = "native:albums/a.png")
    private val episode = QueueTrack(id = "episode:e1", title = "Episode one", artistName = "The Show", kind = MediaKind.Episode, podcastId = "p1", episodeId = "e1")

    private fun widget(state: SurfaceState, cover: Bitmap? = null): View = PlayerWidget.views(context, state, cover).apply(context, FrameLayout(context))

    private fun View.text(id: Int) = findViewById<TextView>(id).text.toString()

    private fun View.shown(id: Int) = findViewById<View>(id).visibility == View.VISIBLE

    private fun View.says(id: Int) = findViewById<View>(id).contentDescription?.toString()

    private fun View.picture(id: Int) = shadowOf(findViewById<ImageView>(id).drawable).createdFromResId

    private fun string(id: Int) = context.getString(id)

    private val buttons = listOf(R.id.widget_previous, R.id.widget_toggle, R.id.widget_next)

    // --- The widget ---

    @Test
    fun `with nothing queued the widget says so, and has no buttons`() {
        val view = widget(SurfaceState(linked = true))
        assertEquals(string(R.string.widget_nothing_playing), view.text(R.id.widget_title))
        assertFalse(view.shown(R.id.widget_artist))
        assertEquals(R.drawable.ic_album, view.picture(R.id.widget_cover))
        buttons.forEach { assertFalse(view.shown(it)) }
    }

    @Test
    fun `on a phone that is not linked the widget shows nothing of an earlier queue`() {
        val view = widget(SurfaceState(linked = false, playing = Playing(song, isPlaying = false)), cover = Bitmap.createBitmap(4, 4, Bitmap.Config.ARGB_8888))
        assertEquals(string(R.string.widget_nothing_playing), view.text(R.id.widget_title))
        assertEquals(R.drawable.ic_album, view.picture(R.id.widget_cover))
        buttons.forEach { assertFalse(view.shown(it)) }
    }

    @Test
    fun `a paused song shows its title and artist, and a button to play`() {
        val view = widget(SurfaceState(linked = true, playing = Playing(song, isPlaying = false)))
        assertEquals("Harbour Lights", view.text(R.id.widget_title))
        assertEquals("The Lanterns", view.text(R.id.widget_artist))
        assertTrue(view.shown(R.id.widget_artist))
        buttons.forEach { assertTrue(view.shown(it)) }
        assertEquals(R.drawable.ic_play, view.picture(R.id.widget_toggle))
        assertEquals(string(R.string.action_play), view.says(R.id.widget_toggle))
        assertEquals(R.drawable.ic_previous, view.picture(R.id.widget_previous))
        assertEquals(string(R.string.action_previous), view.says(R.id.widget_previous))
        assertEquals(R.drawable.ic_next, view.picture(R.id.widget_next))
        assertEquals(string(R.string.action_next), view.says(R.id.widget_next))
    }

    @Test
    fun `a song that plays has a button to pause`() {
        val view = widget(SurfaceState(linked = true, playing = Playing(song, isPlaying = true)))
        assertEquals(R.drawable.ic_pause, view.picture(R.id.widget_toggle))
        assertEquals(string(R.string.action_pause), view.says(R.id.widget_toggle))
    }

    @Test
    fun `an episode has buttons that skip instead of next and previous`() {
        val view = widget(SurfaceState(linked = true, playing = Playing(episode, isPlaying = true)))
        assertEquals("Episode one", view.text(R.id.widget_title))
        assertEquals(R.drawable.ic_skip_back, view.picture(R.id.widget_previous))
        assertEquals(string(R.string.player_skip_back), view.says(R.id.widget_previous))
        assertEquals(R.drawable.ic_skip_forward, view.picture(R.id.widget_next))
        assertEquals(string(R.string.player_skip_forward), view.says(R.id.widget_next))
    }

    @Test
    fun `the cover is shown once it is there`() {
        val cover = Bitmap.createBitmap(8, 8, Bitmap.Config.ARGB_8888)
        val view = widget(SurfaceState(linked = true, playing = Playing(song, isPlaying = true)), cover)
        assertSame(cover, (view.findViewById<ImageView>(R.id.widget_cover).drawable as BitmapDrawable).bitmap)
    }

    @Test
    fun `a song without an artist leaves the second line away`() {
        val view = widget(SurfaceState(linked = true, playing = Playing(song.copy(artistName = ""), isPlaying = true)))
        assertFalse(view.shown(R.id.widget_artist))
    }

    // --- Where a press goes ---

    @Test
    fun `play and pause go the way of a headset's button, to this app alone`() {
        val sent = shadowOf(PlayerActions.toggle(context))
        assertTrue(sent.isBroadcastIntent)
        assertTrue(sent.isImmutable)
        val intent = sent.savedIntent
        assertEquals(Intent.ACTION_MEDIA_BUTTON, intent.action)
        assertEquals(ComponentName(context, MediaButtonReceiver::class.java), intent.component)
        @Suppress("DEPRECATION")
        val key = intent.getParcelableExtra<KeyEvent>(Intent.EXTRA_KEY_EVENT)
        assertEquals(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, key?.keyCode)
        assertEquals(KeyEvent.ACTION_DOWN, key?.action)
    }

    @Test
    fun `next and previous are two presses of their own, for this app's receiver`() {
        val next = shadowOf(PlayerActions.next(context))
        val previous = shadowOf(PlayerActions.previous(context))
        assertTrue(next.isBroadcastIntent && previous.isBroadcastIntent)
        assertTrue(next.isImmutable && previous.isImmutable)
        assertEquals(PlayerActions.NEXT, next.savedIntent.action)
        assertEquals(PlayerActions.PREVIOUS, previous.savedIntent.action)
        assertEquals(ComponentName(context, PlayerActionReceiver::class.java), next.savedIntent.component)
        assertEquals(ComponentName(context, PlayerActionReceiver::class.java), previous.savedIntent.component)
        assertFalse(PlayerActions.next(context) == PlayerActions.previous(context))
    }

    @Test
    fun `a tap on the widget opens the app`() {
        val sent = shadowOf(PlayerActions.open(context))
        assertTrue(sent.isActivityIntent)
        assertTrue(sent.isImmutable)
        assertEquals(ComponentName(context, MainActivity::class.java), sent.savedIntent.component)

        val view = widget(SurfaceState(linked = true, playing = Playing(song, isPlaying = true)))
        view.findViewById<View>(R.id.widget_root).performClick()
        assertEquals(ComponentName(context, MainActivity::class.java), shadowOf(context as Application).nextStartedActivity.component)
    }

    @Test
    fun `a press on the widget's buttons sends what the button stands for`() {
        val view = widget(SurfaceState(linked = true, playing = Playing(song, isPlaying = true)))
        val app = shadowOf(context as Application)
        view.findViewById<View>(R.id.widget_toggle).performClick()
        view.findViewById<View>(R.id.widget_next).performClick()
        view.findViewById<View>(R.id.widget_previous).performClick()
        assertEquals(listOf(Intent.ACTION_MEDIA_BUTTON, PlayerActions.NEXT, PlayerActions.PREVIOUS), app.broadcastIntents.map { it.action })
    }

    @Test
    fun `the receiver leaves alone what is not for it`() {
        // Neither an answer nor a player is asked for: an unknown press ends at once.
        PlayerActionReceiver().onReceive(context, Intent("io.github.oxygengs.kimahub.action.SOMETHING_ELSE"))
    }

    // --- The tile ---

    private fun tile(state: SurfaceState): Tile {
        val service = Robolectric.buildService(PlayTile::class.java).get()
        return ReflectionHelpers.callConstructor(Tile::class.java).also { service.describe(it, state) }
    }

    @Test
    fun `the tile carries the title of what plays, and is lit while it plays`() {
        val playing = tile(SurfaceState(linked = true, playing = Playing(song, isPlaying = true)))
        assertEquals(Tile.STATE_ACTIVE, playing.state)
        assertEquals("Harbour Lights", playing.label)
        assertEquals("The Lanterns", playing.subtitle)
        assertEquals("${string(R.string.action_pause)}: Harbour Lights", playing.contentDescription)

        val paused = tile(SurfaceState(linked = true, playing = Playing(song, isPlaying = false)))
        assertEquals(Tile.STATE_INACTIVE, paused.state)
        assertEquals("Harbour Lights", paused.label)
        assertEquals("${string(R.string.action_play)}: Harbour Lights", paused.contentDescription)
    }

    @Test
    fun `with nothing queued, or not linked, the tile carries the app's name and says that nothing plays`() {
        for (state in listOf(SurfaceState(linked = true), SurfaceState(linked = false, playing = Playing(song, isPlaying = true)))) {
            val tile = tile(state)
            assertEquals(Tile.STATE_INACTIVE, tile.state)
            assertEquals(string(R.string.app_name), tile.label)
            assertEquals(string(R.string.widget_nothing_playing), tile.subtitle)
            assertEquals(string(R.string.widget_nothing_playing), tile.contentDescription)
        }
    }

    // --- The shortcuts ---

    @Test
    fun `each shortcut is known by its action, and nothing else is`() {
        AppShortcut.entries.forEach { assertSame(it, AppShortcut.of(it.action)) }
        assertNull(AppShortcut.of(Intent.ACTION_MAIN))
        assertNull(AppShortcut.of(null))
    }

    @Test
    fun `a shortcut is handed out once`() {
        val inbox = ShortcutInbox()
        inbox.offer(AppShortcut.Search)
        inbox.offer(AppShortcut.Downloads)
        assertEquals(AppShortcut.Downloads, inbox.take())
        assertNull(inbox.take())
        assertNull(inbox.shortcut.value)
    }

    @Test
    fun `the shortcuts the system is told of are the ones the app knows`() {
        val parser = context.resources.getXml(R.xml.shortcuts)
        val actions = mutableListOf<String>()
        while (parser.next() != org.xmlpull.v1.XmlPullParser.END_DOCUMENT) {
            if (parser.eventType == org.xmlpull.v1.XmlPullParser.START_TAG && parser.name == "intent") {
                actions += parser.getAttributeValue("http://schemas.android.com/apk/res/android", "action")
                assertEquals(MainActivity::class.java.name, parser.getAttributeValue("http://schemas.android.com/apk/res/android", "targetClass"))
                assertEquals(context.packageName, parser.getAttributeValue("http://schemas.android.com/apk/res/android", "targetPackage"))
            }
        }
        assertEquals(AppShortcut.entries.map { it.action }.toSet(), actions.toSet())
        assertNotNull(actions.firstOrNull())
    }
}
