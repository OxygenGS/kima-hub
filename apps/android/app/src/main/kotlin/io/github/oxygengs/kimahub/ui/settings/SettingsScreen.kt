package io.github.oxygengs.kimahub.ui.settings

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.AppLanguage
import io.github.oxygengs.kimahub.BuildConfig
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.player.CastVolumeStep
import io.github.oxygengs.kimahub.core.session.Session
import io.github.oxygengs.kimahub.core.session.SessionState
import io.github.oxygengs.kimahub.core.theme.KimaTokens
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.PrimaryButton
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.offline.OfflineSettingsViewModel
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    onLicenses: () -> Unit,
    onDiagnosis: () -> Unit,
    onDownloads: () -> Unit = {},
    viewModel: SettingsViewModel = hiltViewModel(),
    offline: OfflineSettingsViewModel = hiltViewModel(),
    notifications: NotificationCheckViewModel = hiltViewModel(),
    updates: UpdateViewModel = hiltViewModel(),
) {
    val state by viewModel.session.collectAsStateWithLifecycle()
    val session = (state as? SessionState.SignedIn)?.session
    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.nav_settings), onBack = onBack)
        if (session != null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                Column(
                    modifier = Modifier.widthIn(max = 640.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 32.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    AccountSection(session)
                    HomeNetworkSection(viewModel)
                    PlaybackSection(session, viewModel)
                    OfflineSection(offline, mayKeep = LocalCapabilities.current.keepOffline, onDownloads = onDownloads)
                    if (LocalCapabilities.current.notifications) NotificationSection(notifications)
                    BackgroundSection()
                    LanguageSection(session, viewModel)
                    UpdateSection(updates)
                    AboutSection(session, onLicenses, onDiagnosis)
                    SignOut(viewModel)
                }
            }
        }
    }
}

@Composable
internal fun Section(title: String, content: @Composable ColumnScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            title,
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 4.dp).semantics { heading() },
        )
        Column(
            modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceContainer, MaterialTheme.shapes.large).padding(vertical = 8.dp),
            content = content,
        )
    }
}

@Composable
private fun Fact(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyLarge)
    }
}

@Composable
internal fun Explanation(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
}

