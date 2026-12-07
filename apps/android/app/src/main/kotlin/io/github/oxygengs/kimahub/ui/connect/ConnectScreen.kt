package io.github.oxygengs.kimahub.ui.connect

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.net.Exposure
import io.github.oxygengs.kimahub.core.net.LinkCode
import io.github.oxygengs.kimahub.core.net.ProbeResult
import io.github.oxygengs.kimahub.core.net.ServerCertificate
import io.github.oxygengs.kimahub.core.theme.KimaTokens
import io.github.oxygengs.kimahub.ui.common.ErrorText
import io.github.oxygengs.kimahub.ui.common.NoticeBar
import io.github.oxygengs.kimahub.ui.common.PrimaryButton
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.text
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import java.text.DateFormat
import java.util.Date

@Composable
fun ConnectScreen(viewModel: ConnectViewModel = hiltViewModel()) {
    val ui by viewModel.state.collectAsStateWithLifecycle()
    var scanning by rememberSaveable { mutableStateOf(false) }

    BackHandler(enabled = scanning || ui.step != ConnectStep.Address || ui.busy) {
        if (scanning) scanning = false else viewModel.back()
    }

    if (scanning) {
        ScanScreen(
            onScanned = { text -> viewModel.onScanned(text).also { accepted -> if (accepted) scanning = false } },
            onClose = { scanning = false },
        )
        return
    }

    ConnectFrame {
        when (val step = ui.step) {
            ConnectStep.Address -> AddressStep(ui, viewModel, onScan = { scanning = true })
            is ConnectStep.PlainHttp -> PlainHttpStep(step, onContinue = viewModel::acceptPlainHttp, onBack = { viewModel.back() })
            is ConnectStep.Certificate -> CertificateStep(step.address.display, step.certificate, step.changed, ui.busy, onTrust = viewModel::trustCertificate, onBack = { viewModel.back() })
            is ConnectStep.Link -> LinkStep(ui, step, viewModel)
            is ConnectStep.Password -> PasswordStep(ui, step, viewModel)
        }
    }
}

/** One calm column, centred and not wider than is pleasant to read, on a phone and on an unfolded one. */
@Composable
private fun ConnectFrame(content: @Composable ColumnScope.() -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .imePadding(),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 480.dp)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            content = content,
        )
    }
}

@Composable
private fun Heading(text: String) {
    Text(text, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.semantics { heading() })
}

@Composable
private fun Body(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun AddressStep(ui: ConnectUi, viewModel: ConnectViewModel, onScan: () -> Unit) {
    Image(painterResource(R.drawable.kima_logo), contentDescription = null, modifier = Modifier.size(72.dp))
    Heading(stringResource(R.string.connect_title))
    ui.notice?.let { NoticeBar(it.text(), Modifier.fillMaxWidth()) }
    Body(stringResource(R.string.connect_intro))
    OutlinedTextField(
        value = ui.address,
        onValueChange = viewModel::onAddressChange,
        label = { Text(stringResource(R.string.connect_server_address)) },
        placeholder = { Text(stringResource(R.string.connect_address_example)) },
        singleLine = true,
        enabled = !ui.busy,
        isError = ui.error != null,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, autoCorrectEnabled = false),
        keyboardActions = KeyboardActions(onGo = { viewModel.submitAddress() }),
        modifier = Modifier.fillMaxWidth(),
    )
    ui.error?.let { ErrorText(it.text()) }
    PrimaryButton(
        text = stringResource(if (ui.busy) R.string.connect_checking else R.string.action_continue),
        onClick = viewModel::submitAddress,
        busy = ui.busy,
        modifier = Modifier.fillMaxWidth(),
    )
    SecondaryButton(stringResource(R.string.connect_scan_qr), onScan, enabled = !ui.busy, icon = KimaIcons.QrCode, modifier = Modifier.fillMaxWidth())
}

@Composable
private fun PlainHttpStep(step: ConnectStep.PlainHttp, onContinue: () -> Unit, onBack: () -> Unit) {
    val onInternet = step.exposure == Exposure.PlainOnInternet
    Icon(KimaIcons.Warning, contentDescription = null, tint = if (onInternet) KimaTokens.Danger else KimaTokens.Warning, modifier = Modifier.size(40.dp))
    Heading(stringResource(R.string.http_title))
    Body(stringResource(if (onInternet) R.string.http_internet_body else R.string.http_home_body, step.server.address.display))
    PrimaryButton(stringResource(R.string.http_continue), onContinue, danger = onInternet, modifier = Modifier.fillMaxWidth())
    SecondaryButton(stringResource(R.string.action_back), onBack, modifier = Modifier.fillMaxWidth())
}

