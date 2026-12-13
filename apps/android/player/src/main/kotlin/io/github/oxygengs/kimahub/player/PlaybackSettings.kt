package io.github.oxygengs.kimahub.player

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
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
    /** How fast podcast episodes play. Music always plays as it is. */
    val podcastSpeed: Float = 1f,
    /** How fast audiobooks play: remembered apart from podcasts, which people often hear faster. */
    val bookSpeed: Float = 1f,
    /** What one press of a volume key changes of a speaker's volume while casting, in hundredths of the whole. */
    val castVolumeStep: Int = CastVolumeStep.DEFAULT,
) {
    /** The choice for the connection the device is on; null when the account's setting decides. */
    fun qualityOn(metered: Boolean): Quality? = if (metered) qualityMobile ?: quality else quality
}

/** What one press of a volume key can change of a speaker's volume, in hundredths of the whole. */
object CastVolumeStep {
    const val DEFAULT = 2

    val choices: List<Int> = listOf(1, 2, 5, 10)

    /** [step] when it is one of the [choices]; the usual one for nothing or nonsense. */
    fun usable(step: Int?): Int = step?.takeIf { it in choices } ?: DEFAULT
}

/** The speeds an episode or a book can be listened at. The voice keeps its pitch at every one of them. */
object PlaybackSpeed {
    const val MIN = 0.5f
    const val MAX = 3f

    /** The steps a speed button offers. Any speed between [MIN] and [MAX] is taken. */
    val steps: List<Float> = listOf(0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f, 2.5f, 3f)

    /** [speed] within what the player does; normal speed for nothing or nonsense. */
    fun usable(speed: Float?): Float = if (speed == null || speed.isNaN()) 1f else speed.coerceIn(MIN, MAX)

    /** The step after [speed], and the slowest one after the fastest. */
    fun next(speed: Float): Float = steps.firstOrNull { it > speed + 0.001f } ?: steps.first()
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
                podcastSpeed = PlaybackSpeed.usable(it[PODCAST_SPEED]),
                bookSpeed = PlaybackSpeed.usable(it[BOOK_SPEED]),
                castVolumeStep = CastVolumeStep.usable(it[CAST_VOLUME_STEP]),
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

    suspend fun setPodcastSpeed(speed: Float) {
        store.edit { it[PODCAST_SPEED] = PlaybackSpeed.usable(speed) }
    }

    suspend fun setBookSpeed(speed: Float) {
        store.edit { it[BOOK_SPEED] = PlaybackSpeed.usable(speed) }
    }

    suspend fun setCastVolumeStep(step: Int) {
        store.edit { it[CAST_VOLUME_STEP] = CastVolumeStep.usable(step) }
    }

    suspend fun clear() {
        store.edit { it.clear() }
    }

    private companion object {
        val QUALITY = stringPreferencesKey("quality")
        val QUALITY_MOBILE = stringPreferencesKey("qualityMobile")
        val LEVELLING = booleanPreferencesKey("levelling")
        val FOLLOW_DEVICES = booleanPreferencesKey("followDevices")
        val PODCAST_SPEED = floatPreferencesKey("podcastSpeed")
        val BOOK_SPEED = floatPreferencesKey("bookSpeed")
        val CAST_VOLUME_STEP = intPreferencesKey("castVolumeStep")
    }
}
