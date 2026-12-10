package io.github.oxygengs.kimahub.surfaces

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.view.KeyEvent
import android.view.View
import android.widget.RemoteViews
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaButtonReceiver
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import coil3.ImageLoader
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.toBitmap
import io.github.oxygengs.kimahub.AppLanguage
import io.github.oxygengs.kimahub.MainActivity
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.di.AppScope
import io.github.oxygengs.kimahub.core.offline.OfflineCovers
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import io.github.oxygengs.kimahub.player.NowPlaying
import io.github.oxygengs.kimahub.player.PlaybackService
import io.github.oxygengs.kimahub.player.Playing
import javax.inject.Inject
import javax.inject.Provider
import javax.inject.Singleton
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * The buttons of the widget and the tile. They do not hold on to the playback service: a press is sent
 * to it, and starts it when it is not running.
 *
 * Play and pause go the way a headset's button goes (the media button receiver), which the system lets
 * start playback from the background and which brings the queue back after the app was closed. Next and
 * previous are passed on by [PlayerActionReceiver].
 */
object PlayerActions {
    const val NEXT = "io.github.oxygengs.kimahub.action.NEXT"
    const val PREVIOUS = "io.github.oxygengs.kimahub.action.PREVIOUS"

    /** A press on a headset's play/pause button, addressed to this app alone. */
    @OptIn(UnstableApi::class)
    fun toggleIntent(context: Context): Intent = Intent(Intent.ACTION_MEDIA_BUTTON)
        .setComponent(ComponentName(context, MediaButtonReceiver::class.java))
        .putExtra(Intent.EXTRA_KEY_EVENT, KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE))

    fun toggle(context: Context): PendingIntent = PendingIntent.getBroadcast(context, 1, toggleIntent(context), FLAGS)

    fun next(context: Context): PendingIntent = step(context, NEXT, 2)

    fun previous(context: Context): PendingIntent = step(context, PREVIOUS, 3)

    private fun step(context: Context, action: String, code: Int) =
        PendingIntent.getBroadcast(context, code, Intent(action).setComponent(ComponentName(context, PlayerActionReceiver::class.java)), FLAGS)

    /** Opens the app; on a device that is not linked that is the page to link it. */
    fun open(context: Context): PendingIntent =
        PendingIntent.getActivity(context, 4, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS)

    private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
}

/**
 * Next and previous from the widget: reaches the playback service for the one command and lets go again.
 * In an episode or a book the service makes them thirty seconds forward and ten back, as everywhere.
 */
class PlayerActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val forward = when (intent.action) {
            PlayerActions.NEXT -> true
            PlayerActions.PREVIOUS -> false
            else -> return
        }
        val app = context.applicationContext
        val waiting = goAsync()
        val reaching = MediaController.Builder(app, SessionToken(app, ComponentName(app, PlaybackService::class.java))).buildAsync()
        reaching.addListener({
            runCatching {
                val player = reaching.get()
                if (forward) player.seekToNext() else player.seekToPrevious()
                player.release()
            }
            waiting.finish()
        }, ContextCompat.getMainExecutor(app))
    }
}

/** What the widget and the tile show. */
data class SurfaceState(val linked: Boolean = false, val playing: Playing = Playing()) {
    /** Something is queued on a linked device: there is something for the buttons to do. */
    val hasQueue: Boolean get() = linked && playing.entry != null
}

/**
 * Keeps the home-screen widget up to date with the player, for as long as the app's process lives. When
 * the process is gone the widget keeps its last picture, with a play button: a press starts the app
 * again, and the widget follows from there.
 */
@Singleton
class HomeSurfaces @Inject constructor(
    @ApplicationContext private val context: Context,
    private val nowPlaying: NowPlaying,
    private val sessions: SessionRepository,
    private val imageLoader: Provider<ImageLoader>,
    private val offlineCovers: OfflineCovers,
    @AppScope private val scope: CoroutineScope,
) {
    private var started = false

    /** The cover drawn last, so that play and pause do not fetch it again. */
    private var drawn: Pair<String, Bitmap>? = null

    @Volatile
    private var current = SurfaceState()

    val state: SurfaceState get() = current

    /** Call once, when the app starts. */
    @Synchronized
    fun start() {
        if (started) return
        started = true
        scope.launch(Dispatchers.IO) { nowPlaying.recall() }
        scope.launch {
            combine(nowPlaying.state, sessions.state) { playing, session -> session to playing }
                .distinctUntilChanged()
                .collectLatest { (session, playing) ->
                    // Until the stored link is read nobody knows what to show: the widget keeps what it has.
                    if (session == SessionState.Starting) return@collectLatest
                    current = SurfaceState(linked = session is SessionState.SignedIn, playing = playing)
                    draw(current)
                }
        }
    }

    /** The system asks for the widget anew: one was added, or the device restarted. */
    fun redraw() {
        scope.launch { draw(current) }
    }

    private suspend fun draw(state: SurfaceState) {
        val manager = AppWidgetManager.getInstance(context) ?: return
        val widgets = ComponentName(context, PlayerWidget::class.java)
        val ids = manager.getAppWidgetIds(widgets)
        if (ids.isEmpty()) return
        val reference = state.playing.entry?.coverArt?.takeIf { state.hasQueue && it.isNotBlank() }
        val known = drawn?.takeIf { it.first == reference }?.second
        manager.updateAppWidget(ids, PlayerWidget.views(context, state, known))
        if (reference == null || known != null) return
        val cover = cover(reference) ?: return
        drawn = reference to cover
        manager.updateAppWidget(ids, PlayerWidget.views(context, state, cover))
    }

    /** The cover as a small picture: from the device when it is saved there, otherwise from the server. */
    private suspend fun cover(reference: String): Bitmap? = withTimeoutOrNull(COVER_PATIENCE_MILLIS) {
        val from = offlineCovers.file(reference)?.let { Uri.fromFile(it).toString() }
            ?: sessions.current?.connection?.coverUrl(reference, COVER_PIXELS)?.toString()
            ?: return@withTimeoutOrNull null
        withContext(Dispatchers.IO) {
            val request = ImageRequest.Builder(context).data(from).size(COVER_PIXELS).allowHardware(false).build()
            runCatching { (imageLoader.get().execute(request) as? SuccessResult)?.image?.toBitmap(COVER_PIXELS, COVER_PIXELS) }.getOrNull()
        }
    }

    private companion object {
        const val COVER_PIXELS = 160
        const val COVER_PATIENCE_MILLIS = 8_000L
    }
}

/** The widget's texts follow the language chosen in the app. */
internal fun Context.inAppLanguage(): Context = AppLanguage.wrap(this)

internal fun RemoteViews.show(id: Int, visible: Boolean) = setViewVisibility(id, if (visible) View.VISIBLE else View.GONE)
