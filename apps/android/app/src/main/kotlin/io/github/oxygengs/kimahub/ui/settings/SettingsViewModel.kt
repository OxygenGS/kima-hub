package io.github.oxygengs.kimahub.ui.settings

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.di.AppScope
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.player.PlaybackLog
import io.github.oxygengs.kimahub.player.PlaybackPreferences
import io.github.oxygengs.kimahub.player.PlaybackSettings
import io.github.oxygengs.kimahub.player.PlayerConnection
import io.github.oxygengs.kimahub.ui.common.LocalNetworkGate
import io.github.oxygengs.kimahub.ui.common.Notices
import javax.inject.Inject
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val sessions: SessionRepository,
    private val settings: PlaybackSettings,
    private val listening: Listening,
    private val player: PlayerConnection,
    private val playbackLog: PlaybackLog,
    private val notices: Notices,
    private val localNetwork: LocalNetworkGate,
    @AppScope private val appScope: CoroutineScope,
) : ViewModel() {
    val session: StateFlow<SessionState> = sessions.state
    val preferences: StateFlow<PlaybackPreferences> = settings.preferences

    private val mutableSigningOut = MutableStateFlow(false)
    val signingOut: StateFlow<Boolean> = mutableSigningOut.asStateFlow()

    fun setQuality(quality: Quality) {
        viewModelScope.launch { settings.setQuality(quality) }
    }

    /** Null: the same as on Wi-Fi. */
    fun setQualityMobile(quality: Quality?) {
        viewModelScope.launch { settings.setQualityMobile(quality) }
    }

    fun setFollowDevices(on: Boolean) {
        viewModelScope.launch { settings.setFollowDevices(on) }
    }

    /**
     * A language chosen on this device goes to the account too, so that Kima on the web speaks it as
     * well. It is sent when it can be; the choice on this device does not wait for it.
     */
    fun saveLanguage(language: String) {
        appScope.launch { listening.setLanguage(language) }
    }

    /** Where the device and its player stand and what the player did lately: see [diagnosis]. */
    fun diagnosis(context: Context): String =
        diagnosis(context, (sessions.state.value as? SessionState.SignedIn)?.session, settings.preferences.value, player.state.value, playbackLog.text())

    fun copied() = notices.tell(R.string.notice_copied)

    /** True when the linked server is on the home network and Android does not let the app go there. */
    suspend fun keptFromHomeNetwork(): Boolean {
        val host = sessions.current?.connection?.address?.host ?: return false
        return localNetwork.keptFrom(host)
    }

    /** Puts the system's question. False when it was refused, or when Android no longer shows it. */
    suspend fun allowHomeNetwork(): Boolean = localNetwork.ask?.invoke() ?: false

    fun setLevelling(on: Boolean) {
        viewModelScope.launch { settings.setLevelling(on) }
    }

    fun setCastVolumeStep(step: Int) {
        viewModelScope.launch { settings.setCastVolumeStep(step) }
    }

    /**
     * Removes this device's key from the account and everything saved here. It runs to its end even
     * though this screen disappears the moment the link is gone.
     */
    fun signOut() {
        if (mutableSigningOut.value) return
        mutableSigningOut.value = true
        appScope.launch {
            try {
                sessions.signOut()
            } finally {
                mutableSigningOut.value = false
            }
        }
    }
}
