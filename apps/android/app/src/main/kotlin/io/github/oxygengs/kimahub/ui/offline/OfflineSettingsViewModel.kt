package io.github.oxygengs.kimahub.ui.offline

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.core.di.AppScope
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineSettings
import javax.inject.Inject
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** The choices about downloads on this device, and how much room the downloads take. */
@HiltViewModel
class OfflineSettingsViewModel @Inject constructor(
    private val settings: OfflineSettings,
    private val offline: Offline,
    @AppScope private val appScope: CoroutineScope,
) : ViewModel() {
    val wifiOnly: StateFlow<Boolean> = settings.wifiOnly
    val limitBytes: StateFlow<Long?> = settings.limitBytes
    val quality: StateFlow<Quality> = settings.quality
    val usedBytes: StateFlow<Long> = offline.bytesUsed.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    fun setWifiOnly(on: Boolean) {
        viewModelScope.launch { settings.setWifiOnly(on) }
    }

    /** Null for no limit. */
    fun setLimitBytes(bytes: Long?) {
        viewModelScope.launch { settings.setLimitBytes(bytes) }
    }

    fun setQuality(quality: Quality) {
        viewModelScope.launch { settings.setQuality(quality) }
    }

    /** Takes every download off the device. It runs to its end also when the page is left meanwhile. */
    fun removeAll() {
        appScope.launch { offline.groups.first().forEach { offline.remove(it.key) } }
    }

    companion object {
        private const val GB = 1024L * 1024 * 1024

        /** The limits that are offered, in whole gigabytes. */
        val LIMITS_GB = listOf(1, 5, 10, 25, 50)

        fun bytesOf(gigabytes: Int): Long = gigabytes * GB

        /** The number of whole gigabytes [bytes] is, or null when it is not a whole number of them. */
        fun gigabytesOf(bytes: Long): Int? = (bytes / GB).toInt().takeIf { bytes % GB == 0L }
    }
}
