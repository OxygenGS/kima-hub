package io.github.oxygengs.kimahub.ui.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.offline.OfflineSettingsViewModel
import io.github.oxygengs.kimahub.ui.offline.gigabytes
import io.github.oxygengs.kimahub.ui.offline.readableBytes
import io.github.oxygengs.kimahub.ui.offline.readableLimit

private const val LIMIT = "limit"
private const val QUALITY = "quality"
private const val REMOVE_ALL = "removeAll"

/**
 * The choices about keeping music on this device. An account that may not keep music gets one line
 * that says so, and none of the choices: they would change nothing.
 */
@Composable
internal fun OfflineSection(viewModel: OfflineSettingsViewModel, mayKeep: Boolean, onDownloads: () -> Unit) {
    val title = stringResource(R.string.offline_settings_title)
    if (!mayKeep) {
        Section(title) { Explanation(stringResource(R.string.offline_not_allowed)) }
        return
    }
    val wifiOnly by viewModel.wifiOnly.collectAsStateWithLifecycle()
    val limit by viewModel.limitBytes.collectAsStateWithLifecycle()
    val quality by viewModel.quality.collectAsStateWithLifecycle()
    val used by viewModel.usedBytes.collectAsStateWithLifecycle()
    var asking by rememberSaveable { mutableStateOf<String?>(null) }
    val noLimit = stringResource(R.string.offline_no_limit)
    val limitTitle = stringResource(R.string.offline_limit)
    val qualityTitle = stringResource(R.string.offline_quality)

    Section(title) {
        ChoiceRow(stringResource(R.string.offline_downloads), stringResource(R.string.offline_used, readableBytes(used)), onClick = onDownloads)
        SwitchRow(stringResource(R.string.offline_wifi_only), hint = null, checked = wifiOnly, onChange = viewModel::setWifiOnly)
        ChoiceRow(limitTitle, limit?.let { readableLimit(it) } ?: noLimit, onClick = { asking = LIMIT })
        ChoiceRow(qualityTitle, joined(qualityName(quality), qualityHint(quality)), onClick = { asking = QUALITY })
        Explanation(stringResource(R.string.offline_quality_detail))
        Text(
            stringResource(R.string.offline_remove_all),
            style = MaterialTheme.typography.bodyLarge,
            color = if (used > 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.38f),
            modifier = Modifier
                .fillMaxWidth()
                .clickable(enabled = used > 0, role = Role.Button) { asking = REMOVE_ALL }
                .heightIn(min = 52.dp)
                .padding(horizontal = 16.dp, vertical = 14.dp),
        )
    }
    when (asking) {
        LIMIT -> ChoiceDialog(
            title = limitTitle,
            choices = OfflineSettingsViewModel.LIMITS_GB.map { Choice<Long?>(OfflineSettingsViewModel.bytesOf(it), gigabytes(it)) } + Choice<Long?>(null, noLimit),
            selected = limit,
            onChoose = viewModel::setLimitBytes,
            onDismiss = { asking = null },
        )
        QUALITY -> ChoiceDialog(
            title = qualityTitle,
            choices = Quality.entries.map { Choice(it, qualityName(it), qualityHint(it)) },
            selected = quality,
            onChoose = viewModel::setQuality,
            onDismiss = { asking = null },
        )
        REMOVE_ALL -> AlertDialog(
            onDismissRequest = { asking = null },
            title = { Text(stringResource(R.string.offline_remove_all_question)) },
            text = { Text(stringResource(R.string.offline_remove_download_detail)) },
            confirmButton = {
                TextButton(onClick = {
                    asking = null
                    viewModel.removeAll()
                }) { Text(stringResource(R.string.offline_remove_all), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { asking = null }) { Text(stringResource(R.string.action_cancel)) } },
        )
    }
}
