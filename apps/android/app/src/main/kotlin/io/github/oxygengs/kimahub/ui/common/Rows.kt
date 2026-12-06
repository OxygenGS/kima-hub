package io.github.oxygengs.kimahub.ui.common

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/** What a row shows in front of the title. */
sealed interface Leading {
    data class Picture(val reference: String?) : Leading
    data class Number(val value: Int) : Leading
    data object Nothing : Leading
}

/**
 * One track in a list. A track whose file is missing on the server stays in its place, dimmed, and says
 * so when tapped; the one that is playing has its title in the brand colour.
 */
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
) {
    val unavailable = stringResource(R.string.track_unavailable)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { if (!playable) stateDescription = unavailable }
            .heightIn(min = 60.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .alpha(if (playable) 1f else 0.45f),
        verticalAlignment = Alignment.CenterVertically,
    ) {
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
        if (durationSeconds > 0) {
            Spacer(Modifier.width(12.dp))
            Text(duration(durationSeconds), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** A cover with a title and a line under it: an album in a grid. */
@Composable
fun AlbumTile(title: String, subtitle: String, cover: String?, onClick: () -> Unit, modifier: Modifier = Modifier, coverSize: Dp = 180.dp) {
    Column(modifier.clip(MaterialTheme.shapes.small).clickable(role = Role.Button, onClick = onClick).padding(6.dp)) {
        Cover(cover, size = coverSize, modifier = Modifier.fillMaxWidth().aspectRatio(1f), shape = MaterialTheme.shapes.small)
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
