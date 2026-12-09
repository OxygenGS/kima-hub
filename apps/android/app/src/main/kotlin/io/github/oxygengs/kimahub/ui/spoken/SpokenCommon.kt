package io.github.oxygengs.kimahub.ui.spoken

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.text.HtmlCompat
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.ListenProgress
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/** A description as a feed or a book gives it, often HTML, reduced to its words and paragraphs. */
fun plainText(html: String?): String {
    if (html.isNullOrBlank()) return ""
    val text = if ('<' in html || '&' in html) HtmlCompat.fromHtml(html, HtmlCompat.FROM_HTML_MODE_COMPACT).toString() else html
    return text.replace(Regex("[ \\t\\u00A0]+\\n"), "\n").replace(Regex("\\n{3,}"), "\n\n").trim()
}

/** The day of a moment the server gives (an ISO date or time), written the way the app's language writes dates. */
@Composable
@ReadOnlyComposable
fun dateText(iso: String?): String? {
    if (iso.isNullOrBlank()) return null
    val day = runCatching { Instant.parse(iso).atZone(ZoneId.systemDefault()).toLocalDate() }.getOrNull()
        ?: runCatching { LocalDate.parse(iso.take(10)) }.getOrNull()
        ?: return null
    return DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(LocalConfiguration.current.locales[0]).format(day)
}

/** How far along something is, as a share of [durationSeconds]; 0 when that is not known. */
fun ListenProgress.fraction(durationSeconds: Double): Float = when {
    finished -> 1f
    durationSeconds > 0 -> (seconds / durationSeconds).toFloat().coerceIn(0f, 1f)
    else -> (percent / 100).toFloat().coerceIn(0f, 1f)
}

/** "Finished", or how long is left of what was started; null for what was not started. */
@Composable
@ReadOnlyComposable
fun progressText(progress: ListenProgress?, durationSeconds: Double): String? = when {
    progress == null -> null
    progress.finished -> stringResource(R.string.spoken_finished)
    progress.underway && durationSeconds > 0 -> stringResource(R.string.spoken_left, duration((durationSeconds - progress.seconds).toInt().coerceAtLeast(0)))
    progress.underway -> stringResource(R.string.spoken_started)
    else -> null
}

/** The thin bar under something that was started and not finished. Only for the eye: the words say it too. */
@Composable
fun ProgressBar(progress: ListenProgress?, durationSeconds: Double, modifier: Modifier = Modifier) {
    if (progress?.underway != true) return
    LinearProgressIndicator(
        progress = { progress.fraction(durationSeconds) },
        modifier = modifier.fillMaxWidth().height(3.dp).clearAndSetSemantics {},
        trackColor = MaterialTheme.colorScheme.surfaceContainerHighest,
        drawStopIndicator = {},
    )
}

/**
 * One episode in a list: its title, when it came out and how long it is, how far it was listened to,
 * and its menu. [showPodcast] adds the name of the show, for a list of episodes of several shows.
 */
@Composable
fun EpisodeRow(
    episode: Episode,
    onClick: () -> Unit,
    onMenu: (() -> Unit)?,
    modifier: Modifier = Modifier,
    current: Boolean = false,
    saved: SavedState? = null,
    showPodcast: Boolean = false,
    playable: Boolean = true,
) {
    val progress = progressText(episode.progress, episode.durationSeconds.toDouble())
    val savedText = saved?.let { savedText(it) }
    val state = joined(progress, savedText, stringResource(R.string.offline_not_downloaded).takeIf { !playable })
    val menuLabel = stringResource(R.string.action_menu)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { if (state.isNotEmpty()) stateDescription = state }
            .heightIn(min = 64.dp)
            .padding(start = 16.dp, end = if (onMenu != null) 4.dp else 16.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                episode.title,
                style = MaterialTheme.typography.bodyLarge,
                color = when {
                    current -> MaterialTheme.colorScheme.primary
                    playable -> MaterialTheme.colorScheme.onSurface
                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                },
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            val line = joined(
                episode.podcastTitle.takeIf { showPodcast },
                dateText(episode.publishedAt),
                episode.durationSeconds.takeIf { it > 0 }?.let { duration(it) },
            )
            if (line.isNotEmpty()) {
                Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (progress != null || saved != null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (saved != null) {
                        Icon(
                            if (saved == SavedState.DONE) KimaIcons.Downloaded else KimaIcons.Download,
                            contentDescription = null,
                            tint = if (saved == SavedState.DONE) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                            modifier = Modifier.size(14.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                    }
                    if (progress != null) {
                        Text(
                            progress,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (episode.progress?.finished == true) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.primary,
                        )
                    }
                }
            }
            ProgressBar(episode.progress, episode.durationSeconds.toDouble(), Modifier.padding(top = 4.dp).widthIn(max = 240.dp))
        }
        if (onMenu != null) {
            IconButton(onClick = onMenu) { Icon(KimaIcons.More, contentDescription = menuLabel, tint = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}

/** What a screen reader says about an episode's download. */
@Composable
@ReadOnlyComposable
private fun savedText(state: SavedState): String = stringResource(
    when (state) {
        SavedState.DONE -> R.string.offline_downloaded
        SavedState.QUEUED, SavedState.RUNNING -> R.string.offline_waiting
        SavedState.FAILED -> R.string.offline_failed
        SavedState.GONE -> R.string.offline_gone
    },
)

/** A long text shown in a few lines, opened in full with a tap on "Show more". */
@Composable
fun FoldedText(text: String, modifier: Modifier = Modifier, lines: Int = 4) {
    if (text.isBlank()) return
    var open by rememberSaveable(text) { mutableStateOf(false) }
    var long by rememberSaveable(text) { mutableStateOf(false) }
    Column(modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = if (open) Int.MAX_VALUE else lines,
            overflow = TextOverflow.Ellipsis,
            onTextLayout = { layout -> if (!open) long = layout.hasVisualOverflow },
        )
        if (long && !open) {
            TextButton(onClick = { open = true }, modifier = Modifier.padding(start = 0.dp)) { Text(stringResource(R.string.action_show_more)) }
        }
    }
}
