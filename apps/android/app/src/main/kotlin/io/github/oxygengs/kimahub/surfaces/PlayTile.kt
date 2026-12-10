package io.github.oxygengs.kimahub.surfaces

import android.annotation.SuppressLint
import android.graphics.drawable.Icon
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import dagger.hilt.android.AndroidEntryPoint
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import io.github.oxygengs.kimahub.player.NowPlaying
import javax.inject.Inject
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

/**
 * The tile in the quick settings: play or pause, with the title of what plays as its label. With nothing
 * queued, or on a device that is not linked, a tap opens the app.
 *
 * It follows the player only while the quick settings are open; the system asks for it then.
 */
@AndroidEntryPoint
class PlayTile : TileService() {
    @Inject lateinit var nowPlaying: NowPlaying
    @Inject lateinit var sessions: SessionRepository

    private var listening: CoroutineScope? = null

    override fun onStartListening() {
        listening?.cancel()
        listening = MainScope().also { scope ->
            scope.launch {
                combine(nowPlaying.state, sessions.state) { playing, session -> SurfaceState(session is SessionState.SignedIn, playing) }.collect(::show)
            }
        }
    }

    override fun onStopListening() {
        listening?.cancel()
        listening = null
    }

    override fun onDestroy() {
        listening?.cancel()
        super.onDestroy()
    }

    override fun onClick() {
        if (current().hasQueue) sendBroadcast(PlayerActions.toggleIntent(this)) else openApp()
    }

    private fun current() = SurfaceState(sessions.state.value is SessionState.SignedIn, nowPlaying.state.value)

    @SuppressLint("StartActivityAndCollapseDeprecated")
    private fun openApp() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startActivityAndCollapse(PlayerActions.open(this))
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(packageManager.getLaunchIntentForPackage(packageName) ?: return)
        }
    }

    private fun show(state: SurfaceState) {
        val tile = qsTile ?: return
        describe(tile, state)
        tile.updateTile()
    }

    /** What the tile says for [state]. Apart from the system's own tile, so that it can be tried without one. */
    internal fun describe(tile: Tile, state: SurfaceState) {
        val texts = inAppLanguage()
        val entry = state.playing.entry?.takeIf { state.hasQueue }
        val playing = entry != null && state.playing.isPlaying
        tile.state = if (playing) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.label = entry?.title?.takeIf { it.isNotBlank() } ?: texts.getString(R.string.app_name)
        tile.icon = Icon.createWithResource(this, if (playing) R.drawable.ic_pause else R.drawable.ic_play)
        val does = texts.getString(if (playing) R.string.action_pause else R.string.action_play)
        tile.contentDescription = if (entry == null) texts.getString(R.string.widget_nothing_playing) else "$does: ${tile.label}"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) tile.subtitle = if (entry == null) texts.getString(R.string.widget_nothing_playing) else entry.artistName.takeIf { it.isNotBlank() }
    }
}
