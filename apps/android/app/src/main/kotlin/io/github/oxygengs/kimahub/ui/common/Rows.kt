package io.github.oxygengs.kimahub.ui.common

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.core.theme.KimaTokens
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/** What a row shows in front of the title. */
sealed interface Leading {
    data class Picture(val reference: String?) : Leading
    data class Number(val value: Int) : Leading
    data object Nothing : Leading
}

/**
 * One track in a list. A track whose file is missing on the server stays in its place, dimmed, and says
 * so when tapped; the one that is playing has its title in the brand colour. [onMenu] is what the three
 * dots and a long press open; [trailing] takes the place of the duration and the dots (the buttons of a
 * list that is being rearranged).
 *
 * [saved] draws the small mark of a track that is on the device or on its way there. [unavailable] is
 * what a screen reader says of a row that is not [playable], when it is not the file that is missing.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun TrackRow(
    title: String,
    subtitle: String,
    durationSeconds: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    leading: Leading = Leading.Nothing,
    playable: Boolean = true,
    current: Boolean = false,
    liked: Boolean = false,
    saved: SavedState? = null,
    unavailable: String = stringResource(R.string.track_unavailable),
    onMenu: (() -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    val menuLabel = stringResource(R.string.action_menu)
    val savedLabel = saved?.let { savedLabel(it) }
    val state = joined(unavailable.takeIf { !playable }, savedLabel)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .combinedClickable(role = Role.Button, onLongClickLabel = menuLabel.takeIf { onMenu != null }, onLongClick = onMenu, onClick = onClick)
            .semantics { if (state.isNotEmpty()) stateDescription = state }
            .heightIn(min = 60.dp)
            .padding(start = 16.dp, end = if (onMenu != null || trailing != null) 4.dp else 16.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(Modifier.weight(1f).alpha(if (playable) 1f else 0.45f), verticalAlignment = Alignment.CenterVertically) {
            when (leading) {
                is Leading.Picture -> {
                    Cover(leading.reference, size = 44.dp, modifier = Modifier.size(44.dp), fallback = KimaIcons.Note)
                    Spacer(Modifier.width(12.dp))
                }
                is Leading.Number -> {
                    Text(
                        text = if (leading.value > 0) leading.value.toString() else "–",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.width(28.dp),
                    )
                    Spacer(Modifier.width(12.dp))
                }
                Leading.Nothing -> Unit
            }
            Column(Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodyLarge,
                    color = if (current) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (subtitle.isNotBlank()) {
                    Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (liked) {
                Spacer(Modifier.width(8.dp))
                Icon(KimaIcons.Heart, contentDescription = stringResource(R.string.track_liked), tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(14.dp))
            }
            if (saved != null) {
                Spacer(Modifier.width(8.dp))
                SavedMark(saved)
            }
            if (trailing == null && durationSeconds > 0) {
                Spacer(Modifier.width(10.dp))
                Text(duration(durationSeconds), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (trailing != null) {
            trailing()
        } else if (onMenu != null) {
            IconButton(onClick = onMenu) { Icon(KimaIcons.More, contentDescription = menuLabel, tint = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}

/** What a screen reader says about a track's download; the mark itself is only for the eye. */
@Composable
private fun savedLabel(state: SavedState): String = stringResource(
    when (state) {
        SavedState.DONE -> R.string.offline_downloaded
        SavedState.QUEUED, SavedState.RUNNING -> R.string.offline_waiting
        SavedState.FAILED -> R.string.offline_failed
        SavedState.GONE -> R.string.offline_gone
    },
)

/** On the device, on its way there, or not arrived: one small sign, in the colour that fits. */
@Composable
private fun SavedMark(state: SavedState) {
    val (icon, tint) = when (state) {
        SavedState.DONE -> KimaIcons.Downloaded to MaterialTheme.colorScheme.primary
        SavedState.QUEUED, SavedState.RUNNING -> KimaIcons.Download to MaterialTheme.colorScheme.outline
        SavedState.FAILED, SavedState.GONE -> KimaIcons.Warning to KimaTokens.Warning
    }
    Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(14.dp))
}