/** What the person compares before trusting a certificate of their own. Also used when it changes later. */
@Composable
fun CertificateDetails(certificate: ServerCertificate, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceContainer, MaterialTheme.shapes.medium).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(stringResource(R.string.cert_fingerprint), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(certificate.fingerprint, style = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace, lineHeight = 22.sp))
        if (certificate.names.isNotEmpty()) {
            Text(
                stringResource(R.string.cert_names, certificate.names.joinToString(", ")),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        val until = remember(certificate.validUntilMillis) { DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(certificate.validUntilMillis)) }
        Text(stringResource(R.string.cert_valid_until, until), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun CertificateStep(address: String, certificate: ServerCertificate, changed: Boolean, busy: Boolean, onTrust: () -> Unit, onBack: () -> Unit) {
    Icon(KimaIcons.Lock, contentDescription = null, tint = KimaTokens.Warning, modifier = Modifier.size(40.dp))
    Heading(stringResource(R.string.cert_title))
    Body(stringResource(if (changed) R.string.cert_changed_body else R.string.cert_body, address))
    CertificateDetails(certificate)
    PrimaryButton(stringResource(R.string.cert_trust), onTrust, busy = busy, modifier = Modifier.fillMaxWidth())
    SecondaryButton(stringResource(R.string.action_cancel), onBack, modifier = Modifier.fillMaxWidth())
}

/** Which server this is about, and a way to another one. */
@Composable
private fun ServerLine(server: ProbeResult.Found, onOther: () -> Unit, enabled: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Icon(
            if (server.address.isHttps) KimaIcons.Lock else KimaIcons.Warning,
            contentDescription = stringResource(if (server.address.isHttps) R.string.settings_connection_encrypted else R.string.settings_connection_plain),
            tint = if (server.address.isHttps) KimaTokens.Success else KimaTokens.Warning,
            modifier = Modifier.size(18.dp),
        )
        Spacer(Modifier.width(8.dp))
        Text(
            server.address.display,
            style = MaterialTheme.typography.bodyMedium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        TextButton(onClick = onOther, enabled = enabled) { Text(stringResource(R.string.link_other_server)) }
    }
}

@Composable
private fun LinkStep(ui: ConnectUi, step: ConnectStep.Link, viewModel: ConnectViewModel) {
    Heading(stringResource(R.string.link_title))
    ServerLine(step.server, onOther = { viewModel.back() }, enabled = true)

    val pairingNumber = step.pairingNumber
    if (pairingNumber != null) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surfaceContainer, MaterialTheme.shapes.large)
                .padding(24.dp)
                .semantics { liveRegion = LiveRegionMode.Polite },
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            CircularProgressIndicator(modifier = Modifier.size(28.dp), strokeWidth = 3.dp)
            Text(stringResource(R.string.link_waiting_for_approval), style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
            Text(
                pairingNumber,
                style = MaterialTheme.typography.displaySmall.copy(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, letterSpacing = 6.sp),
                color = MaterialTheme.colorScheme.primary,
            )
            Text(
                stringResource(R.string.link_pairing_number, pairingNumber),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
        SecondaryButton(stringResource(R.string.action_cancel), viewModel::cancelLink, modifier = Modifier.fillMaxWidth())
        return
    }

    Body(stringResource(R.string.link_intro))
    OutlinedTextField(
        value = ui.code,
        onValueChange = viewModel::onCodeChange,
        label = { Text(stringResource(R.string.link_code)) },
        singleLine = true,
        isError = ui.error != null,
        textStyle = MaterialTheme.typography.headlineSmall.copy(fontFamily = FontFamily.Monospace, letterSpacing = 6.sp),
        keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.Characters,
            keyboardType = KeyboardType.Ascii,
            imeAction = ImeAction.Go,
            autoCorrectEnabled = false,
        ),
        keyboardActions = KeyboardActions(onGo = { viewModel.startLink() }),
        modifier = Modifier.fillMaxWidth(),
    )
    DeviceNameField(ui.deviceName, viewModel::onDeviceNameChange)
    ui.error?.let { ErrorText(it.text()) }
    PrimaryButton(stringResource(R.string.link_start), viewModel::startLink, enabled = ui.code.length == LinkCode.LENGTH, modifier = Modifier.fillMaxWidth())
    TextButton(onClick = viewModel::usePassword, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.link_use_password)) }
}

@Composable
private fun DeviceNameField(name: String, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = name,
        onValueChange = onChange,
        label = { Text(stringResource(R.string.link_device_name)) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun PasswordStep(ui: ConnectUi, step: ConnectStep.Password, viewModel: ConnectViewModel) {
    // Held only while this step is on screen, and never saved with the screen's state.
    var username by rememberSaveable { mutableStateOf("") }
    val password = remember { TextFieldState() }
    var secondFactor by remember { mutableStateOf("") }
    val submit = { viewModel.signIn(username, password.text.toString(), secondFactor) }

    Heading(stringResource(R.string.action_sign_in))
    ServerLine(step.server, onOther = { viewModel.back() }, enabled = !ui.busy)
    Body(stringResource(R.string.password_intro))
    OutlinedTextField(
        value = username,
        onValueChange = { username = it },
        label = { Text(stringResource(R.string.field_username)) },
        singleLine = true,
        enabled = !ui.busy,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next, autoCorrectEnabled = false),
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedSecureTextField(
        state = password,
        label = { Text(stringResource(R.string.field_password)) },
        enabled = !ui.busy,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = if (step.needsSecondFactor) ImeAction.Next else ImeAction.Go, autoCorrectEnabled = false),
        onKeyboardAction = { performDefault -> if (step.needsSecondFactor) performDefault() else submit() },
        modifier = Modifier.fillMaxWidth(),
    )
    if (step.needsSecondFactor) {
        OutlinedTextField(
            value = secondFactor,
            onValueChange = { secondFactor = it },
            label = { Text(stringResource(R.string.password_second_factor)) },
            supportingText = { Text(stringResource(R.string.password_second_factor_hint)) },
            singleLine = true,
            enabled = !ui.busy,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Go, autoCorrectEnabled = false),
            keyboardActions = KeyboardActions(onGo = { submit() }),
            modifier = Modifier.fillMaxWidth(),
        )
    }
    DeviceNameField(ui.deviceName, viewModel::onDeviceNameChange)
    ui.error?.let { ErrorText(it.text()) }
    PrimaryButton(
        stringResource(R.string.action_sign_in),
        onClick = { submit() },
        enabled = username.isNotBlank() && password.text.isNotEmpty() && (!step.needsSecondFactor || secondFactor.isNotBlank()),
        busy = ui.busy,
        modifier = Modifier.fillMaxWidth(),
    )
    TextButton(onClick = viewModel::useCode, enabled = !ui.busy, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.link_use_code)) }
    Spacer(Modifier.height(8.dp))
}
