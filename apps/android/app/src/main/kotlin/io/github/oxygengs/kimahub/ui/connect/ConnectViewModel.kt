package io.github.oxygengs.kimahub.ui.connect

import android.content.Context
import androidx.annotation.StringRes
import androidx.core.content.edit
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.InviteInbox
import io.github.oxygengs.kimahub.ui.common.LocalNetworkGate
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.DeviceLinker
import io.github.oxygengs.kimahub.core.auth.LinkResult
import io.github.oxygengs.kimahub.core.auth.PasswordResult
import io.github.oxygengs.kimahub.core.auth.PasswordSignIn
import io.github.oxygengs.kimahub.core.net.AddressRules
import io.github.oxygengs.kimahub.core.net.AppContract
import io.github.oxygengs.kimahub.core.net.Compat
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.Exposure
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.LinkCode
import io.github.oxygengs.kimahub.core.net.LinkInvite
import io.github.oxygengs.kimahub.core.net.ProbeResult
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerCertificate
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.net.TypedAddress
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import javax.inject.Inject
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The address used last, so linking again after a removal does not start from an empty field. Not a secret. */
interface ConnectMemory {
    var lastServer: String?
}

class PreferencesConnectMemory(context: Context) : ConnectMemory {
    private val preferences = context.getSharedPreferences("connect", Context.MODE_PRIVATE)
    override var lastServer: String?
        get() = preferences.getString("lastServer", null)
        set(value) = preferences.edit { putString("lastServer", value) }
}

fun interface DeviceNameSource {
    fun name(): String
}

/** A sentence for the person, by resource, so it reads in their language. */
data class Message(@StringRes val text: Int, val arguments: List<String> = emptyList())

sealed interface ConnectStep {
    /** Typing or scanning the server's address. */
    data object Address : ConnectStep

    /** The server was found over `http`: say what that means before going on. */
    data class PlainHttp(val server: ProbeResult.Found, val exposure: Exposure) : ConnectStep

    /** The server's certificate is not one the system trusts: show it and ask. */
    data class Certificate(val address: ServerAddress, val certificate: ServerCertificate, val changed: Boolean) : ConnectStep

    /** Linking with a code. [pairingNumber] is set while the app waits for the approval. */
    data class Link(val server: ProbeResult.Found, val pairingNumber: String? = null) : ConnectStep

    data class Password(val server: ProbeResult.Found, val needsSecondFactor: Boolean = false) : ConnectStep
}

data class ConnectUi(
    val step: ConnectStep = ConnectStep.Address,
    val address: String = "",
    val code: String = "",
    val deviceName: String = "",
    /** Something is being asked of the server. */
    val busy: Boolean = false,
    val error: Message? = null,
    /** Why the person is here again, when the server ended the link. */
    val notice: Message? = null,
) {
    val waitingForApproval: Boolean get() = (step as? ConnectStep.Link)?.pairingNumber != null
}

/**
 * The first start, as one path: address, what the app found there, the person's decisions about `http`
 * and certificates, and then a key for this device, by code or by password. The password is passed
 * through to one call and kept nowhere, not even in this class.
 */
