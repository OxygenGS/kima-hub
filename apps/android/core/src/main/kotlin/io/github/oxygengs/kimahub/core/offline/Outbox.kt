package io.github.oxygengs.kimahub.core.offline

import androidx.room.withTransaction
import io.github.oxygengs.kimahub.core.contract.AddTracksRequest
import io.github.oxygengs.kimahub.core.contract.PlayRequest
import io.github.oxygengs.kimahub.core.contract.ProgressRequest
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.model.SpokenPlace
import io.github.oxygengs.kimahub.core.data.LikesLater
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import java.time.Instant
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * What was done without a connection and still has to reach the server: likes, plays and changes to
 * playlists. Each is written down first and sent when [flush] is called, the oldest first.
 *
 * Each has its effect exactly once, and this is why. An entry is deleted only after the server answered
 * it, so nothing is lost when the connection breaks; and when the answer itself is lost, the entry is
 * sent a second time, which is harmless because every one of these requests is safe to repeat: a like
 * or unlike of a track that is already so changes nothing, a play the server has seen is answered
 * `duplicate`, a track that is already in a playlist is counted as there and not added twice, and
 * removing one that is no longer there answers "not found". Sending twice therefore still leaves one
 * effect.
 *
 * While they wait, changes that undo each other are reduced to the last one: a like and an unlike of
 * the same track, and an add and a remove of the same track in the same playlist.
 *
 * The place in a podcast episode or an audiobook waits here too. Only the newest place of each episode
 * and each book is kept, because an older one has nothing more to say; and sending a place twice saves
 * the same place twice, which changes nothing.
 */
/** How many error answers one waiting entry gets before it is given up. */
private const val MAX_ERROR_ANSWERS = 8

