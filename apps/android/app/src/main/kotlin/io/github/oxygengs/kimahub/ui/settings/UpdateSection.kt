package io.github.oxygengs.kimahub.ui.settings

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material3.LinearProgressIndicator
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import io.github.oxygengs.kimahub.ui.common.ErrorText
import io.github.oxygengs.kimahub.ui.common.PrimaryButton
import io.github.oxygengs.kimahub.update.InstallProblem
import io.github.oxygengs.kimahub.update.InstallState
import io.github.oxygengs.kimahub.update.UpdateInstaller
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
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.updates.AvailableUpdate
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import io.github.oxygengs.kimahub.work.Looked
import io.github.oxygengs.kimahub.work.UpdateCheck
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

@HiltViewModel
class UpdateViewModel @Inject constructor(private val check: UpdateCheck, private val installer: UpdateInstaller) : ViewModel() {
    val on: StateFlow<Boolean> = check.on
    val available: StateFlow<AvailableUpdate?> = check.available
    val notice: StateFlow<AvailableUpdate?> = check.notice
    val install: StateFlow<InstallState> = installer.state

    private val mutableLooking = MutableStateFlow(Looking.IDLE)

    /** Where the look the person asked for stands. */
    val looking: StateFlow<Looking> = mutableLooking.asStateFlow()

    fun set(on: Boolean) = check.set(on)

    /** Asks GitHub now. A second press while it asks does nothing. */
    fun lookNow() {
        if (mutableLooking.value == Looking.ASKING) return
        mutableLooking.value = Looking.ASKING
        viewModelScope.launch {
            mutableLooking.value = when (check.lookNow()) {
                Looked.NEWER -> Looking.IDLE
                Looked.NEWEST -> Looking.NEWEST
                Looked.FAILED -> Looking.FAILED
            }
        }
    }

    fun dismiss(update: AvailableUpdate) = check.dismiss(update)

    fun update(update: AvailableUpdate) {
        check.dismiss(update)
        installer.start(update)
    }

    fun cancel() = installer.cancel()

    fun returned() = installer.returned()

    fun permissionIntent(): Intent = installer.permissionIntent()
}

/** A look the person asked for: not asked, being asked, or what it came to when nothing newer was found. */
enum class Looking { IDLE, ASKING, NEWEST, FAILED }

/**
 * Shows the page of a release in the browser. The address is the one the app makes from the version
 * ([AvailableUpdate.page]), never one from an answer.
 */