@HiltViewModel
class ConnectViewModel @Inject constructor(
    private val probe: ServerProbe,
    private val connections: ConnectionFactory,
    private val linker: DeviceLinker,
    private val passwords: PasswordSignIn,
    private val sessions: SessionRepository,
    private val memory: ConnectMemory,
    private val invites: InviteInbox,
    private val localNetwork: LocalNetworkGate,
    deviceNames: DeviceNameSource,
) : ViewModel() {
    private val defaultDeviceName = deviceNames.name().take(MAX_DEVICE_NAME)

    private fun fresh(state: SessionState) = ConnectUi(
        address = memory.lastServer.orEmpty(),
        deviceName = defaultDeviceName,
        notice = Message(R.string.link_revoked_notice).takeIf { (state as? SessionState.SignedOut)?.why == SessionState.Reason.Revoked },
    )

    private val ui = MutableStateFlow(fresh(sessions.state.value))
    val state: StateFlow<ConnectUi> = ui.asStateFlow()

    private var work: Job? = null

    /** A code that came with the address (a scanned QR code) is used as soon as the server is found. */
    private var linkWhenFound = false

    init {
        // This screen comes back when a link ends, and then starts clean: no old code, no old step.
        viewModelScope.launch {
            sessions.state.drop(1).filterIsInstance<SessionState.SignedOut>().collect { state ->
                cancelWork()
                linkWhenFound = false
                ui.value = fresh(state)
            }
        }
        viewModelScope.launch {
            invites.invite.filterNotNull().collect { invites.take()?.let { invite -> open(invite, startLinking = false) } }
        }
    }

    fun onAddressChange(text: String) = ui.update { it.copy(address = text, error = null) }

    fun onCodeChange(text: String) = ui.update { it.copy(code = LinkCode.typed(text), error = null) }

    fun onDeviceNameChange(text: String) = ui.update { it.copy(deviceName = text.take(MAX_DEVICE_NAME)) }

    /** What the camera read. Returns false when it is not a Kima link code, so the scanner can keep looking. */
    fun onScanned(text: String): Boolean {
        val invite = LinkInvite.parse(text) ?: return false
        open(invite, startLinking = true)
        return true
    }

    /**
     * An address and a code in one. From the camera the person just pointed at their own screen, linking
     * starts by itself. From a link that opened the app it does not: the address is shown first, because
     * any web page can offer such a link.
     */
    private fun open(invite: LinkInvite, startLinking: Boolean) {
        cancelWork()
        linkWhenFound = startLinking
        ui.update { it.copy(step = ConnectStep.Address, address = invite.server, code = invite.code, error = null) }
        submitAddress(keepIntent = true)
    }

    fun submitAddress() = submitAddress(keepIntent = false)

    private fun submitAddress(keepIntent: Boolean) {
        if (!keepIntent) linkWhenFound = false
        when (val typed = AddressRules.read(ui.value.address)) {
            is TypedAddress.Invalid -> ui.update {
                it.copy(
                    error = Message(
                        when (typed.reason) {
                            TypedAddress.Reason.Empty -> R.string.error_address_empty
                            TypedAddress.Reason.NotAnAddress -> R.string.error_address_invalid
                            TypedAddress.Reason.UnsupportedScheme -> R.string.error_address_scheme
                            TypedAddress.Reason.HasCredentials -> R.string.error_address_credentials
                        },
                    ),
                )
            }
            is TypedAddress.Candidates -> look {
                // On Android 17 a server on the home network is out of reach until the person allows it.
                localNetwork.open(typed.addresses.first().host, byRequest = true)
                probe.find(typed.addresses)
            }
        }
    }

    private fun look(search: suspend () -> ProbeResult) {
        cancelWork()
        ui.update { it.copy(busy = true, error = null) }
        work = viewModelScope.launch {
            // Each outcome ends the "busy" state in the same step that shows its result, so no half state is seen.
            when (val result = search()) {
                is ProbeResult.Found -> found(result)
                is ProbeResult.Untrusted -> {
                    val certificate = result.certificate
                    if (certificate == null) {
                        fail(Message(R.string.cert_unreadable))
                    } else {
                        ui.update { it.copy(step = ConnectStep.Certificate(result.address, certificate, result.changed), busy = false) }
                    }
                }
                is ProbeResult.Incompatible -> fail(incompatible(result.why))
                is ProbeResult.Unreachable -> fail(Message(if (keptFromHomeNetwork()) R.string.error_local_network else R.string.error_unreachable))
            }
        }
    }

    /** The address just tried is on the home network, and Android does not let the app go there. */
    private suspend fun keptFromHomeNetwork(): Boolean {
        val typed = AddressRules.read(ui.value.address) as? TypedAddress.Candidates ?: return false
        return localNetwork.keptFrom(typed.addresses.first().host)
    }

    private fun found(server: ProbeResult.Found) {
        when (val exposure = AddressRules.exposure(server.address)) {
            Exposure.Encrypted -> toLink(server)
            else -> ui.update { it.copy(step = ConnectStep.PlainHttp(server, exposure), busy = false) }
        }
    }

    /** The person read what `http` means for this address and goes on. */
    fun acceptPlainHttp() {
        (ui.value.step as? ConnectStep.PlainHttp)?.let { toLink(it.server) }
    }

    /** The person compared the fingerprint and trusts this certificate, for this server only. */
    fun trustCertificate() {
        val step = ui.value.step as? ConnectStep.Certificate ?: return
        look { probe.check(step.address, pin = step.certificate.sha256) }
    }

    private fun toLink(server: ProbeResult.Found) {
        memory.lastServer = server.address.display
        ui.update { it.copy(step = ConnectStep.Link(server), address = server.address.display, busy = false, error = null) }
        if (linkWhenFound) {
            linkWhenFound = false
            startLink()
        }
    }

    fun startLink() {
        val step = ui.value.step as? ConnectStep.Link ?: return
        if (step.pairingNumber != null) return
        val code = LinkCode.clean(ui.value.code) ?: return
        val deviceName = deviceName()
        val pairingNumber = linker.newPairingNumber()
        cancelWork()
        ui.update { it.copy(step = step.copy(pairingNumber = pairingNumber), error = null) }
        work = viewModelScope.launch {
            val result = linker.link(connections.open(step.server.address, step.server.pin), code, deviceName, pairingNumber)
            if (result is LinkResult.Linked) {
                adopt(result.credentials, step.server)
                return@launch
            }
            // A code that was refused is of no further use: the field is emptied for a new one.
            val spent = result is LinkResult.Denied || result is LinkResult.CodeSpent || result is LinkResult.Busy
            ui.update {
                it.copy(
                    step = step.copy(pairingNumber = null),
                    code = if (spent) "" else it.code,
                    error = when (result) {
                        LinkResult.WrongCode -> Message(R.string.link_wrong_code)
                        LinkResult.Denied -> Message(R.string.link_denied)
                        LinkResult.CodeSpent -> Message(R.string.link_code_spent)
                        LinkResult.Busy -> Message(R.string.link_busy)
                        LinkResult.NoAnswer -> Message(R.string.link_no_answer)
                        is LinkResult.Failed -> failure(result.failure)
                        is LinkResult.Linked -> null
                    },
                )
            }
        }
    }

    /** Stops waiting for the approval. The server is told by the request being dropped. */
    fun cancelLink() {
        val step = ui.value.step as? ConnectStep.Link ?: return
        cancelWork()
        ui.update { it.copy(step = step.copy(pairingNumber = null)) }
    }

    fun usePassword() {
        val server = serverInUse() ?: return
        cancelWork()
        ui.update { it.copy(step = ConnectStep.Password(server), error = null) }
    }

    fun useCode() {
        val server = serverInUse() ?: return
        cancelWork()
        ui.update { it.copy(step = ConnectStep.Link(server), error = null) }
    }

    /** [password] and [secondFactor] are used for this one call and are not kept. */
    fun signIn(username: String, password: String, secondFactor: String?) {
        val step = ui.value.step as? ConnectStep.Password ?: return
        if (ui.value.busy || username.isBlank() || password.isEmpty()) return
        val deviceName = deviceName()
        ui.update { it.copy(busy = true, error = null) }
        work = viewModelScope.launch {
            val result = passwords.signIn(connections.open(step.server.address, step.server.pin), username, password, secondFactor.takeIf { step.needsSecondFactor }, deviceName)
            if (result is PasswordResult.SignedIn) {
                adopt(result.credentials, step.server)
                return@launch
            }
            ui.update {
                it.copy(
                    busy = false,
                    step = if (result is PasswordResult.NeedsSecondFactor) step.copy(needsSecondFactor = true) else it.step,
                    error = when (result) {
                        PasswordResult.NeedsSecondFactor -> null
                        PasswordResult.WrongPassword -> Message(R.string.password_wrong)
                        PasswordResult.WrongSecondFactor -> Message(R.string.password_wrong_factor)
                        PasswordResult.TooManyAttempts -> Message(R.string.password_too_many)
                        is PasswordResult.Failed -> failure(result.failure)
                        is PasswordResult.SignedIn -> null
                    },
                )
            }
        }
    }

    /** One step back. False when there is nothing to go back to, and the system should handle it. */
    fun back(): Boolean {
        if (ui.value.step == ConnectStep.Address && !ui.value.busy) return false
        cancelWork()
        linkWhenFound = false
        ui.update { it.copy(step = ConnectStep.Address, busy = false, error = null) }
        return true
    }

    /**
     * Takes the new key into use. When the phone cannot store it safely the link is undone on the server
     * as well, so no key is left behind that nothing holds.
     */
    private suspend fun adopt(credentials: Credentials, server: ProbeResult.Found) {
        try {
            sessions.adopt(credentials)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            attempt { connections.open(server.address, server.pin, key = { credentials.apiKey }).api.removeCurrentKey() }
            ui.update {
                val step = it.step
                it.copy(busy = false, step = if (step is ConnectStep.Link) step.copy(pairingNumber = null) else step, error = Message(R.string.link_store_failed))
            }
        }
    }

    private fun serverInUse(): ProbeResult.Found? = when (val step = ui.value.step) {
        is ConnectStep.Link -> step.server
        is ConnectStep.Password -> step.server
        else -> null
    }

    private fun deviceName() = ui.value.deviceName.trim().ifEmpty { "Android" }

    private fun fail(message: Message) = ui.update { it.copy(step = ConnectStep.Address, busy = false, error = message) }

    private fun cancelWork() {
        work?.cancel()
        work = null
        ui.update { it.copy(busy = false) }
    }

    companion object {
        const val MAX_DEVICE_NAME = 60

        fun incompatible(why: Compat): Message = when (why) {
            is Compat.ServerTooOld -> why.serverVersion
                ?.let { Message(R.string.error_server_too_old_version, listOf(it, AppContract.FIRST_SERVER_VERSION)) }
                ?: Message(R.string.error_server_too_old, listOf(AppContract.FIRST_SERVER_VERSION))
            Compat.AppTooOld -> Message(R.string.error_app_too_old)
            Compat.NotKimaHub, Compat.Works -> Message(R.string.error_not_kima)
        }

        fun failure(failure: Failure): Message = when (failure) {
            is Failure.Unreachable -> Message(R.string.error_unreachable)
            is Failure.Untrusted -> Message(R.string.cert_unreadable)
            is Failure.BadAnswer -> Message(R.string.error_unexpected_answer)
            is Failure.Http -> failure.message?.takeIf { it.isNotBlank() }?.let { Message(R.string.server_said, listOf(it)) } ?: Message(R.string.error_unexpected_answer)
        }
    }
}
