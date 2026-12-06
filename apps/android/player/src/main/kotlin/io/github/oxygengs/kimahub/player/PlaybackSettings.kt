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
    /** Null until the person chose: the account's own setting on the server is followed. */
    val quality: Quality? = null,
    /** Off unless switched on, as in the web app. */
    val levelling: Boolean = false,
)

/** The choices about playback that belong to this device. */
class PlaybackSettings(private val store: DataStore<Preferences>, scope: CoroutineScope) {
    val preferences: StateFlow<PlaybackPreferences> = store.data
        .map { PlaybackPreferences(quality = it[QUALITY]?.let(Quality::fromWire), levelling = it[LEVELLING] ?: false) }
        .stateIn(scope, SharingStarted.Eagerly, PlaybackPreferences())

    suspend fun setQuality(quality: Quality) {
        store.edit { it[QUALITY] = quality.wire }
    }

    suspend fun setLevelling(on: Boolean) {
        store.edit { it[LEVELLING] = on }
    }

    suspend fun clear() {
        store.edit { it.clear() }
    }

    private companion object {
        val QUALITY = stringPreferencesKey("quality")
        val LEVELLING = booleanPreferencesKey("levelling")
    }
}
