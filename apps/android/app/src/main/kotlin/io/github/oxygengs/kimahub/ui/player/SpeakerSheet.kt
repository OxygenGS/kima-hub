package io.github.oxygengs.kimahub.ui.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.cast.Casting
import io.github.oxygengs.kimahub.cast.SpeakerList
import io.github.oxygengs.kimahub.core.model.Speaker
import io.github.oxygengs.kimahub.player.QueueTrack
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/**
 * In the player, while a speaker plays: which one, and a way to its sheet. When the speaker plays
 * something the queue here does not have (the web app started it), that is named too.
 */
@Composable
internal fun PlayingOnSpeaker(casting: Casting, shown: QueueTrack, player: PlayerViewModel, onOpen: () -> Unit) {
    val message by player.castMessage.collectAsStateWithLifecycle()
    val other = casting.status.track?.takeIf { it.id != shown.id }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(
            modifier = Modifier
                .padding(top = 4.dp)
                .background(MaterialTheme.colorScheme.surfaceContainer, MaterialTheme.shapes.medium)
                .clickable(role = Role.Button, onClick = onOpen)
                .heightIn(min = 40.dp)
                .padding(horizontal = 14.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(KimaIcons.Speaker, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Column {
                Text(
                    stringResource(R.string.cast_playing_on, casting.speakerName),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (other != null) {
                    Text(
                        joined(other.title, other.artist),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        val trouble = when {
            casting.serverSilent -> stringResource(R.string.cast_server_silent)
            else -> message?.let { stringResource(it) }
        }
        if (trouble != null) {
            Text(
                trouble,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
    }
}

/**
 * The speakers and TVs the server can play on. Picking one hands it the queue; while one plays, its
 * volume is set here, and the music is taken back to this device or stopped.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SpeakerSheet(player: PlayerViewModel, onDismiss: () -> Unit) {
    val casting by player.casting.collectAsStateWithLifecycle()
    val speakers by player.speakers.collectAsStateWithLifecycle()
    val starting by player.castStarting.collectAsStateWithLifecycle()
    val message by player.castMessage.collectAsStateWithLifecycle()
    val searching = speakers is SpeakerList.Searching
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 12.dp, bottom = 20.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.cast_title), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).semantics { heading() })
                if (searching) {
                    Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.5.dp) }
                } else {
                    IconButton(onClick = player::searchSpeakers) { Icon(KimaIcons.Refresh, contentDescription = stringResource(R.string.cast_search)) }
                }
            }
            casting?.let { NowOnSpeaker(it, player) }
            message?.let {
                Text(
                    stringResource(it),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(end = 8.dp, top = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            Spacer(Modifier.height(8.dp))
            val found = when (val list = speakers) {
                is SpeakerList.Found -> list.speakers
                is SpeakerList.Searching -> list.known
                else -> emptyList()
            }
            found.forEach { speaker ->
                SpeakerRow(speaker, playing = casting?.speakerId == speaker.id, starting = starting == speaker.id, enabled = starting == null, onClick = { player.castTo(speaker) })
            }
            // One calm line when there is no list: the server is looking, found nothing, or could not say.
            val line = when {
                found.isNotEmpty() -> null
                speakers is SpeakerList.Failed -> R.string.cast_load_failed
                speakers is SpeakerList.Found -> R.string.cast_none
                else -> R.string.cast_searching
            }
            if (line != null) {
                Text(
                    stringResource(line),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(end = 8.dp, top = 8.dp, bottom = 8.dp),
                )
            }
        }
    }
}

/** The speaker that plays: its name and what it plays, its volume, and the two ways to end it. */
@Composable
private fun NowOnSpeaker(casting: Casting, player: PlayerViewModel) {
    Column(
        Modifier.fillMaxWidth().padding(end = 8.dp, top = 4.dp).background(MaterialTheme.colorScheme.surfaceContainerHigh, MaterialTheme.shapes.medium).padding(14.dp),
    ) {
        Text(stringResource(R.string.cast_playing_on, casting.speakerName), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
        casting.status.track?.let { track ->
            Text(joined(track.title, track.artist), style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
        }
        if (casting.serverSilent) {
            Text(stringResource(R.string.cast_server_silent), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp))
        }
        casting.status.volume?.let { volume ->
            // The slider keeps the finger's place until the speaker has said its own.
            var chosen by remember(volume) { mutableFloatStateOf(volume.toFloat()) }
            val label = stringResource(R.string.cast_volume)
            Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(KimaIcons.Volume, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
                Slider(
                    value = chosen,
                    onValueChange = {
                        chosen = it
                        player.setSpeakerVolume(it.toDouble())
                    },
                    modifier = Modifier.weight(1f).semantics { contentDescription = label },
                )
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = player::playHere, modifier = Modifier.weight(1f)) { Text(stringResource(R.string.cast_take_back), maxLines = 2) }
            OutlinedButton(onClick = player::stopCasting, modifier = Modifier.weight(1f)) { Text(stringResource(R.string.cast_stop), maxLines = 2) }
        }
    }
}

@Composable
private fun SpeakerRow(speaker: Speaker, playing: Boolean, starting: Boolean, enabled: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { selected = playing }
            .heightIn(min = 56.dp)
            .padding(end = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) {
            if (starting) {
                CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.5.dp)
            } else {
                Icon(KimaIcons.Speaker, contentDescription = null, tint = if (playing) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f)) {
            Text(
                speaker.name,
                style = MaterialTheme.typography.bodyLarge,
                color = if (playing) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            speaker.model?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        if (playing) Icon(KimaIcons.Check, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
    }
}