/**
 * A track of the library in a list: its heart when it is liked, its mark when it is downloaded, and the
 * menu every track has. [extras] are what this page adds to that menu.
 *
 * Without a connection a track that is not on the device is dimmed like one whose file is missing;
 * tapping it says why (the player does that, where every tap ends up).
 */
@Composable
fun LibraryTrackRow(
    track: Track,
    subtitle: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    leading: Leading = Leading.Picture(track.coverArt),
    current: Boolean = false,
    extras: List<MenuExtra> = emptyList(),
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    val menu = LocalTrackMenu.current
    val saved = LocalSavedTracks.current
    val offline = LocalOffline.current
    TrackRow(
        title = track.title,
        subtitle = subtitle,
        durationSeconds = track.durationSeconds,
        onClick = onClick,
        modifier = modifier,
        leading = leading,
        playable = track.playsNow(offline, saved),
        current = current,
        liked = track.id in LocalLikedIds.current,
        saved = saved[track.id],
        unavailable = stringResource(if (track.playable) R.string.offline_not_downloaded else R.string.track_unavailable),
        onMenu = { menu.open(track, extras) },
        trailing = trailing,
    )
}

/** The buttons of a row in a list that is being rearranged: one place up, one place down, out. */
@Composable
fun RowScope.EditButtons(onUp: (() -> Unit)?, onDown: (() -> Unit)?, onRemove: () -> Unit) {
    IconButton(onClick = { onUp?.invoke() }, enabled = onUp != null) { Icon(KimaIcons.Up, contentDescription = stringResource(R.string.action_move_up)) }
    IconButton(onClick = { onDown?.invoke() }, enabled = onDown != null) { Icon(KimaIcons.MoveDown, contentDescription = stringResource(R.string.action_move_down)) }
    IconButton(onClick = onRemove) { Icon(KimaIcons.Close, contentDescription = stringResource(R.string.action_remove)) }
}

/** The name of a part of a page. */
@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        style = MaterialTheme.typography.titleMedium,
        modifier = modifier.padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 8.dp).semantics { heading() },
    )
}

/** A rounded label that does something when tapped: a mood, a genre, a decade. */
@Composable
fun Chip(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, detail: String? = null) {
    Row(
        modifier = modifier
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 40.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (detail != null) {
            Spacer(Modifier.width(8.dp))
            Text(detail, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** A cover with a title and a line under it: an album in a grid. */
@Composable
fun AlbumTile(
    title: String,
    subtitle: String,
    cover: String?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    coverSize: Dp = 180.dp,
    fallback: ImageVector = KimaIcons.Album,
) {
    Column(modifier.clip(MaterialTheme.shapes.small).clickable(role = Role.Button, onClick = onClick).padding(6.dp)) {
        Cover(cover, size = coverSize, modifier = Modifier.fillMaxWidth().aspectRatio(1f), shape = MaterialTheme.shapes.small, fallback = fallback)
        Spacer(Modifier.size(8.dp))
        Text(title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(subtitle.ifBlank { " " }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** A round picture with a name under it: an artist in a grid. */
@Composable
fun ArtistTile(name: String, subtitle: String, picture: String?, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier.clip(MaterialTheme.shapes.small).clickable(role = Role.Button, onClick = onClick).padding(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.fillMaxWidth().padding(horizontal = 6.dp)) {
            Cover(picture, size = 160.dp, modifier = Modifier.fillMaxWidth().aspectRatio(1f), shape = CircleShape, fallback = KimaIcons.Person)
        }
        Spacer(Modifier.size(8.dp))
        Text(name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
        Text(subtitle.ifBlank { " " }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** `Artist · Album`, leaving out what is not known. */
fun joined(vararg parts: String?): String = parts.filterNot { it.isNullOrBlank() }.joinToString(" · ")