@Composable
private fun AccountSection(session: Session) {
    val account by session.account.collectAsStateWithLifecycle()
    val address = session.connection.address
    Section(stringResource(R.string.settings_account)) {
        Fact(stringResource(R.string.settings_signed_in_as), account.username)
        Fact(stringResource(R.string.settings_server), address.display)
        Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(
                if (address.isHttps) KimaIcons.Lock else KimaIcons.Warning,
                contentDescription = null,
                tint = if (address.isHttps) KimaTokens.Success else KimaTokens.Warning,
                modifier = Modifier.size(16.dp),
            )
            Spacer(Modifier.width(8.dp))
            Text(
                stringResource(
                    when {
                        !address.isHttps -> R.string.settings_connection_plain
                        session.connection.pin != null -> R.string.settings_connection_pinned
                        else -> R.string.settings_connection_encrypted
                    },
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Fact(stringResource(R.string.link_device_name), account.keyName ?: session.credentials.deviceName)
    }
}

/**
 * On Android 17 a server on the home network needs the person's leave. When that is missing this says
 * so, and offers the system's question; when the system no longer asks, the app's page in the settings.
 */
@Composable
private fun HomeNetworkSection(viewModel: SettingsViewModel) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var kept by remember { mutableStateOf(false) }
    var looks by remember { mutableIntStateOf(0) }
    LifecycleResumeEffect(Unit) {
        looks++
        onPauseOrDispose {}
    }
    LaunchedEffect(looks) { kept = viewModel.keptFromHomeNetwork() }
    if (!kept) return
    Section(stringResource(R.string.settings_local_network)) {
        Explanation(stringResource(R.string.settings_local_network_body))
        SecondaryButton(
            stringResource(R.string.settings_local_network_allow),
            onClick = {
                scope.launch {
                    if (!viewModel.allowHomeNetwork()) context.open(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                    looks++
                }
            },
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
        )
    }
}

@Composable
internal fun qualityName(quality: Quality): String = stringResource(
    when (quality) {
        Quality.Original -> R.string.quality_original
        Quality.High -> R.string.quality_high
        Quality.Medium -> R.string.quality_medium
        Quality.Low -> R.string.quality_low
    },
)

@Composable
internal fun qualityHint(quality: Quality): String = when (quality) {
    Quality.Original -> stringResource(R.string.quality_original_hint)
    Quality.High -> "MP3 · 320 kbps"
    Quality.Medium -> "MP3 · 192 kbps"
    Quality.Low -> "MP3 · 128 kbps"
}

/** A setting with one value out of a few: the row shows the value, a tap opens the choices. */
@Composable
internal fun ChoiceRow(label: String, value: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodyLarge)
            Text(value, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Icon(KimaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
    }
}

internal data class Choice<T>(val value: T, val name: String, val hint: String? = null)

@Composable
internal fun <T> ChoiceDialog(title: String, choices: List<Choice<T>>, selected: T, onChoose: (T) -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(Modifier.selectableGroup().verticalScroll(rememberScrollState())) {
                choices.forEach { choice ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .selectable(selected = choice.value == selected, role = Role.RadioButton, onClick = {
                                onChoose(choice.value)
                                onDismiss()
                            })
                            .heightIn(min = 52.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(selected = choice.value == selected, onClick = null, modifier = Modifier.padding(end = 12.dp))
                        Column {
                            Text(choice.name, style = MaterialTheme.typography.bodyLarge)
                            if (choice.hint != null) Text(choice.hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

@Composable
internal fun SwitchRow(label: String, hint: String?, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().toggleable(value = checked, role = Role.Switch, onValueChange = onChange).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodyLarge)
            if (hint != null) Text(hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.width(12.dp))
        Switch(checked = checked, onCheckedChange = null)
    }
}

@Composable
private fun PlaybackSection(session: Session, viewModel: SettingsViewModel) {
    val account by session.account.collectAsStateWithLifecycle()
    val preferences by viewModel.preferences.collectAsStateWithLifecycle()
    // Until a choice is made on this device, the account's own setting on the server is followed.
    val onWifi = preferences.quality ?: Quality.fromWire(account.serverQuality)
    var asking by rememberSaveable { mutableStateOf<String?>(null) }
    val qualities = Quality.entries.map { Choice<Quality?>(it, qualityName(it), qualityHint(it)) }
    val wifiTitle = stringResource(R.string.settings_quality_wifi)
    val mobileTitle = stringResource(R.string.settings_quality_mobile)
    val sameAsWifi = stringResource(R.string.quality_same_as_wifi)
    val stepTitle = stringResource(R.string.settings_cast_volume_step)
    val steps = CastVolumeStep.choices.map { Choice(it, stringResource(R.string.settings_cast_volume_step_value, it)) }

    Section(stringResource(R.string.settings_playback)) {
        Text(stringResource(R.string.settings_streaming_quality), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
        ChoiceRow(wifiTitle, joined(qualityName(onWifi), qualityHint(onWifi)), onClick = { asking = WIFI })
        ChoiceRow(mobileTitle, preferences.qualityMobile?.let { joined(qualityName(it), qualityHint(it)) } ?: sameAsWifi, onClick = { asking = MOBILE })
        SwitchRow(stringResource(R.string.settings_levelling), stringResource(R.string.settings_levelling_hint), preferences.levelling, viewModel::setLevelling)
        if ("playbackPosition" in account.capabilities) {
            SwitchRow(stringResource(R.string.settings_follow_devices), stringResource(R.string.settings_follow_devices_hint), preferences.followDevices, viewModel::setFollowDevices)
        }
        // How far one press of a volume key moves a speaker's volume: only where the server can cast.
        if (account.supportsCast) {
            ChoiceRow(stepTitle, stringResource(R.string.settings_cast_volume_step_value, preferences.castVolumeStep), onClick = { asking = STEP })
        }
    }
    when (asking) {
        WIFI -> ChoiceDialog(wifiTitle, qualities, onWifi, onChoose = { it?.let(viewModel::setQuality) }, onDismiss = { asking = null })
        MOBILE -> ChoiceDialog(
            mobileTitle,
            listOf(Choice<Quality?>(null, sameAsWifi)) + qualities,
            preferences.qualityMobile,
            onChoose = viewModel::setQualityMobile,
            onDismiss = { asking = null },
        )
        STEP -> ChoiceDialog(stepTitle, steps, preferences.castVolumeStep, onChoose = viewModel::setCastVolumeStep, onDismiss = { asking = null })
    }
}

private const val WIFI = "wifi"
private const val MOBILE = "mobile"
private const val STEP = "step"

private fun Context.isUnrestricted(): Boolean =
    runCatching { getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName) }.getOrDefault(false)

private fun Context.open(action: String, withPackage: Boolean = true) {
    val intent = Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (withPackage) intent.data = Uri.fromParts("package", packageName, null)
    runCatching { startActivity(intent) }
}

/**
 * Phones that stop apps to save battery (the maintainer's Honor among them) can stop the music with them.
 * The app asks for nothing by itself: it explains, and opens the system's page where the person decides.
 */
@Composable
private fun BackgroundSection() {
    val context = LocalContext.current
    var unrestricted by remember { mutableStateOf(context.isUnrestricted()) }
    LifecycleResumeEffect(Unit) {
        unrestricted = context.isUnrestricted()
        onPauseOrDispose {}
    }
    Section(stringResource(R.string.settings_battery)) {
        if (unrestricted) {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(KimaIcons.Check, contentDescription = null, tint = KimaTokens.Success, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.settings_battery_ok), style = MaterialTheme.typography.bodyMedium)
            }
        } else {
            Explanation(stringResource(R.string.settings_battery_body))
            SecondaryButton(
                stringResource(R.string.settings_battery_open),
                onClick = { context.open(Settings.ACTION_APPLICATION_DETAILS_SETTINGS) },
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
        }
    }
}

@Composable
private fun LanguageSection(session: Session, viewModel: SettingsViewModel) {
    val context = LocalContext.current
    val account by session.account.collectAsStateWithLifecycle()
    var chosen by remember { mutableStateOf(AppLanguage.chosen(context)) }
    var asking by rememberSaveable { mutableStateOf(false) }
    val device = stringResource(R.string.settings_language_device)
    val title = stringResource(R.string.settings_language)
    Section(title) {
        ChoiceRow(title, AppLanguage.NAMES.firstOrNull { it.first == chosen }?.second ?: device, onClick = { asking = true })
        Explanation(stringResource(R.string.settings_language_account))
    }
    if (asking) {
        ChoiceDialog(
            title = title,
            choices = listOf(Choice<String?>(null, device)) + AppLanguage.NAMES.map { (code, name) -> Choice<String?>(code, name) },
            selected = chosen,
            onChoose = { language ->
                chosen = language
                if (language != null) viewModel.saveLanguage(language)
                AppLanguage.choose(context, language, account.language)
            },
            onDismiss = { asking = false },
        )
    }
}

@Composable
private fun AboutSection(session: Session, onLicenses: () -> Unit, onDiagnosis: () -> Unit) {
    val account by session.account.collectAsStateWithLifecycle()
    Section(stringResource(R.string.settings_about)) {
        Fact(stringResource(R.string.settings_app_version), "${BuildConfig.VERSION_NAME} (${BuildConfig.BUILD_STAMP})")
        if (account.serverVersion.isNotBlank()) Fact(stringResource(R.string.settings_server_version), account.serverVersion)
        Row(
            modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onLicenses).padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.settings_licenses), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            Icon(KimaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
        }
        Row(
            modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onDiagnosis).padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.settings_diagnosis), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            Icon(KimaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
        }
        val context = LocalContext.current
        val address = session.connection.address.display
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(role = Role.Button) { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, address.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.settings_open_web), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            Icon(KimaIcons.OpenInNew, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
        }
    }
}

@Composable
private fun SignOut(viewModel: SettingsViewModel) {
    val busy by viewModel.signingOut.collectAsStateWithLifecycle()
    var asking by remember { mutableStateOf(false) }
    PrimaryButton(stringResource(R.string.settings_sign_out), onClick = { asking = true }, busy = busy, danger = true, modifier = Modifier.fillMaxWidth())
    if (asking) {
        AlertDialog(
            onDismissRequest = { asking = false },
            title = { Text(stringResource(R.string.sign_out_title)) },
            text = { Text(stringResource(R.string.sign_out_body)) },
            confirmButton = {
                TextButton(onClick = {
                    asking = false
                    viewModel.signOut()
                }) { Text(stringResource(R.string.settings_sign_out), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { asking = false }) { Text(stringResource(R.string.action_cancel)) } },
        )
    }
}

/** The licences of what the app is built with, and their full texts, read from the app itself. */
@Composable
fun LicensesScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val text by produceState<String?>(initialValue = null) {
        value = withContext(Dispatchers.IO) {
            listOf("notices.txt", "apache-2.0.txt", "montserrat-ofl.txt").joinToString("\n\n\n") { name ->
                runCatching { context.assets.open(name).bufferedReader().use { it.readText().trim() } }.getOrDefault("")
            }
        }
    }
    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.settings_licenses), onBack = onBack)
        val loaded = text
        if (loaded == null) {
            LoadingBox()
        } else {
            SelectionContainer {
                Text(
                    loaded,
                    style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                )
            }
        }
    }
}
