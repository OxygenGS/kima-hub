package io.github.oxygengs.kimahub.ui.offline

import android.icu.text.MeasureFormat
import android.icu.util.Measure
import android.icu.util.MeasureUnit
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.theme.KimaTokens
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/**
 * The download control of an album or playlist page: one quiet line that says where the download
 * stands. A tap starts it; a tap on something that is saved asks whether to remove it. [name] is the
 * album's or playlist's, for that question.
 */
@Composable
fun DownloadControl(state: DownloadState, name: String, onDownload: () -> Unit, onRemove: () -> Unit, modifier: Modifier = Modifier) {
    if (state == DownloadState.Hidden) return
    var asking by rememberSaveable { mutableStateOf(false) }
    Row(
        modifier = modifier
            .padding(horizontal = 8.dp)
            .clip(MaterialTheme.shapes.small)
            .clickable(role = Role.Button) { if (state == DownloadState.NotSaved) onDownload() else asking = true }
            .heightIn(min = 48.dp)
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(22.dp), contentAlignment = Alignment.Center) { DownloadSign(state) }
        Spacer(Modifier.width(12.dp))
        Text(
            text = when (state) {
                DownloadState.Hidden, DownloadState.NotSaved -> stringResource(R.string.offline_download)
                DownloadState.Downloaded -> stringResource(R.string.offline_downloaded)
                is DownloadState.Progress -> tracksDownloaded(state.done, state.tracks)
                is DownloadState.Incomplete -> tracksDownloaded(state.done, state.tracks)
            },
            style = MaterialTheme.typography.labelLarge,
            color = if (state == DownloadState.Downloaded) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    if (asking) {
        RemoveDownloadDialog(
            name = name,
            onConfirm = {
                asking = false
                onRemove()
            },
            onDismiss = { asking = false },
        )
    }
}

@Composable
private fun DownloadSign(state: DownloadState) {
    when (state) {
        DownloadState.Hidden, DownloadState.NotSaved -> Icon(KimaIcons.Download, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        DownloadState.Downloaded -> Icon(KimaIcons.Downloaded, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
        is DownloadState.Incomplete -> Icon(KimaIcons.Warning, contentDescription = null, tint = KimaTokens.Warning, modifier = Modifier.size(20.dp))
        is DownloadState.Progress -> CircularProgressIndicator(
            progress = { if (state.tracks > 0) state.done.toFloat() / state.tracks else 0f },
            modifier = Modifier.size(18.dp),
            strokeWidth = 2.5.dp,
            trackColor = MaterialTheme.colorScheme.outlineVariant,
        )
    }
}

/** "3 of 12 tracks downloaded". */
@Composable
@ReadOnlyComposable
fun tracksDownloaded(done: Int, tracks: Int): String = pluralStringResource(R.plurals.offline_tracks_downloaded, tracks, done.toString(), tracks)

/** Asks before a download is taken off the device, and says what stays. */
@Composable
fun RemoveDownloadDialog(name: String, onConfirm: () -> Unit, onDismiss: () -> Unit, episode: Boolean = false) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.offline_remove_download_question, name)) },
        text = { Text(stringResource(if (episode) R.string.offline_remove_episode_detail else R.string.offline_remove_download_detail)) },
        confirmButton = { TextButton(onClick = onConfirm) { Text(stringResource(R.string.offline_remove_download), color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

/** A size as people read it, in the language of the app; see [readableBytes]. */
@Composable
@ReadOnlyComposable
fun readableBytes(bytes: Long): String {
    // Read so that the text follows a change of language.
    LocalConfiguration.current
    return readableBytes(LocalContext.current, bytes)
}

/** "10 GB", written the way the app's language writes it ("10 Go"). */
@Composable
@ReadOnlyComposable
fun gigabytes(count: Int): String =
    MeasureFormat.getInstance(LocalConfiguration.current.locales[0], MeasureFormat.FormatWidth.SHORT).format(Measure(count, MeasureUnit.GIGABYTE))

/** A limit as it is shown: whole gigabytes where it is that, and otherwise the size as it is. */
@Composable
@ReadOnlyComposable
fun readableLimit(bytes: Long): String = OfflineSettingsViewModel.gigabytesOf(bytes)?.let { gigabytes(it) } ?: readableBytes(bytes)
