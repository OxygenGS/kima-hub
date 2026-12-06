package io.github.oxygengs.kimahub.ui.settings

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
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
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.BuildConfig
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.session.Session
import io.github.oxygengs.kimahub.core.session.SessionState
import io.github.oxygengs.kimahub.core.theme.KimaTokens
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.PrimaryButton
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun SettingsScreen(onBack: () -> Unit, onLicenses: () -> Unit, viewModel: SettingsViewModel = hiltViewModel()) {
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
                    PlaybackSection(session, viewModel)
                    BackgroundSection()
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) LanguageSection()
                    AboutSection(session, onLicenses)
                    SignOut(viewModel)
                }
            }
        }
    }
}

@Composable
private fun Section(title: String, content: @Composable ColumnScope.() -> Unit) {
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
private fun Explanation(text: String) {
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

@Composable
private fun PlaybackSection(session: Session, viewModel: SettingsViewModel) {
    val account by session.account.collectAsStateWithLifecycle()
    val preferences by viewModel.preferences.collectAsStateWithLifecycle()
    // Until a choice is made on this device, the account's own setting on the server is followed.
    val quality = preferences.quality ?: Quality.fromWire(account.serverQuality)
    Section(stringResource(R.string.settings_playback)) {
        Text(stringResource(R.string.settings_streaming_quality), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
        Column(Modifier.selectableGroup()) {
            Quality.entries.forEach { option ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .selectable(selected = option == quality, role = Role.RadioButton, onClick = { viewModel.setQuality(option) })
                        .heightIn(min = 52.dp)
                        .padding(horizontal = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RadioButton(selected = option == quality, onClick = null, modifier = Modifier.padding(horizontal = 8.dp))
                    Column {
                        Text(
                            stringResource(
                                when (option) {
                                    Quality.Original -> R.string.quality_original
                                    Quality.High -> R.string.quality_high
                                    Quality.Medium -> R.string.quality_medium
                                    Quality.Low -> R.string.quality_low
                                },
                            ),
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        Text(
                            when (option) {
                                Quality.Original -> stringResource(R.string.quality_original_hint)
                                Quality.High -> "MP3 · 320 kbps"
                                Quality.Medium -> "MP3 · 192 kbps"
                                Quality.Low -> "MP3 · 128 kbps"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .toggleable(value = preferences.levelling, role = Role.Switch, onValueChange = viewModel::setLevelling)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.settings_levelling), style = MaterialTheme.typography.bodyLarge)
                Text(stringResource(R.string.settings_levelling_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.width(12.dp))
            Switch(checked = preferences.levelling, onCheckedChange = null)
        }
    }
}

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
private fun LanguageSection() {
    val context = LocalContext.current
    Section(stringResource(R.string.settings_language)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(role = Role.Button) { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) context.open(Settings.ACTION_APP_LOCALE_SETTINGS) }
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.settings_language_hint), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
            Icon(KimaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
        }
    }
}

@Composable
private fun AboutSection(session: Session, onLicenses: () -> Unit) {
    val account by session.account.collectAsStateWithLifecycle()
    Section(stringResource(R.string.settings_about)) {
        Fact(stringResource(R.string.settings_app_version), BuildConfig.VERSION_NAME)
        if (account.serverVersion.isNotBlank()) Fact(stringResource(R.string.settings_server_version), account.serverVersion)
        Row(
            modifier = Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onLicenses).padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.settings_licenses), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            Icon(KimaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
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
