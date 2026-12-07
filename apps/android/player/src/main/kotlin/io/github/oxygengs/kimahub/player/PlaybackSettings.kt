package io.github.oxygengs.kimahub.player

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import io.github.oxygengs.kimahub.core.model.Quality
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

data class PlaybackPreferences(
    /** On Wi-Fi. Null until the person chose: the account's own setting on the server is followed. */
    val quality: Quality? = null,
    /** On mobile data and other connections that are paid by use. Null: the same as on Wi-Fi. */
    val qualityMobile: Quality? = null,
    /** Off unless switched on, as in the web app. */
    val levelling: Boolean = false,
    /** The queue and the place in it are shared with the account's other devices. */
    val followDevices: Boolean = true,
) {
    /** The choice for the connection the device is on; null when the account's setting decides. */
    fun qualityOn(metered: Boolean): Quality? = if (metered) qualityMobile ?: quality else quality
}

/** The choices about playback that belong to this device. */
class PlaybackSettings(private val store: DataStore<Preferences>, scope: CoroutineScope) {
    val preferences: StateFlow<PlaybackPreferences> = store.data
        .map {
            PlaybackPreferences(
                quality = it[QUALITY]?.let(Quality::fromWire),
                qualityMobile = it[QUALITY_MOBILE]?.let(Quality::fromWire),
                levelling = it[LEVELLING] ?: false,
                followDevices = it[FOLLOW_DEVICES] ?: true,
            )
        }
        .stateIn(scope, SharingStarted.Eagerly, PlaybackPreferences())

    suspend fun setQuality(quality: Quality) {
        store.edit { it[QUALITY] = quality.wire }
    }

    /** Null: the same as on Wi-Fi. */
    suspend fun setQualityMobile(quality: Quality?) {
        store.edit { if (quality == null) it.remove(QUALITY_MOBILE) else it[QUALITY_MOBILE] = quality.wire }
    }

    suspend fun setFollowDevices(on: Boolean) {
        store.edit { it[FOLLOW_DEVICES] = on }
    }

    suspend fun setLevelling(on: Boolean) {
        store.edit { it[LEVELLING] = on }
    }

    suspend fun clear() {
        store.edit { it.clear() }
    }

    private companion object {
        val QUALITY = stringPreferencesKey("quality")
        val QUALITY_MOBILE = stringPreferencesKey("qualityMobile")
        val LEVELLING = booleanPreferencesKey("levelling")
        val FOLLOW_DEVICES = booleanPreferencesKey("followDevices")
    }
}
