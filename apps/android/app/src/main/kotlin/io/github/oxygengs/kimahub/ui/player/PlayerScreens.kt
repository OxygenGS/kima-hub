package io.github.oxygengs.kimahub.ui.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderState
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.player.Repeat
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.ErrorText
import io.github.oxygengs.kimahub.ui.common.Leading
import io.github.oxygengs.kimahub.ui.common.LocalWideLayout
import io.github.oxygengs.kimahub.ui.common.TrackRow
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

/** Where the track is, read from the player a few times a second while this is on screen and music plays. */
@Composable
private fun rememberPosition(state: PlayerState, player: PlayerViewModel, moved: Int = 0): Long {
    var position by remember { mutableLongStateOf(player.positionMillis()) }
    LaunchedEffect(state.isPlaying, state.index, state.current?.id, state.connected, moved) {
        position = player.positionMillis()
        while (isActive && state.isPlaying) {
            delay(500)
            position = player.positionMillis()
        }
    }
    return position
}

private fun QueueTrack.artistLine(unknown: String) = artistName.ifBlank { unknown }

/** The bar above the bottom of every page: what is playing, and the two buttons used most. */
@Composable
fun MiniPlayer(state: PlayerState, player: PlayerViewModel, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val track = state.current ?: return
    val position = rememberPosition(state, player)
    val openLabel = stringResource(R.string.player_open)
    Column(modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceContainer).windowInsetsPadding(WindowInsets.navigationBars)) {
        LinearProgressIndicator(
            progress = { if (state.durationMillis > 0) (position.toFloat() / state.durationMillis).coerceIn(0f, 1f) else 0f },
            modifier = Modifier.fillMaxWidth().height(2.dp),
            trackColor = MaterialTheme.colorScheme.surfaceContainerHighest,
            drawStopIndicator = {},
            gapSize = 0.dp,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(role = Role.Button, onClickLabel = openLabel, onClick = onOpen)
                .padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Cover(track.coverArt, size = 44.dp, modifier = Modifier.size(44.dp), fallback = KimaIcons.Note)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(track.title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    if (state.failed) stringResource(R.string.player_failed) else track.artistLine(stringResource(R.string.unknown_artist)),
                    style = MaterialTheme.typography.bodySmall,
                    color = if (state.failed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            PlayPauseButton(state, player::togglePlay, large = false)
            IconButton(onClick = player::next, enabled = state.hasNext) { Icon(KimaIcons.Next, contentDescription = stringResource(R.string.action_next)) }
        }
    }
}

@Composable
private fun PlayPauseButton(state: PlayerState, onClick: () -> Unit, large: Boolean) {
    val showPause = state.isPlaying || state.isLoading
    val label = stringResource(if (showPause) R.string.action_pause else R.string.action_play)
    val size = if (large) 72.dp else 48.dp
    Box(
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(if (large) MaterialTheme.colorScheme.primary else Color.Transparent)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        val tint = if (large) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
        if (state.isLoading) {
            CircularProgressIndicator(modifier = Modifier.size(if (large) 30.dp else 22.dp), strokeWidth = 2.5.dp, color = tint)
        } else {
            Icon(if (showPause) KimaIcons.Pause else KimaIcons.Play, contentDescription = null, tint = tint, modifier = Modifier.size(if (large) 36.dp else 28.dp))
        }
    }
}

/** The player over everything else. Next to the queue where there is room, with the queue behind a button where not. */
@Composable
fun PlayerScreen(state: PlayerState, player: PlayerViewModel, onClose: () -> Unit, onAlbum: (String) -> Unit) {
    val wide = LocalWideLayout.current
    var queueOpen by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).windowInsetsPadding(WindowInsets.safeDrawing)) {
        Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onClose) { Icon(KimaIcons.Down, contentDescription = stringResource(R.string.action_close)) }
            Text(
                stringResource(if (queueOpen && !wide) R.string.player_queue else R.string.player_now_playing),
                style = MaterialTheme.typography.titleMedium,
                textAlign = TextAlign.Center,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            if (wide) {
                Spacer(Modifier.width(48.dp))
            } else {
                IconButton(onClick = { queueOpen = !queueOpen }) {
                    Icon(
                        KimaIcons.Queue,
                        contentDescription = stringResource(R.string.player_queue),
                        tint = if (queueOpen) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
        if (wide) {
            Row(Modifier.fillMaxSize()) {
                NowPlaying(state, player, onAlbum, Modifier.weight(1f).fillMaxHeight())
                Column(Modifier.weight(1f).fillMaxHeight().background(MaterialTheme.colorScheme.surfaceContainerLow)) {
                    Text(
                        stringResource(R.string.player_queue),
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp).semantics { heading() },
                    )
                    QueueList(state, player, Modifier.fillMaxSize())
                }
            }
        } else if (queueOpen) {
            QueueList(state, player, Modifier.fillMaxSize())
        } else {
            NowPlaying(state, player, onAlbum, Modifier.fillMaxSize())
        }
    }
}

@Composable
private fun NowPlaying(state: PlayerState, player: PlayerViewModel, onAlbum: (String) -> Unit, modifier: Modifier = Modifier) {
    val track = state.current ?: return
    BoxWithConstraints(modifier.padding(horizontal = 24.dp), contentAlignment = Alignment.Center) {
        // The cover takes what the controls leave over, and never more than is pleasant to look at.
        val coverSize = minOf(maxWidth, maxHeight - 300.dp, 420.dp).coerceAtLeast(120.dp)
        Column(Modifier.widthIn(max = 520.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Cover(track.coverArt, size = 640.dp, modifier = Modifier.size(coverSize).aspectRatio(1f), shape = MaterialTheme.shapes.large, fallback = KimaIcons.Note)
            Spacer(Modifier.height(24.dp))
            Text(track.title, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
            Spacer(Modifier.height(4.dp))
            val albumId = track.albumId
            val line = joined(track.artistLine(stringResource(R.string.unknown_artist)), track.albumTitle)
            if (albumId != null) {
                TextButton(onClick = { onAlbum(albumId) }, contentPadding = PaddingValues(horizontal = 12.dp)) {
                    Text(line, maxLines = 1, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else {
                Text(line, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (state.failed) ErrorText(stringResource(R.string.player_failed))
            Spacer(Modifier.height(8.dp))
            SeekBar(state, player)
            Spacer(Modifier.height(8.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                ModeButton(KimaIcons.Shuffle, stringResource(R.string.action_shuffle), active = state.shuffle, onClick = player::toggleShuffle)
                IconButton(onClick = player::previous, enabled = state.hasPrevious, modifier = Modifier.size(56.dp)) {
                    Icon(KimaIcons.Previous, contentDescription = stringResource(R.string.action_previous), modifier = Modifier.size(36.dp))
                }
                PlayPauseButton(state, player::togglePlay, large = true)
                IconButton(onClick = player::next, enabled = state.hasNext, modifier = Modifier.size(56.dp)) {
                    Icon(KimaIcons.Next, contentDescription = stringResource(R.string.action_next), modifier = Modifier.size(36.dp))
                }
                ModeButton(
                    icon = if (state.repeat == Repeat.One) KimaIcons.RepeatOne else KimaIcons.Repeat,
                    label = stringResource(
                        when (state.repeat) {
                            Repeat.Off -> R.string.player_repeat_off
                            Repeat.All -> R.string.player_repeat_all
                            Repeat.One -> R.string.player_repeat_one
                        },
                    ),
                    active = state.repeat != Repeat.Off,
                    onClick = player::cycleRepeat,
                )
            }
        }
    }
}

/** Shuffle and repeat: lit in the brand colour when on, with a dot under it for those who do not see colour. */
@Composable
private fun ModeButton(icon: ImageVector, label: String, active: Boolean, onClick: () -> Unit) {
    val onText = stringResource(R.string.toggle_on)
    val offText = stringResource(R.string.toggle_off)
    IconButton(onClick = onClick, modifier = Modifier.size(48.dp).semantics { stateDescription = if (active) onText else offText }) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(icon, contentDescription = label, tint = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            Box(Modifier.padding(top = 2.dp).size(4.dp).clip(CircleShape).background(if (active) MaterialTheme.colorScheme.primary else Color.Transparent))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SeekBar(state: PlayerState, player: PlayerViewModel) {
    var moved by remember { mutableIntStateOf(0) }
    val position = rememberPosition(state, player, moved)
    val length = state.durationMillis.coerceAtLeast(0)
    val slider = remember { SliderState(value = 0f) }
    var dragging by remember { mutableStateOf(false) }
    // The bar follows the music, except while a finger is on it.
    if (!dragging) slider.value = if (length > 0) (position.toFloat() / length).coerceIn(0f, 1f) else 0f
    val shown = if (dragging) (slider.value * length).toLong() else position.coerceAtMost(if (length > 0) length else Long.MAX_VALUE)
    val label = stringResource(R.string.player_position)
    val colors = SliderDefaults.colors(inactiveTrackColor = MaterialTheme.colorScheme.surfaceContainerHighest)
    Column(Modifier.fillMaxWidth()) {
        Slider(
            state = slider,
            onValueChange = {
                dragging = true
                slider.value = it
            },
            onValueChangeFinished = {
                if (dragging) player.seekTo((slider.value * length).toLong())
                dragging = false
                moved++
            },
            enabled = length > 0,
            colors = colors,
            // A thin line with a round handle, as in the web app.
            thumb = { Box(Modifier.size(16.dp).background(MaterialTheme.colorScheme.primary, CircleShape)) },
            track = { SliderDefaults.Track(sliderState = it, colors = colors, enabled = length > 0, drawStopIndicator = null, thumbTrackGapSize = 0.dp, modifier = Modifier.height(4.dp)) },
            modifier = Modifier.fillMaxWidth().semantics { contentDescription = label },
        )
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(duration((shown / 1000).toInt()), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(duration((length / 1000).toInt()), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** The queue, in the order it was made. Tapping a track jumps to it. */
@Composable
private fun QueueList(state: PlayerState, player: PlayerViewModel, modifier: Modifier = Modifier) {
    val list = rememberLazyListState()
    // Opens at the track that is playing, not at the top of a long queue.
    LaunchedEffect(Unit) { if (state.index > 2) list.scrollToItem(state.index - 2) }
    val unknown = stringResource(R.string.unknown_artist)
    LazyColumn(state = list, contentPadding = PaddingValues(bottom = 24.dp), modifier = modifier) {
        itemsIndexed(state.queue) { index, track ->
            TrackRow(
                title = track.title,
                subtitle = joined(track.artistLine(unknown), track.albumTitle),
                durationSeconds = track.durationSeconds,
                onClick = { player.jumpTo(index) },
                leading = Leading.Picture(track.coverArt),
                current = index == state.index,
            )
        }
    }
}
