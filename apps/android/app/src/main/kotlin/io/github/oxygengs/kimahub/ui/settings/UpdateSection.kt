package io.github.oxygengs.kimahub.ui.settings

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.updates.AvailableUpdate
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import io.github.oxygengs.kimahub.work.UpdateCheck
import javax.inject.Inject
import kotlinx.coroutines.flow.StateFlow

@HiltViewModel
class UpdateViewModel @Inject constructor(private val check: UpdateCheck) : ViewModel() {
    val on: StateFlow<Boolean> = check.on
    val available: StateFlow<AvailableUpdate?> = check.available
    val notice: StateFlow<AvailableUpdate?> = check.notice

    fun set(on: Boolean) = check.set(on)

    fun dismiss(update: AvailableUpdate) = check.dismiss(update)
}

/**
 * Shows the page of a release in the browser. The address is the one the app makes from the version
 * ([AvailableUpdate.page]); the app itself downloads and installs nothing.
 */
internal fun Context.openReleasePage(update: AvailableUpdate) {
    runCatching { startActivity(Intent(Intent.ACTION_VIEW, update.page.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
}

/**
 * The look for a newer version of the app: the switch, on until it is turned off here, and what was
 * found, for as long as it is newer than this app.
 */
@Composable
internal fun UpdateSection(viewModel: UpdateViewModel) {
    val context = LocalContext.current
    val on by viewModel.on.collectAsStateWithLifecycle()
    val available by viewModel.available.collectAsStateWithLifecycle()
    Section(stringResource(R.string.settings_updates)) {
        SwitchRow(stringResource(R.string.updates_look), stringResource(R.string.updates_look_hint), checked = on, onChange = viewModel::set)
        available?.let { update ->
            Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(KimaIcons.Download, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.updates_available, update.version), style = MaterialTheme.typography.bodyLarge)
            }
            Explanation(stringResource(R.string.updates_available_hint))
            SecondaryButton(
                stringResource(R.string.updates_view),
                onClick = {
                    // Looked at: the notice on the first page has done its work.
                    viewModel.dismiss(update)
                    context.openReleasePage(update)
                },
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                icon = KimaIcons.OpenInNew,
            )
        }
    }
}

/**
 * A newer version exists: said once, on the first page, until it is looked at or put away. The settings
 * go on saying it. Calm on purpose: nothing here is urgent, and nothing happens without a tap.
 */
@Composable
fun UpdateNotice(update: AvailableUpdate, onView: () -> Unit, onDismiss: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .semantics { liveRegion = LiveRegionMode.Polite }
            .padding(start = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(KimaIcons.Download, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(
            stringResource(R.string.updates_notice, update.version),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.weight(1f).padding(vertical = 10.dp),
        )
        TextButton(onClick = onView) { Text(stringResource(R.string.updates_view), style = MaterialTheme.typography.labelMedium) }
        IconButton(onClick = onDismiss) {
            Icon(KimaIcons.Close, contentDescription = stringResource(R.string.action_close), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
        }
    }
}
