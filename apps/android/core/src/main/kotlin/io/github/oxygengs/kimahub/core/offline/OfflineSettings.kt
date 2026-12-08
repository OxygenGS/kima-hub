package io.github.oxygengs.kimahub.core.offline

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import io.github.oxygengs.kimahub.core.model.Quality
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

data class OfflinePreferences(
    /** Download only on connections that are not paid by use. */
    val wifiOnly: Boolean = true,
    /** The most all downloads together may take; null for no limit. */
    val limitBytes: Long? = OfflineSettings.DEFAULT_LIMIT_BYTES,
    /** The quality new downloads are fetched at. */
    val quality: Quality = Quality.Original,
)

/**
 * The choices about downloads that belong to this device. They stay when the device is unlinked: they
 * say nothing about an account.
 *
 * The quality applies to downloads that start from now on. A track that is already on the device, or
 * already waiting, keeps the quality it was saved with and is not fetched again.
 */
class OfflineSettings(private val store: DataStore<Preferences>, scope: CoroutineScope) {
    private val preferences: Flow<OfflinePreferences> = store.data.map {
        OfflinePreferences(
            wifiOnly = it[WIFI_ONLY] ?: true,
            limitBytes = when (val stored = it[LIMIT_BYTES]) {
                null -> DEFAULT_LIMIT_BYTES
                NO_LIMIT -> null
                else -> stored
            },
            quality = it[QUALITY]?.let(Quality::fromWire) ?: Quality.Original,
        )
    }

    /** The values below show the defaults for a moment after start, until the file is read. */
    val wifiOnly: StateFlow<Boolean> = preferences.map { it.wifiOnly }.stateIn(scope, SharingStarted.Eagerly, true)
    val limitBytes: StateFlow<Long?> = preferences.map { it.limitBytes }.stateIn(scope, SharingStarted.Eagerly, DEFAULT_LIMIT_BYTES)
    val quality: StateFlow<Quality> = preferences.map { it.quality }.stateIn(scope, SharingStarted.Eagerly, Quality.Original)

    /** What is stored, read from the file: for work that must not act on a default by mistake. */
    suspend fun current(): OfflinePreferences = preferences.first()

    suspend fun setWifiOnly(on: Boolean) {
        store.edit { it[WIFI_ONLY] = on }
    }

    /** Null for no limit. A limit below what is already saved removes nothing; it stops further downloads. */
    suspend fun setLimitBytes(bytes: Long?) {
        store.edit { it[LIMIT_BYTES] = bytes?.coerceAtLeast(0) ?: NO_LIMIT }
    }

    suspend fun setQuality(quality: Quality) {
        store.edit { it[QUALITY] = quality.wire }
    }

    companion object {
        const val DEFAULT_LIMIT_BYTES = 10L * 1024 * 1024 * 1024
        private const val NO_LIMIT = -1L
        private val WIFI_ONLY = booleanPreferencesKey("wifiOnly")
        private val LIMIT_BYTES = longPreferencesKey("limitBytes")
        private val QUALITY = stringPreferencesKey("quality")
    }
}
