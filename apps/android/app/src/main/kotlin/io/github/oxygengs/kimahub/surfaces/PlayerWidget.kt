package io.github.oxygengs.kimahub.surfaces

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.graphics.Bitmap
import android.widget.RemoteViews
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.R

/**
 * The widget on the home screen: the cover, the title and the artist of what plays, and previous,
 * play or pause, and next (ten seconds back and thirty forward in an episode or a book). A tap anywhere
 * else opens the app. With nothing queued, or on a device that is not linked, it says that nothing is
 * playing and has no buttons.
 */
class PlayerWidget : AppWidgetProvider() {
    @EntryPoint
    @InstallIn(SingletonComponent::class)
    interface Surfaces {
        fun homeSurfaces(): HomeSurfaces
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val surfaces = EntryPointAccessors.fromApplication(context.applicationContext, Surfaces::class.java).homeSurfaces()
        // Drawn at once with what is known, so that a new widget is never blank; the cover follows.
        appWidgetManager.updateAppWidget(appWidgetIds, views(context, surfaces.state, cover = null))
        surfaces.redraw()
    }

    companion object {
        fun views(context: Context, state: SurfaceState, cover: Bitmap?): RemoteViews {
            val texts = context.inAppLanguage()
            val views = RemoteViews(context.packageName, R.layout.widget_player)
            val entry = state.playing.entry?.takeIf { state.hasQueue }
            views.setOnClickPendingIntent(R.id.widget_root, PlayerActions.open(context))
            views.setTextViewText(R.id.widget_title, entry?.title ?: texts.getString(R.string.widget_nothing_playing))
            views.setTextViewText(R.id.widget_artist, entry?.artistName.orEmpty())
            views.show(R.id.widget_artist, !entry?.artistName.isNullOrBlank())
            if (cover != null && entry != null) views.setImageViewBitmap(R.id.widget_cover, cover) else views.setImageViewResource(R.id.widget_cover, R.drawable.ic_album)
            listOf(R.id.widget_previous, R.id.widget_toggle, R.id.widget_next).forEach { views.show(it, entry != null) }
            if (entry == null) return views

            val playing = state.playing.isPlaying
            views.setImageViewResource(R.id.widget_toggle, if (playing) R.drawable.ic_pause else R.drawable.ic_play)
            views.setContentDescription(R.id.widget_toggle, texts.getString(if (playing) R.string.action_pause else R.string.action_play))
            views.setOnClickPendingIntent(R.id.widget_toggle, PlayerActions.toggle(context))
            // An episode or a book has no next and previous: the two buttons skip, as in the app.
            views.setImageViewResource(R.id.widget_previous, if (entry.isSpoken) R.drawable.ic_skip_back else R.drawable.ic_previous)
            views.setContentDescription(R.id.widget_previous, texts.getString(if (entry.isSpoken) R.string.player_skip_back else R.string.action_previous))
            views.setOnClickPendingIntent(R.id.widget_previous, PlayerActions.previous(context))
            views.setImageViewResource(R.id.widget_next, if (entry.isSpoken) R.drawable.ic_skip_forward else R.drawable.ic_next)
            views.setContentDescription(R.id.widget_next, texts.getString(if (entry.isSpoken) R.string.player_skip_forward else R.string.action_next))
            views.setOnClickPendingIntent(R.id.widget_next, PlayerActions.next(context))
            return views
        }
    }
}
