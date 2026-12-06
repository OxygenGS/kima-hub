package io.github.oxygengs.kimahub.player

import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * Volume levelling from the loudness the server measured (EBU R128, in LUFS), with the same rule as the
 * web app: loud tracks are lowered toward the target, quiet ones are never boosted, and no track is
 * lowered by more than [MAX_CUT_DB]. Not a limiter; it changes nothing but the player's own volume.
 */
object Levelling {
    const val TARGET_LUFS = -16.0
    const val MAX_CUT_DB = 12.0

    /** A factor in (0, 1]; 1 when the loudness is unknown or the track is quiet enough already. */
    fun gain(loudnessLufs: Double?): Float {
        if (loudnessLufs == null || !loudnessLufs.isFinite()) return 1f
        val cutDb = min(MAX_CUT_DB, max(0.0, loudnessLufs - TARGET_LUFS))
        return 10.0.pow(-cutDb / 20.0).toFloat()
    }
}
