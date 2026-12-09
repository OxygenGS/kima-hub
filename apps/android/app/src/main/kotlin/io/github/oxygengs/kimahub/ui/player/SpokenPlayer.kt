package io.github.oxygengs.kimahub.ui.player

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.player.MediaKind
import io.github.oxygengs.kimahub.player.PlaybackSpeed
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.ErrorText
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import java.text.NumberFormat
import java.util.Locale

/** A speed as it is written: "1×", "1.25×", with the comma of the app's language where it has one. */
fun speedLabel(speed: Float, locale: Locale = Locale.getDefault()): String =
    NumberFormat.getNumberInstance(locale).apply { maximumFractionDigits = 2 }.format(speed.toDouble()) + "×"

/**
 * Ten seconds back or thirty forward: a turning arrow with the number of seconds inside it. The number is
 * drawn, not read out; the button says in words what it does.
 */
@Composable
internal fun SkipButton(forward: Boolean, onClick: () -> Unit, large: Boolean) {
    val label = stringResource(if (forward) R.string.player_skip_forward else R.string.player_skip_back)
    IconButton(onClick = onClick, modifier = Modifier.size(if (large) 56.dp else 48.dp)) {
        Box(contentAlignment = Alignment.Center) {
            Icon(if (forward) KimaIcons.TurnForward else KimaIcons.TurnBack, contentDescription = label, modifier = Modifier.size(if (large) 40.dp else 30.dp))
            Text(
                if (forward) "30" else "10",
                fontSize = if (large) 11.sp else 8.sp,
                lineHeight = if (large) 11.sp else 8.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(top = if (large) 4.dp else 3.dp).clearAndSetSemantics {},
            )
        }
    }
}

/**
 * An episode or a book in the player: the picture, what it is, the chapter that sounds, the bar over the
 * whole of it, and the buttons that fit listening to speech. [onChapters] opens the list of chapters where
 * it is not already next to this; null where it is.
 */