class Outbox(
    private val db: OfflineDb,
    private val api: () -> KimaApi?,
    private val now: () -> Long = System::currentTimeMillis,
) : LikesLater {
    private val entries = db.outbox()
    private val flushing = Mutex()

    /** Error answers per waiting entry since the app started; only touched while [flushing] is held. */
    private val errorAnswers = HashMap<Long, Int>()

    /** How many entries wait. */
    val size: Flow<Int> = entries.size()

    suspend fun likeLater(trackId: String, liked: Boolean) {
        db.withTransaction {
            entries.deleteLikes(trackId)
            entries.add(OutboxEntry(kind = if (liked) OutboxKind.LIKE else OutboxKind.UNLIKE, trackId = trackId, at = now()))
        }
    }

    /** [atMillis] is when the track was played, which the server records instead of when it is told. */
    suspend fun playLater(trackId: String, seconds: Int, atMillis: Long) {
        entries.add(OutboxEntry(kind = OutboxKind.PLAY, trackId = trackId, seconds = seconds, at = atMillis))
    }

    suspend fun playlistAddLater(playlistId: String, trackIds: List<String>) {
        db.withTransaction {
            for (trackId in trackIds.distinct()) {
                entries.deletePlaylistChanges(playlistId, trackId)
                entries.add(OutboxEntry(kind = OutboxKind.PLAYLIST_ADD, trackId = trackId, playlistId = playlistId, at = now()))
            }
        }
    }

    suspend fun playlistRemoveLater(playlistId: String, trackId: String) {
        db.withTransaction {
            entries.deletePlaylistChanges(playlistId, trackId)
            entries.add(OutboxEntry(kind = OutboxKind.PLAYLIST_REMOVE, trackId = trackId, playlistId = playlistId, at = now()))
        }
    }

    /** Keeps [place] in place of whatever was waiting for the same episode or book. */
    suspend fun placeLater(place: SpokenPlace) {
        val kind = place.kind.outboxKind()
        db.withTransaction {
            entries.deletePlaces(kind, place.id)
            entries.add(
                OutboxEntry(
                    kind = kind,
                    trackId = place.id,
                    at = place.atMillis,
                    podcastId = place.podcastId,
                    position = place.seconds,
                    duration = place.durationSeconds,
                    finished = place.finished,
                ),
            )
        }
    }

    /** The server has just been told a newer place of this episode or book: what waited for it is outdated. */
    suspend fun placeSettled(kind: SpokenKind, id: String) = entries.deletePlaces(kind.outboxKind(), id)

    /** The places that still wait, by [SpokenPlace.key]. */
    suspend fun places(): Map<String, SpokenPlace> = entries.places().mapNotNull { it.toPlace() }.associateBy { it.key }

    private fun SpokenKind.outboxKind() = if (this == SpokenKind.Episode) OutboxKind.EPISODE_PLACE else OutboxKind.BOOK_PLACE

    private fun OutboxEntry.toPlace(): SpokenPlace? {
        val kind = when (kind) {
            OutboxKind.EPISODE_PLACE -> SpokenKind.Episode
            OutboxKind.BOOK_PLACE -> SpokenKind.Book
            else -> return null
        }
        return SpokenPlace(kind, trackId, podcastId, position ?: 0.0, duration ?: 0.0, finished ?: false, at)
    }

    /**
     * Sends what waits, one entry at a time in the order it was made; two calls never send at the same
     * time. Stops at the first entry the server could not be asked about, which stays for the next call
     * together with everything behind it.
     */
    suspend fun flush(): Outcome<Unit> = flushing.withLock { sendAll() }

    private suspend fun sendAll(): Outcome<Unit> {
        while (true) {
            val entry = entries.oldest() ?: return Outcome.Ok(Unit)
            val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
            val answer = attempt { send(signedIn, entry) }
            if (answer is Outcome.Failed && !answer.failure.isFinal()) {
                val status = (answer.failure as? Failure.Http)?.status
                // A refused key is the session's to deal with and says nothing about the entry.
                if (status != 401) entries.countAttempt(entry.id)
                // A server that could not be reached says nothing about the entry either. Only answers
                // that are an error count towards giving it up, and they are counted here and not in the
                // row, whose count also holds every time the phone was simply without a connection.
                val errors = if (status == null || status == 401) 0 else (errorAnswers[entry.id] ?: 0) + 1
                if (errors < MAX_ERROR_ANSWERS) {
                    if (errors > 0) errorAnswers[entry.id] = errors
                    return answer
                }
                // The server has failed on this one entry time after time. Kept at the front, it held back
                // every later like, play and playlist change for good; it is given up so the rest can go.
            }
            errorAnswers.remove(entry.id)
            entries.delete(entry.id)
        }
    }

    private suspend fun send(signedIn: KimaApi, entry: OutboxEntry) {
        when (entry.kind) {
            OutboxKind.LIKE -> signedIn.like(entry.trackId)
            OutboxKind.UNLIKE -> signedIn.unlike(entry.trackId)
            // Whether it was counted or not ("too short", "duplicate"), the server has decided.
            OutboxKind.PLAY -> signedIn.reportPlay(PlayRequest(entry.trackId, entry.seconds ?: 0, Instant.ofEpochMilli(entry.at).toString()))
            OutboxKind.PLAYLIST_ADD -> signedIn.addToPlaylist(entry.playlistId.orEmpty(), AddTracksRequest(listOf(entry.trackId)))
            OutboxKind.PLAYLIST_REMOVE -> signedIn.removeFromPlaylist(entry.playlistId.orEmpty(), entry.trackId)
            // An episode the account no longer follows answers 404, which is final like any other.
            OutboxKind.EPISODE_PLACE -> signedIn.saveEpisodeProgress(entry.podcastId.orEmpty(), entry.trackId, entry.progressRequest())
            // A server without Audiobookshelf answers 200 and saves nothing: that is its answer.
            OutboxKind.BOOK_PLACE -> signedIn.saveBookProgress(entry.trackId, entry.progressRequest())
        }
    }

    private fun OutboxEntry.progressRequest() = ProgressRequest(position ?: 0.0, duration?.takeIf { it > 0 }, finished ?: false)

    /**
     * True when the server did answer and asking again would get the same answer: the entry is done
     * with, although it had no effect. That is the track or playlist that no longer exists (`404`), the
     * playlist that is no longer the account's own (`403`), the report the server will not take (`400`),
     * and an answer with a body this app cannot read, which was an answer all the same.
     *
     * Not final, so kept for later: no answer at all, a server in trouble (`5xx`), one asking to slow
     * down (`408`, `429`), and a refused key (`401`).
     */
    private fun Failure.isFinal(): Boolean = when (this) {
        is Failure.Http -> status in 400..499 && status !in setOf(401, 408, 429)
        is Failure.BadAnswer -> true
        is Failure.Unreachable, is Failure.Untrusted -> false
    }

    override suspend fun later(trackId: String, liked: Boolean) = likeLater(trackId, liked)

    override suspend fun queued(): Map<String, Boolean> = entries.likes().associate { it.trackId to (it.kind == OutboxKind.LIKE) }

    override suspend fun settled(trackId: String) = entries.deleteLikes(trackId)
}
