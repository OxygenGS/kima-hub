package io.github.oxygengs.kimahub.player

import android.os.SystemClock
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** When the music stops by itself. */
sealed interface Sleep {
    /** At a moment on the clock that keeps counting while the phone sleeps ([SystemClock.elapsedRealtime]). */
    data class At(val deadlineMillis: Long) : Sleep

    /** When the track that is playing has ended. */
    data object EndOfTrack : Sleep

    /**
     * When the chapter of the audiobook that is playing has ended. For anything without chapters (music,
     * a podcast episode, a book that has none) it is the end of what is playing.
     */
    data object EndOfChapter : Sleep
}

/**
 * The sleep timer: set from the screens, carried out by the playback service, which is what is still
 * there when the screen is long off. It pauses; the queue and the place in it stay.
 */
class SleepTimer(private val elapsedMillis: () -> Long = SystemClock::elapsedRealtime) {
    private val mutable = MutableStateFlow<Sleep?>(null)
    val state: StateFlow<Sleep?> = mutable.asStateFlow()

    fun inMinutes(minutes: Int) {
        mutable.value = Sleep.At(elapsedMillis() + minutes.coerceAtLeast(1) * 60_000L)
    }

    /** At [deadlineMillis] on the clock this timer reads. */
    internal fun until(deadlineMillis: Long) {
        mutable.value = Sleep.At(deadlineMillis)
    }

    fun atEndOfTrack() {
        mutable.value = Sleep.EndOfTrack
    }

    fun atEndOfChapter() {
        mutable.value = Sleep.EndOfChapter
    }

    fun cancel() {
        mutable.value = null
    }

    /** How long until the music stops, for a timer on the clock; null otherwise. */
    fun remainingMillis(): Long? = (mutable.value as? Sleep.At)?.let { (it.deadlineMillis - elapsedMillis()).coerceAtLeast(0) }

    internal fun now(): Long = elapsedMillis()
}
