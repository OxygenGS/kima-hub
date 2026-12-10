package io.github.oxygengs.kimahub.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.InviteInbox
import io.github.oxygengs.kimahub.ShortcutInbox
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import io.github.oxygengs.kimahub.ui.common.LocalNetworkGate
import io.github.oxygengs.kimahub.ui.common.LocalNetworkQuestion
import io.github.oxygengs.kimahub.ui.connect.ConnectScreen
import io.github.oxygengs.kimahub.ui.shell.MainShell
import javax.inject.Inject
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

@HiltViewModel
class RootViewModel @Inject constructor(
    sessions: SessionRepository,
    invites: InviteInbox,
    val localNetwork: LocalNetworkGate,
    shortcuts: ShortcutInbox = ShortcutInbox(),
) : ViewModel() {
    val state: StateFlow<SessionState> = sessions.state

    init {
        // A link to link this device means nothing while it is linked: it is dropped, not kept for later.
        viewModelScope.launch {
            combine(sessions.state, invites.invite) { state, invite -> state is SessionState.SignedIn && invite != null }
                .collect { stale -> if (stale) invites.take() }
        }
        // A shortcut of the app's icon on a device that is not linked leads to the page to link it, and
        // is not carried out later, when the device has been linked.
        viewModelScope.launch {
            combine(sessions.state, shortcuts.shortcut) { state, shortcut -> state is SessionState.SignedOut && shortcut != null }
                .collect { stale -> if (stale) shortcuts.take() }
        }
    }
}

/** Linked or not: the one decision above every screen. */
@Composable
fun KimaRoot(viewModel: RootViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LocalNetworkQuestion(viewModel.localNetwork)
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        when (val current = state) {
            // Reading the stored link takes a moment; the window's own dark background covers it.
            SessionState.Starting -> Unit
            is SessionState.SignedOut -> ConnectScreen()
            is SessionState.SignedIn -> MainShell(current.session)
        }
    }
}
