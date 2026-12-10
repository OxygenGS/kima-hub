package io.github.oxygengs.kimahub.ui.shell

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.AppShortcut
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.ShortcutInbox
import io.github.oxygengs.kimahub.core.net.Compat
import io.github.oxygengs.kimahub.core.net.ProbeResult
import io.github.oxygengs.kimahub.core.net.ServerCertificate
import io.github.oxygengs.kimahub.core.net.ServerProbe
import io.github.oxygengs.kimahub.core.session.Session
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.ui.common.LocalNetworkGate
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.connect.ConnectViewModel
import io.github.oxygengs.kimahub.ui.connect.Message
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Something about the server the person should know while using the app. */
sealed interface ShellNotice {
    /** The app and the server no longer fit together: one of them needs an update. */
    data class Incompatible(val message: Message) : ShellNotice

    /**
     * The certificate the person accepted for this server has been replaced. They can look at the new
     * one and accept it; until then nothing is sent to the server.
     */
    data class CertificateChanged(val certificate: ServerCertificate) : ShellNotice

    /** A server with an ordinary certificate shows one that is not trusted: most likely this network, not the server. */
    data object NotTrustedHere : ShellNotice
}

/**
 * Looks at the linked server when the app comes on screen: is it still a server this app can work with,
 * and is its certificate still the one that was accepted. Being unreachable is not news here; the pages
 * themselves say so and show what was saved.
 */
@HiltViewModel
class ShellViewModel @Inject constructor(
    private val sessions: SessionRepository,
    private val probe: ServerProbe,
    private val localNetwork: LocalNetworkGate,
    notices: Notices,
    private val shortcuts: ShortcutInbox = ShortcutInbox(),
) : ViewModel() {
    /** A shortcut of the app's icon opened the app, and waits to be carried out. */
    val shortcut: StateFlow<AppShortcut?> = shortcuts.shortcut

    /** Hands out the shortcut once. */
    fun takeShortcut(): AppShortcut? = shortcuts.take()

    /** Short messages from wherever something was just done, for the bottom of the screen. */
    val messages: SharedFlow<Message> = notices.messages

    private val mutableNotice = MutableStateFlow<ShellNotice?>(null)
    val notice: StateFlow<ShellNotice?> = mutableNotice.asStateFlow()

    private var checked: Session? = null
    private var checkedAt = 0L

    fun check(now: Long = System.currentTimeMillis()) {
        val session = sessions.current ?: return
        if (session === checked && now - checkedAt in 0 until CHECK_EVERY_MILLIS) return
        if (session !== checked) mutableNotice.value = null
        checked = session
        checkedAt = now
        viewModelScope.launch {
            // On Android 17 a server on the home network is out of reach until the person allows it.
            localNetwork.open(session.connection.address.host, byRequest = false)
            val result = probe.check(session.connection.address, session.connection.pin)
            if (sessions.current !== session) return@launch
            mutableNotice.value = when (result) {
                is ProbeResult.Found -> null
                // A page that is not Kima at all is usually a Wi-Fi sign-in page in the way: not worth an alarm.
                is ProbeResult.Incompatible -> if (result.why == Compat.NotKimaHub) null else ShellNotice.Incompatible(ConnectViewModel.incompatible(result.why))
                is ProbeResult.Untrusted -> {
                    val certificate = result.certificate
                    if (result.changed && certificate != null) ShellNotice.CertificateChanged(certificate) else ShellNotice.NotTrustedHere
                }
                is ProbeResult.Unreachable -> mutableNotice.value
            }
        }
    }

    /** The person compared the new certificate with their server's and accepts it. */
    fun trust(certificate: ServerCertificate) {
        viewModelScope.launch {
            runCatching { sessions.acceptCertificate(certificate.sha256) }
            mutableNotice.value = null
            checked = null
            check()
        }
    }

    private companion object {
        const val CHECK_EVERY_MILLIS = 10 * 60_000L
    }
}
