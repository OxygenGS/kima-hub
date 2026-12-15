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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.SliderState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.contract.Lrc
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.model.FlowChoice
import io.github.oxygengs.kimahub.core.model.LyricLine
import io.github.oxygengs.kimahub.core.model.Lyrics
import io.github.oxygengs.kimahub.player.MediaKind
import io.github.oxygengs.kimahub.player.PlayerState
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.player.Repeat
import io.github.oxygengs.kimahub.player.Sleep
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.EditButtons
import io.github.oxygengs.kimahub.ui.common.ErrorText
import io.github.oxygengs.kimahub.ui.common.Leading
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.LocalLikedIds
import io.github.oxygengs.kimahub.ui.common.LocalTrackMenu
import io.github.oxygengs.kimahub.ui.common.LocalWideLayout
import io.github.oxygengs.kimahub.ui.common.MenuExtra
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.TrackRow
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.library.failureText
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

/**
 * Where the track is, read from the player a few times a second while this is on screen and music plays.
 * For an episode or a book it is the place in the whole of it, whichever of a book's files is playing.
 */
@Composable
internal fun rememberPosition(state: PlayerState, player: PlayerViewModel, moved: Int = 0): Long {
    val whole = state.isSpoken
    fun read() = if (whole) player.wholePositionMillis() else player.positionMillis()
    var position by remember { mutableLongStateOf(read()) }
    // A speaker says where it is each time the server is asked: the bar follows that too.
    val heard = player.casting.collectAsStateWithLifecycle().value?.heardAtMillis
    LaunchedEffect(state.isPlaying, state.index, state.current?.id, state.connected, moved, whole, heard) {
        position = read()
        while (isActive && state.isPlaying) {
            delay(500)
            position = read()
        }
    }
    return position
}

/** The length the position is counted against: the whole book or episode, or the track. */
internal fun PlayerState.shownDurationMillis(): Long = (if (isSpoken) wholeDurationMillis else durationMillis).coerceAtLeast(0)

private fun QueueTrack.artistLine(unknown: String) = artistName.ifBlank { unknown }

/** The bar at the bottom of every page: what is playing, and the two buttons used most. */
@Composable
fun MiniPlayer(state: PlayerState, player: PlayerViewModel, onOpen: () -> Unit, modifier: Modifier = Modifier, lowest: Boolean = true) {
    val track = state.current ?: return
    val position = rememberPosition(state, player)
    val openLabel = stringResource(R.string.player_open)
    // [lowest]: nothing is under this bar, so it keeps clear of the system's own bar at the bottom of the screen.
    val insets = if (lowest) Modifier.windowInsetsPadding(WindowInsets.navigationBars) else Modifier
    Column(modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceContainer).then(insets)) {
        LinearProgressIndicator(
            progress = { state.shownDurationMillis().let { length -> if (length > 0) (position.toFloat() / length).coerceIn(0f, 1f) else 0f } },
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
            Cover(
                track.coverArt,
                size = 44.dp,
                modifier = Modifier.size(44.dp),
                fallback = when (track.kind) {
                    MediaKind.Music -> KimaIcons.Note
                    MediaKind.Episode -> KimaIcons.Podcast
                    MediaKind.BookFile -> KimaIcons.Book
                },
            )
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
            if (state.isSpoken) {
                // An episode or a book has no next track: the buttons go a little back and a little forward.
                SkipButton(forward = false, onClick = player::skipBack, large = false)
                PlayPauseButton(state, player::togglePlay, large = false)
                SkipButton(forward = true, onClick = player::skipForward, large = false)
            } else {
                PlayPauseButton(state, player::togglePlay, large = false)
                IconButton(onClick = player::next, enabled = state.hasNext) { Icon(KimaIcons.Next, contentDescription = stringResource(R.string.action_next)) }
            }
        }
    }
}

