package io.github.oxygengs.kimahub.ui.detail

import androidx.compose.runtime.ReadOnlyComposable
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.LocalSavedTracks
import io.github.oxygengs.kimahub.ui.common.playsNow
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.LocalWideLayout
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.NoticeBar
import io.github.oxygengs.kimahub.ui.common.PrimaryButton
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.library.failureText
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/**
 * The frame of an album, artist or playlist page: the saved copy at once, a line when it could not be
 * renewed, a spinner or a message only when there is nothing to show.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun <T> DetailPage(
    title: String,
    loaded: Loaded<T>,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    actions: @Composable RowScope.() -> Unit = {},
    content: @Composable (T) -> Unit,
) {
    var pulled by remember { mutableStateOf(false) }
    LaunchedEffect(loaded.refreshing) { if (!loaded.refreshing) pulled = false }
    Column(Modifier.fillMaxSize()) {
        TopBar(title, onBack = onBack, actions = actions)
        PullToRefreshBox(
            isRefreshing = pulled && loaded.refreshing,
            onRefresh = {
                pulled = true
                onRefresh()
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            val value = loaded.value
            when {
                value != null -> Column(Modifier.fillMaxSize()) {
                    // Without a connection the bar at the top of the app already says so, for every page.
                    if (loaded.failure != null && !LocalOffline.current) NoticeBar(stringResource(R.string.library_offline))
                    content(value)
                }
                loaded.failure != null -> MessageBox(failureText(loaded.failure), onRetry = onRefresh)
                else -> LoadingBox()
            }
        }
    }
}

/**
 * The top of a page: a picture, a name and a few lines about it. Side by side where there is room (a
 * tablet, an unfolded phone), stacked on a narrow screen.
 */
@Composable
fun PageHeader(
    picture: @Composable () -> Unit,
    title: String,
    lines: List<String>,
    modifier: Modifier = Modifier,
    extra: @Composable () -> Unit = {},
) {
    val wide = LocalWideLayout.current
    val text = @Composable { centered: Boolean ->
        Column(horizontalAlignment = if (centered) Alignment.CenterHorizontally else Alignment.Start, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                title,
                style = MaterialTheme.typography.headlineSmall,
                textAlign = if (centered) TextAlign.Center else TextAlign.Start,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() },
            )
            lines.filter { it.isNotBlank() }.forEach { line ->
                Text(line, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = if (centered) TextAlign.Center else TextAlign.Start)
            }
            extra()
        }
    }
    if (wide) {
        Row(modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            picture()
            Spacer(Modifier.width(24.dp))
            text(false)
        }
    } else {
        Column(modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            picture()
            Spacer(Modifier.height(16.dp))
            text(true)
        }
    }
}

/** Whether anything of [tracks] can be played right now; without a connection, only what is downloaded can. */
@Composable
@ReadOnlyComposable
fun anyPlaysNow(tracks: List<Track>): Boolean {
    val offline = LocalOffline.current
    val saved = LocalSavedTracks.current
    return tracks.any { it.playsNow(offline, saved) }
}

/** "Play all" and "Shuffle play", next to each other. */
@Composable
fun PlayButtons(onPlay: () -> Unit, onShuffle: () -> Unit, enabled: Boolean, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        PrimaryButton(stringResource(R.string.action_play_all), onPlay, enabled = enabled, icon = KimaIcons.Play, modifier = Modifier.weight(1f))
        SecondaryButton(stringResource(R.string.action_shuffle_play), onShuffle, enabled = enabled, icon = KimaIcons.Shuffle, modifier = Modifier.weight(1f))
    }
}