@Composable
internal fun SpokenNowPlaying(
    state: PlayerState,
    player: PlayerViewModel,
    onOpen: (QueueTrack) -> Unit,
    onSleep: () -> Unit,
    onChapters: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val track = state.current ?: return
    val sleep by player.sleep.collectAsStateWithLifecycle()
    val speed by player.speed.collectAsStateWithLifecycle()
    var speedOpen by rememberSaveable { mutableStateOf(false) }
    Column(modifier.padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            val coverSize = minOf(maxWidth, maxHeight - 16.dp, 420.dp)
            if (coverSize >= 64.dp) {
                Cover(
                    track.coverArt,
                    size = 640.dp,
                    modifier = Modifier.size(coverSize).aspectRatio(1f),
                    shape = MaterialTheme.shapes.large,
                    fallback = if (track.kind == MediaKind.Episode) KimaIcons.Podcast else KimaIcons.Book,
                )
            }
        }
        Column(Modifier.widthIn(max = 520.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(Modifier.height(12.dp))
            Text(track.title, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
            Spacer(Modifier.height(4.dp))
            // The show of an episode; the author and the series of a book.
            val line = if (track.kind == MediaKind.Episode) track.artistName else joined(track.artistName, track.albumTitle)
            if (line.isNotBlank()) {
                TextButton(onClick = { onOpen(track) }, contentPadding = PaddingValues(horizontal = 12.dp)) {
                    Text(line, maxLines = 1, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (state.chapters.isNotEmpty()) ChapterBar(state, player, onChapters)
            if (state.failed) ErrorText(stringResource(R.string.player_failed))
            Spacer(Modifier.height(4.dp))
            SeekBar(state, player)
            Spacer(Modifier.height(4.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                val speedLabel = stringResource(R.string.player_speed)
                TextButton(
                    onClick = { speedOpen = true },
                    contentPadding = PaddingValues(horizontal = 4.dp),
                    modifier = Modifier.widthIn(min = 56.dp).heightIn(min = 48.dp).semantics { contentDescription(speedLabel) },
                ) {
                    Text(
                        speedLabel(speed),
                        style = MaterialTheme.typography.labelLarge,
                        color = if (speed != 1f) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                SkipButton(forward = false, onClick = player::skipBack, large = true)
                PlayPauseButton(state, player::togglePlay, large = true)
                SkipButton(forward = true, onClick = player::skipForward, large = true)
                Box(Modifier.widthIn(min = 56.dp), contentAlignment = Alignment.Center) {
                    ModeButton(KimaIcons.Sleep, stringResource(R.string.sleep_title), active = sleep != null, onClick = onSleep)
                }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
    if (speedOpen) SpeedDialog(speed, onChoose = player::setSpeed, onDismiss = { speedOpen = false })
}

/** Says what a button is for, in front of what it shows (the speed button shows "1.5×"). */
private fun androidx.compose.ui.semantics.SemanticsPropertyReceiver.contentDescription(label: String) {
    this[androidx.compose.ui.semantics.SemanticsProperties.ContentDescription] = listOf(label)
}

/** The chapter that sounds, between the buttons to the one before and the one after. */
@Composable
private fun ChapterBar(state: PlayerState, player: PlayerViewModel, onChapters: (() -> Unit)?) {
    val position = rememberPosition(state, player)
    val chapter = state.chapterAt(position)
    val openLabel = stringResource(R.string.spoken_chapters)
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = player::previousChapter, modifier = Modifier.size(48.dp)) {
            Icon(KimaIcons.Previous, contentDescription = stringResource(R.string.player_previous_chapter), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        val name = Modifier.weight(1f).clip(MaterialTheme.shapes.small)
        Text(
            chapter?.title.orEmpty(),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = (if (onChapters != null) name.clickable(role = Role.Button, onClickLabel = openLabel, onClick = onChapters) else name).padding(horizontal = 8.dp, vertical = 12.dp),
        )
        IconButton(onClick = player::nextChapter, modifier = Modifier.size(48.dp)) {
            Icon(KimaIcons.Next, contentDescription = stringResource(R.string.player_next_chapter), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** The chapters of the book that plays, with the one that sounds lit. A tap goes to the start of a chapter. */
@Composable
internal fun ChapterList(state: PlayerState, player: PlayerViewModel, titled: Boolean, modifier: Modifier = Modifier) {
    val position = rememberPosition(state, player)
    val current = state.chapterAt(position)?.index
    val list = rememberLazyListState()
    // Opens at the chapter that sounds, not at the first of a long book.
    LaunchedEffect(Unit) {
        val at = state.chapters.indexOfFirst { it.index == current }
        if (at > 2) list.scrollToItem(at - 2)
    }
    Column(modifier) {
        if (titled) {
            Text(
                stringResource(R.string.spoken_chapters),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp).semantics { heading() },
            )
        }
        LazyColumn(state = list, contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            itemsIndexed(state.chapters, key = { _, chapter -> chapter.index }) { _, chapter ->
                ChapterRow(chapter.title, chapter.startSeconds, current = chapter.index == current, onClick = { player.toChapter(chapter) })
            }
        }
    }
}

/** One chapter: its name and where it starts in the book. */
@Composable
fun ChapterRow(title: String, startSeconds: Double, current: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { selected = current }
            .heightIn(min = 52.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            title,
            style = MaterialTheme.typography.bodyLarge,
            color = if (current) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(12.dp))
        Text(duration(startSeconds.toInt()), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** How fast to listen. The choice is kept, for podcasts and for books apart. */
@Composable
private fun SpeedDialog(speed: Float, onChoose: (Float) -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.player_speed)) },
        text = {
            Column(Modifier.selectableGroup().verticalScroll(rememberScrollState())) {
                PlaybackSpeed.steps.forEach { step ->
                    val chosen = kotlin.math.abs(step - speed) < 0.01f
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .selectable(selected = chosen, role = Role.RadioButton, onClick = {
                                onChoose(step)
                                onDismiss()
                            })
                            .heightIn(min = 48.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(selected = chosen, onClick = null, modifier = Modifier.padding(end = 12.dp))
                        Text(speedLabel(step), style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_close)) } },
    )
}
