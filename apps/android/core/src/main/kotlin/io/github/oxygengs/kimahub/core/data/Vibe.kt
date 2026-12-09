package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.VibePathRequest
import io.github.oxygengs.kimahub.core.contract.VibeSearchRequest
import io.github.oxygengs.kimahub.core.contract.toTrack
import io.github.oxygengs.kimahub.core.contract.toTracks
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.map

/** Why finding music by its sound gave nothing, in words a screen can explain. */
sealed interface VibeProblem {
    /** The analyser that turns words into a sound did not answer (`504`). Worth trying again later. */
    data object AnalyserUnavailable : VibeProblem

    /**
     * No journey between these two tracks (`400`): one of them has not been analysed yet, or they are
     * the same or too alike. [message] is the server's own sentence, which says which.
     */
    data class NoJourney(val message: String?) : VibeProblem

    /** Anything else: no connection, a server error. */
    data class Other(val failure: Failure) : VibeProblem
}

/**
 * Music found by how it sounds: tracks that fit a description in words, and a journey from one track to
 * another through tracks that lead from the sound of the first to the sound of the second. Both give
 * plain lists of tracks. Offered when the account has
 * [io.github.oxygengs.kimahub.core.model.Account.supportsVibeSearch].
 */
class Vibe(private val api: () -> KimaApi?) {
    /**
     * Tracks whose sound fits [query] ("slow piano at night"), best first. There is always an answer of
     * up to [limit] tracks, also for words that fit nothing well. A query of fewer than two characters
     * is not sent and finds nothing.
     */
    suspend fun search(query: String, limit: Int = 20): Outcome<List<Track>> {
        val words = query.trim().take(MAX_QUERY)
        if (words.length < MIN_QUERY) return Outcome.Ok(emptyList())
        return ask { it.vibeSearch(VibeSearchRequest(words, limit.coerceIn(1, 100))) }.map { answer -> answer.tracks.map { it.toTrack() } }
    }

    /**
     * A journey from one track to another, as the list to play: the first track, the ones in between,
     * the last. [length] is how many to put in between (the server holds it to 5 to 50, and chooses
     * itself when it is left out); [discovery] takes less obvious steps, and differs from one request to
     * the next.
     */
    suspend fun path(startTrackId: String, endTrackId: String, length: Int? = null, discovery: Boolean = false): Outcome<List<Track>> =
        ask { it.vibePath(VibePathRequest(startTrackId, endTrackId, length, if (discovery) "discovery" else null)) }.map { it.toTracks() }

    private suspend fun <T> ask(call: suspend (KimaApi) -> T): Outcome<T> {
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        return attempt { call(signedIn) }
    }

    companion object {
        const val MIN_QUERY = 2
        const val MAX_QUERY = 500

        /** What a failed [search] or [path] means. */
        fun explain(failure: Failure): VibeProblem = when {
            failure is Failure.Http && failure.status == 504 -> VibeProblem.AnalyserUnavailable
            failure is Failure.Http && failure.status == 400 -> VibeProblem.NoJourney(failure.message)
            else -> VibeProblem.Other(failure)
        }
    }
}