@Composable
internal fun PlayPauseButton(state: PlayerState, onClick: () -> Unit, large: Boolean) {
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

private enum class Panel { Playing, Queue, Lyrics, Chapters }

/**
 * The player over everything else. Next to the queue where there is room, with the queue behind a button
 * where not. For an episode or a book there is no queue, no shuffle and no heart: the buttons skip a
 * little back and forward, the speed can be chosen, and a book shows its chapters where music shows the
 * queue. [onSpoken] opens the page of the show or the book that is playing.
 */
@Composable
fun PlayerScreen(state: PlayerState, player: PlayerViewModel, onClose: () -> Unit, onAlbum: (String) -> Unit, onSpoken: (QueueTrack) -> Unit = {}) {
    val wide = LocalWideLayout.current
    var panel by rememberSaveable { mutableStateOf(Panel.Playing) }
    var sleepOpen by rememberSaveable { mutableStateOf(false) }
    var speakersOpen by rememberSaveable { mutableStateOf(false) }
    val openSpeakers = {
        player.openSpeakers()
        speakersOpen = true
    }
    val spoken = state.isSpoken
    val hasChapters = spoken && state.chapters.isNotEmpty()
    // A panel that belongs to the other kind of listening (the queue while a book plays) is simply not there.
    val queueOn = panel == Panel.Queue && !spoken
    val chaptersOn = panel == Panel.Chapters && hasChapters
    val lyricsOn = panel == Panel.Lyrics && LocalCapabilities.current.lyrics && !spoken
    val toggleLyrics = { panel = if (panel == Panel.Lyrics) Panel.Playing else Panel.Lyrics }
    val toggleChapters = { panel = if (panel == Panel.Chapters) Panel.Playing else Panel.Chapters }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).windowInsetsPadding(WindowInsets.safeDrawing)) {
        Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onClose) { Icon(KimaIcons.Down, contentDescription = stringResource(R.string.action_close)) }
            Text(
                stringResource(
                    when {
                        wide -> R.string.player_now_playing
                        queueOn -> R.string.player_queue
                        chaptersOn -> R.string.spoken_chapters
                        lyricsOn -> R.string.player_lyrics
                        else -> R.string.player_now_playing
                    },
                ),
                style = MaterialTheme.typography.titleMedium,
                textAlign = TextAlign.Center,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            if (wide || (spoken && !hasChapters)) {
                Spacer(Modifier.width(48.dp))
            } else if (spoken) {
                IconButton(onClick = toggleChapters) {
                    Icon(
                        KimaIcons.Queue,
                        contentDescription = stringResource(R.string.spoken_chapters),
                        tint = if (chaptersOn) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    )
                }
            } else {
                IconButton(onClick = { panel = if (panel == Panel.Queue) Panel.Playing else Panel.Queue }) {
                    Icon(
                        KimaIcons.Queue,
                        contentDescription = stringResource(R.string.player_queue),
                        tint = if (panel == Panel.Queue) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
        if (spoken) {
            val playing = @Composable { modifier: Modifier ->
                SpokenNowPlaying(state, player, onOpen = onSpoken, onSleep = { sleepOpen = true }, onChapters = toggleChapters.takeIf { !wide }, modifier = modifier)
            }
            when {
                wide && hasChapters -> Row(Modifier.fillMaxSize()) {
                    playing(Modifier.weight(1f).fillMaxHeight())
                    ChapterList(state, player, titled = true, modifier = Modifier.weight(1f).fillMaxHeight().background(MaterialTheme.colorScheme.surfaceContainerLow))
                }
                chaptersOn -> ChapterList(state, player, titled = false, modifier = Modifier.fillMaxSize())
                else -> playing(Modifier.fillMaxSize())
            }
        } else if (wide) {
            Row(Modifier.fillMaxSize()) {
                NowPlaying(state, player, onAlbum, lyrics = false, lyricsOn = lyricsOn, onLyrics = toggleLyrics, onSleep = { sleepOpen = true }, onSpeakers = openSpeakers, modifier = Modifier.weight(1f).fillMaxHeight())
                Column(Modifier.weight(1f).fillMaxHeight().background(MaterialTheme.colorScheme.surfaceContainerLow)) {
                    if (lyricsOn) {
                        Text(
                            stringResource(R.string.player_lyrics),
                            style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp).semantics { heading() },
                        )
                        LyricsPane(state, player, Modifier.fillMaxSize().padding(horizontal = 16.dp))
                    } else {
                        QueueList(state, player, titled = true, modifier = Modifier.fillMaxSize())
                    }
                }
            }
        } else if (panel == Panel.Queue) {
            QueueList(state, player, titled = false, modifier = Modifier.fillMaxSize())
        } else {
            NowPlaying(state, player, onAlbum, lyrics = lyricsOn, lyricsOn = lyricsOn, onLyrics = toggleLyrics, onSleep = { sleepOpen = true }, onSpeakers = openSpeakers, modifier = Modifier.fillMaxSize())
        }
    }
    if (sleepOpen) SleepDialog(state, player, onDismiss = { sleepOpen = false })
    // Only music is cast: the sheet goes when an episode or a book takes over.
    if (speakersOpen && !spoken) SpeakerSheet(player, onDismiss = { speakersOpen = false })
}

/**
 * What plays, with everything to steer it. The picture takes the room the controls leave; with [lyrics]
 * the words of the song take the picture's place.
 */
@Composable
private fun NowPlaying(
    state: PlayerState,
    player: PlayerViewModel,
    onAlbum: (String) -> Unit,
    lyrics: Boolean,
    lyricsOn: Boolean,
    onLyrics: () -> Unit,
    onSleep: () -> Unit,
    onSpeakers: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val track = state.current ?: return
    val casting by player.casting.collectAsStateWithLifecycle()
    Column(modifier.padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            if (lyrics) {
                LyricsPane(state, player, Modifier.fillMaxSize())
            } else {
                // The cover takes what the controls leave over, and never more than is pleasant to look at.
                val coverSize = minOf(maxWidth, maxHeight - 16.dp, 420.dp)
                if (coverSize >= 64.dp) {
                    Cover(track.coverArt, size = 640.dp, modifier = Modifier.size(coverSize).aspectRatio(1f), shape = MaterialTheme.shapes.large, fallback = KimaIcons.Note)
                }
            }
        }
        Column(Modifier.widthIn(max = 520.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(Modifier.height(12.dp))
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
            casting?.let { PlayingOnSpeaker(it, track, player, onSpeakers) }
            Spacer(Modifier.height(4.dp))
            SeekBar(state, player)
            Spacer(Modifier.height(4.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                // An older server's speaker plays the queue in the order it was given: no shuffle and no repeat to set there.
                val modes = casting == null || LocalCapabilities.current.castQueue
                if (modes) {
                    ModeButton(KimaIcons.Shuffle, stringResource(R.string.action_shuffle), active = state.shuffle, onClick = player::toggleShuffle)
                } else {
                    Spacer(Modifier.size(48.dp))
                }
                IconButton(onClick = player::previous, enabled = state.hasPrevious, modifier = Modifier.size(56.dp)) {
                    Icon(KimaIcons.Previous, contentDescription = stringResource(R.string.action_previous), modifier = Modifier.size(36.dp))
                }
                PlayPauseButton(state, player::togglePlay, large = true)
                IconButton(onClick = player::next, enabled = state.hasNext, modifier = Modifier.size(56.dp)) {
                    Icon(KimaIcons.Next, contentDescription = stringResource(R.string.action_next), modifier = Modifier.size(36.dp))
                }
                if (modes) {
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
                } else {
                    Spacer(Modifier.size(48.dp))
                }
            }
            FlowBar(track, player)
            TrackActions(track, player, lyricsOn, onLyrics, onSleep, onSpeakers, casting != null)
            Spacer(Modifier.height(8.dp))
        }
    }
}

/** While the queue is Flow's: say so, and let the listener steer it with "more like this" and "less like this". */
@Composable
private fun FlowBar(track: QueueTrack, player: PlayerViewModel) {
    val on by player.flowOn.collectAsStateWithLifecycle()
    if (!on) return
    val choices by player.flowChoices.collectAsStateWithLifecycle()
    val choice = choices[track.id]
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp).background(MaterialTheme.colorScheme.surfaceContainer, MaterialTheme.shapes.medium).padding(start = 14.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(KimaIcons.Flow, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(10.dp))
        Text(stringResource(R.string.flow_on), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
        ModeButton(KimaIcons.ThumbUp, stringResource(R.string.flow_more), active = choice == FlowChoice.More, onClick = { player.flowFeedback(track.id, FlowChoice.More) })
        ModeButton(KimaIcons.ThumbDown, stringResource(R.string.flow_less), active = choice == FlowChoice.Less, onClick = { player.flowFeedback(track.id, FlowChoice.Less) })
    }
}

/** Under the play buttons: the heart, the words of the song, the sleep timer, and the menu of this track. */
@Composable
private fun TrackActions(
    track: QueueTrack,
    player: PlayerViewModel,
    lyricsOn: Boolean,
    onLyrics: () -> Unit,
    onSleep: () -> Unit,
    onSpeakers: () -> Unit,
    onSpeaker: Boolean,
) {
    val capabilities = LocalCapabilities.current
    // A speaker is the server's to play on: without the server in reach there is none to pick. One that
    // plays already stays in reach of its button, whatever the connection does.
    val castOffered = capabilities.cast && (onSpeaker || !LocalOffline.current)
    val liked = track.id in LocalLikedIds.current
    val sleep by player.sleep.collectAsStateWithLifecycle()
    val menu = LocalTrackMenu.current
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        if (capabilities.likes) {
            IconButton(onClick = { player.toggleLike(track.id) }, modifier = Modifier.size(48.dp)) {
                Icon(
                    if (liked) KimaIcons.Heart else KimaIcons.HeartOutline,
                    contentDescription = stringResource(if (liked) R.string.action_unlike else R.string.action_like),
                    tint = if (liked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        if (capabilities.lyrics) ModeButton(KimaIcons.Lyrics, stringResource(R.string.player_lyrics), active = lyricsOn, onClick = onLyrics)
        ModeButton(KimaIcons.Sleep, stringResource(R.string.sleep_title), active = sleep != null, onClick = onSleep)
        if (castOffered) ModeButton(KimaIcons.Cast, stringResource(R.string.cast_button), active = onSpeaker, onClick = onSpeakers)
        IconButton(onClick = { menu.open(track.toTrack()) }, modifier = Modifier.size(48.dp)) {
            Icon(KimaIcons.More, contentDescription = stringResource(R.string.player_more), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** A button that is on or off: lit in the brand colour when on, with a dot under it for those who do not see colour. */
@Composable
internal fun ModeButton(icon: ImageVector, label: String, active: Boolean, onClick: () -> Unit) {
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
internal fun SeekBar(state: PlayerState, player: PlayerViewModel) {
    var moved by remember { mutableIntStateOf(0) }
    val position = rememberPosition(state, player, moved)
    // For a book the bar is the whole book, and a place on it may be in another of its files.
    val length = state.shownDurationMillis()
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
                if (dragging) (slider.value * length).toLong().let { if (state.isSpoken) player.seekToWhole(it) else player.seekTo(it) }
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

/**
 * The words of the song. With times in them, the line that is being sung is lit and kept in view, and a
 * tap on a line jumps there; without, they are simply there to read.
 */
@Composable
private fun LyricsPane(state: PlayerState, player: PlayerViewModel, modifier: Modifier = Modifier) {
    val track = state.current ?: return
    val loaded by produceState(Loaded<Lyrics>(refreshing = true), track.id) {
        value = Loaded(refreshing = true)
        player.lyrics(track.id).collect { value = it }
    }
    val lyrics = loaded.value
    Box(modifier) {
        when {
            lyrics == null && loaded.failure != null -> MessageBox(failureText(loaded.failure))
            lyrics == null -> LoadingBox()
            lyrics.isEmpty -> MessageBox(stringResource(R.string.lyrics_none))
            lyrics.synced -> SyncedLyrics(lyrics.lines, state, player)
            else -> Text(
                lyrics.plain.orEmpty().trim(),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 16.dp),
            )
        }
    }
}

@Composable
private fun SyncedLyrics(lines: List<LyricLine>, state: PlayerState, player: PlayerViewModel) {
    val position = rememberPosition(state, player)
    val current = Lrc.lineAt(lines, position + LYRICS_LEAD_MILLIS)
    val list = rememberLazyListState()
    // The line that is sung stays a little under the top, unless a finger is moving the list.
    LaunchedEffect(current) {
        if (current >= 0 && !list.isScrollInProgress) list.animateScrollToItem((current - 2).coerceAtLeast(0))
    }
    LazyColumn(state = list, contentPadding = PaddingValues(vertical = 24.dp), modifier = Modifier.fillMaxSize()) {
        itemsIndexed(lines) { index, line ->
            val sung = index == current
            Text(
                text = line.text.ifBlank { "♪" },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = if (sung) FontWeight.SemiBold else FontWeight.Normal,
                color = if (sung) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.small)
                    .clickable(role = Role.Button) { player.seekTo(line.atMillis) }
                    .semantics { selected = sung }
                    .padding(horizontal = 8.dp, vertical = 8.dp),
            )
        }
    }
}

/** The line lights up a moment before it is sung: the eye is slower than the ear. */
private const val LYRICS_LEAD_MILLIS = 250L

/**
 * When the music stops by itself: after some minutes, or when the track that plays has ended. An episode
 * stops at its own end, and a book at the end of the chapter, which is offered only for a book that has
 * chapters.
 */
@Composable
private fun SleepDialog(state: PlayerState, player: PlayerViewModel, onDismiss: () -> Unit) {
    val sleep by player.sleep.collectAsStateWithLifecycle()
    val remaining by produceState(player.sleepRemainingMillis(), sleep) {
        value = player.sleepRemainingMillis()
        while (isActive && sleep is Sleep.At) {
            delay(1_000)
            value = player.sleepRemainingMillis()
        }
    }
    fun choose(set: () -> Unit): () -> Unit = {
        set()
        onDismiss()
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.sleep_title)) },
        text = {
            Column {
                val status = when (sleep) {
                    is Sleep.At -> stringResource(R.string.sleep_stops_in, duration(((remaining ?: 0) / 1000).toInt()))
                    Sleep.EndOfTrack -> stringResource(if (state.kind == MediaKind.Episode) R.string.sleep_stops_after_episode else R.string.sleep_stops_after_track)
                    Sleep.EndOfChapter -> stringResource(R.string.sleep_stops_after_chapter)
                    null -> null
                }
                if (status != null) {
                    Text(status, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(bottom = 8.dp))
                }
                SLEEP_MINUTES.forEach { minutes ->
                    SleepChoice(pluralStringResource(R.plurals.sleep_minutes, minutes, minutes), choose { player.sleepIn(minutes) })
                }
                when {
                    !state.isSpoken -> SleepChoice(stringResource(R.string.sleep_end_of_track), choose(player::sleepAtEndOfTrack))
                    state.kind == MediaKind.Episode -> SleepChoice(stringResource(R.string.sleep_end_of_episode), choose(player::sleepAtEndOfTrack))
                    state.chapters.isNotEmpty() -> SleepChoice(stringResource(R.string.sleep_end_of_chapter), choose(player::sleepAtEndOfChapter))
                }
            }
        },
        confirmButton = {
            if (sleep != null) TextButton(onClick = choose(player::cancelSleep)) { Text(stringResource(R.string.sleep_cancel)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_close)) } },
    )
}

@Composable
private fun SleepChoice(label: String, onClick: () -> Unit) {
    Text(
        label,
        style = MaterialTheme.typography.bodyLarge,
        modifier = Modifier.fillMaxWidth().clip(MaterialTheme.shapes.small).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 8.dp, vertical = 14.dp),
    )
}

private val SLEEP_MINUTES = listOf(15, 30, 45, 60)

/**
 * The queue, in the order it was made. Tapping a track jumps to it. "Edit" turns every row into one that
 * can be moved a place up or down, or taken out.
 */
@Composable
private fun QueueList(state: PlayerState, player: PlayerViewModel, titled: Boolean, modifier: Modifier = Modifier) {
    val list = rememberLazyListState()
    var editing by rememberSaveable { mutableStateOf(false) }
    // Opens at the track that is playing, not at the top of a long queue.
    LaunchedEffect(Unit) { if (state.index > 2) list.scrollToItem(state.index - 2) }
    val unknown = stringResource(R.string.unknown_artist)
    val removeLabel = stringResource(R.string.action_remove_from_queue)
    val menu = LocalTrackMenu.current
    val liked = LocalLikedIds.current
    Column(modifier) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            if (titled) {
                Text(stringResource(R.string.player_queue), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).semantics { heading() })
            } else {
                Spacer(Modifier.weight(1f))
            }
            if (state.index < state.queue.lastIndex) {
                TextButton(onClick = player::clearUpcoming) { Text(stringResource(R.string.action_clear_queue)) }
            }
            TextButton(onClick = { editing = !editing }) { Text(stringResource(if (editing) R.string.action_done else R.string.action_edit)) }
        }
        LazyColumn(state = list, contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            itemsIndexed(state.queue) { index, track ->
                TrackRow(
                    title = track.title,
                    subtitle = joined(track.artistLine(unknown), track.albumTitle),
                    durationSeconds = track.durationSeconds,
                    onClick = { if (!editing) player.jumpTo(index) },
                    leading = Leading.Picture(track.coverArt),
                    current = index == state.index,
                    liked = track.id in liked,
                    onMenu = { menu.open(track.toTrack(), listOf(MenuExtra(removeLabel, KimaIcons.Delete) { player.removeFromQueue(index) })) },
                    trailing = if (editing) {
                        {
                            EditButtons(
                                onUp = if (index > 0) ({ player.moveInQueue(index, index - 1) }) else null,
                                onDown = if (index < state.queue.lastIndex) ({ player.moveInQueue(index, index + 1) }) else null,
                                onRemove = { player.removeFromQueue(index) },
                            )
                        }
                    } else {
                        null
                    },
                )
            }
        }
    }
}
