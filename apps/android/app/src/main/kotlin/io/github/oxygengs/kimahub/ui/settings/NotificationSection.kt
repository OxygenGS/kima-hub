package io.github.oxygengs.kimahub.ui.settings

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.core.content.ContextCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.work.NotificationCheck
import javax.inject.Inject
import kotlinx.coroutines.flow.StateFlow

@HiltViewModel
class NotificationCheckViewModel @Inject constructor(private val check: NotificationCheck) : ViewModel() {
    val on: StateFlow<Boolean> = check.on

    fun set(on: Boolean) = check.set(on)
}

private fun Context.mayNotify(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

/**
 * The check for new notifications while the app is closed. Off until it is turned on here; on Android 13
 * and later turning it on asks whether the app may show notifications, and stays off when it may not.
 */
@Composable
internal fun NotificationSection(viewModel: NotificationCheckViewModel) {
    val context = LocalContext.current
    val on by viewModel.on.collectAsStateWithLifecycle()
    var refused by rememberSaveable { mutableStateOf(false) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        refused = !granted
        viewModel.set(granted)
    }
    Section(stringResource(R.string.notifications_title)) {
        SwitchRow(
            stringResource(R.string.notifications_background),
            stringResource(R.string.notifications_background_hint),
            checked = on,
            onChange = { wanted ->
                when {
                    !wanted -> viewModel.set(false)
                    context.mayNotify() -> {
                        refused = false
                        viewModel.set(true)
                    }
                    else -> ask.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            },
        )
        // Allowed once and taken away in the system's settings later: the check runs, and cannot say anything.
        if (refused || (on && !context.mayNotify())) Explanation(stringResource(R.string.notifications_not_allowed))
    }
}