internal fun Context.openReleasePage(update: AvailableUpdate) {
    runCatching { startActivity(Intent(Intent.ACTION_VIEW, update.page.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
}

/**
 * The look for a newer version of the app: the switch, on until it is turned off here, and what was
 * found, for as long as it is newer than this app, with the button that updates the app to it.
 */
@Composable
internal fun UpdateSection(viewModel: UpdateViewModel) {
    val context = LocalContext.current
    val on by viewModel.on.collectAsStateWithLifecycle()
    val available by viewModel.available.collectAsStateWithLifecycle()
    val install by viewModel.install.collectAsStateWithLifecycle()
    val looking by viewModel.looking.collectAsStateWithLifecycle()
    // Back from Android's settings, where installing apps may have been allowed just now.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.returned() }
    Section(stringResource(R.string.settings_updates)) {
        SwitchRow(stringResource(R.string.updates_look), stringResource(R.string.updates_look_hint), checked = on, onChange = viewModel::set)
        TextButton(onClick = viewModel::lookNow, enabled = looking != Looking.ASKING, modifier = Modifier.padding(horizontal = 8.dp)) {
            Text(stringResource(R.string.updates_look_now))
        }
        val told = when (looking) {
            Looking.ASKING -> R.string.updates_looking
            Looking.NEWEST -> R.string.updates_newest
            Looking.FAILED -> R.string.updates_look_failed
            Looking.IDLE -> null
        }
        if (told != null && (available == null || looking != Looking.NEWEST)) {
            Text(
                stringResource(told),
                style = MaterialTheme.typography.bodyMedium,
                color = if (looking == Looking.FAILED) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        available?.let { update ->
            Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(KimaIcons.Download, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.updates_available, update.version), style = MaterialTheme.typography.bodyLarge)
            }
            InstallProgress(
                state = install,
                update = update,
                onUpdate = { viewModel.update(update) },
                onCancel = viewModel::cancel,
                onAllow = { runCatching { context.startActivity(viewModel.permissionIntent().addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } },
            )
            TextButton(
                onClick = {
                    viewModel.dismiss(update)
                    context.openReleasePage(update)
                },
                modifier = Modifier.padding(horizontal = 8.dp),
            ) { Text(stringResource(R.string.updates_view)) }
        }
    }
}

/** What updating to [update] needs or does now, and the buttons that go with it. */
@Composable
private fun InstallProgress(state: InstallState, update: AvailableUpdate, onUpdate: () -> Unit, onCancel: () -> Unit, onAllow: () -> Unit) {
    val mine = when (state) {
        is InstallState.NeedsPermission -> state.update == update
        is InstallState.Downloading -> state.update == update
        is InstallState.Checking -> state.update == update
        is InstallState.Installing -> state.update == update
        is InstallState.Failed -> state.update == update
        InstallState.Idle -> false
    }
    val buttons = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
    if (!mine) {
        Explanation(stringResource(R.string.updates_available_hint))
        PrimaryButton(stringResource(R.string.updates_install), onClick = onUpdate, modifier = buttons, icon = KimaIcons.Download)
        return
    }
    when (state) {
        is InstallState.NeedsPermission -> {
            Explanation(stringResource(R.string.updates_permission))
            Row(buttons, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton(stringResource(R.string.updates_permission_open), onClick = onAllow, icon = KimaIcons.OpenInNew)
                TextButton(onClick = onCancel) { Text(stringResource(R.string.updates_cancel)) }
            }
        }
        is InstallState.Downloading -> {
            val percent = state.percent
            Status(if (percent == null) stringResource(R.string.updates_downloading, update.version) else stringResource(R.string.updates_downloading_percent, update.version, percent))
            if (percent == null) {
                LinearProgressIndicator(Modifier.fillMaxWidth().padding(horizontal = 16.dp))
            } else {
                LinearProgressIndicator(progress = { percent / 100f }, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp))
            }
            TextButton(onClick = onCancel, modifier = Modifier.padding(horizontal = 8.dp)) { Text(stringResource(R.string.updates_cancel)) }
        }
        is InstallState.Checking -> {
            Status(stringResource(R.string.updates_checking))
            LinearProgressIndicator(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp))
        }
        is InstallState.Installing -> {
            Status(stringResource(R.string.updates_installing))
            PrimaryButton(stringResource(R.string.updates_install), onClick = {}, modifier = buttons, busy = true)
        }
        is InstallState.Failed -> {
            ErrorText(stringResource(state.problem.message()), modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
            PrimaryButton(stringResource(R.string.updates_try_again), onClick = onUpdate, modifier = buttons, icon = KimaIcons.Download)
        }
        InstallState.Idle -> Unit
    }
}

@Composable
private fun Status(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

private fun InstallProblem.message(): Int = when (this) {
    InstallProblem.NETWORK -> R.string.updates_failed_network
    InstallProblem.MISSING -> R.string.updates_failed_missing
    InstallProblem.DAMAGED -> R.string.updates_failed_damaged
    InstallProblem.NOT_THIS_APP -> R.string.updates_failed_not_this_app
    InstallProblem.NOT_NEWER -> R.string.updates_failed_not_newer
    InstallProblem.INSTALL -> R.string.updates_failed_install
}

/**
 * A newer version exists: said once, on the first page, until it is acted on or put away. The settings
 * go on saying it, and show how updating goes. Calm on purpose: nothing here is urgent, and nothing
 * happens without a tap.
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
        TextButton(onClick = onView) { Text(stringResource(R.string.updates_install), style = MaterialTheme.typography.labelMedium) }
        IconButton(onClick = onDismiss) {
            Icon(KimaIcons.Close, contentDescription = stringResource(R.string.action_close), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
        }
    }
}
