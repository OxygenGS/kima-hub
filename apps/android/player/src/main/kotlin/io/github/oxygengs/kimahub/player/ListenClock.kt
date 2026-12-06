package io.github.oxygengs.kimahub.player

/** What is told to the server when a track has been listened to. */
data class Listened(val trackId: String, val seconds: Int)

/**
 * Counts how long each track really sounded. Paused time and seeking do not count; a track that
 * repeats, or is started again after it ended, is counted once per round. The server decides whether a
 * listen is long enough to be a play.
 */
class ListenClock {
    private var trackId: String? = null
    private var listenedMillis = 0L
    private var playingSince: Long? = null

    /** The player started or stopped producing sound. [current] is the track it is on. */
    fun onPlayingChanged(playing: Boolean, current: String?, nowMillis: Long) {
        if (trackId == null) trackId = current
        val since = playingSince
        if (playing && since == null && trackId != null) {
            playingSince = nowMillis
        } else if (!playing && since != null) {
            listenedMillis += (nowMillis - since).coerceAtLeast(0)
            playingSince = null
        }
    }

    /**
     * The player moved to another queue entry: another track, the same one again (repeat), or none.
     * Returns what was heard of the one before, if anything.
     */
    fun onTrackChanged(next: String?, playing: Boolean, nowMillis: Long): Listened? {
        val finished = finish(nowMillis)
        trackId = next
        playingSince = if (playing && next != null) nowMillis else null
        return finished
    }

    /** The round is over (the queue ended, playback was stopped, the service goes away). */
    fun onStopped(nowMillis: Long): Listened? {
        val finished = finish(nowMillis)
        trackId = null
        return finished
    }

    private fun finish(nowMillis: Long): Listened? {
        playingSince?.let { listenedMillis += (nowMillis - it).coerceAtLeast(0) }
        playingSince = null
        val id = trackId
        // To the nearest second, so a track played in full does not come out a second short. Less than a
        // whole second of sound is not a listen at all.
        val seconds = ((listenedMillis + 500) / 1000).toInt()
        val heard = listenedMillis >= 1000
        listenedMillis = 0
        return if (id != null && heard) Listened(id, seconds) else null
    }
}
