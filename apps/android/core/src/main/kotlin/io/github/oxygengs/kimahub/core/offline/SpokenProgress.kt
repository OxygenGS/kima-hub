package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.contract.ProgressRequest
import io.github.oxygengs.kimahub.core.model.Audiobook
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.ListenProgress
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.model.SpokenPlace
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import java.time.Instant
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Where listening stopped in podcast episodes and audiobooks: saved on the server so that the web app
 * and other devices go on from there, and kept on the device when the server cannot be reached.
 *
 * The player says where it is with [note], which costs nothing and never waits, and then asks for
 * [send]. Only the newest place of each episode and each book is ever sent: places that were noted while
 * an earlier one was on its way replace each other, so the server is never told an older place after a
 * newer one.
 *
 * What happens to a place:
 * - The server took it: done. A place of the same thing that still waited in the outbox is dropped.
 * - The server answered and will not take it (the episode is gone, the show is no longer followed, the
 *   server has no audiobooks): dropped, since asking again would get the same answer.
 * - The server could not be reached, or is in trouble: the place goes to the [Outbox], in place of an
 *   older one, and is sent with everything else that waits there.
 *
 * The lists the screens show are laid over with [latest], so that an episode shows where the person
 * stopped a moment ago, also before the server has been asked again and when it cannot be asked at all.
 *
 * [offline] says the app takes itself to be without a connection: then nothing is tried, and the place
 * goes straight to the outbox.
 */
class SpokenProgress(
    private val api: () -> KimaApi?,
    private val outbox: Outbox,
    private val offline: () -> Boolean = { false },
) : SessionCleanup {
    private val waiting = LinkedHashMap<String, SpokenPlace>()
    private val sending = Mutex()
    private val mutableLatest = MutableStateFlow<Map<String, SpokenPlace>>(emptyMap())

    /** The newest place of everything listened to since the app started, by [SpokenPlace.key]. */
    val latest: StateFlow<Map<String, SpokenPlace>> = mutableLatest.asStateFlow()

    /** Takes note of [place] as the newest of its episode or book. Does not wait for anything. */
    fun note(place: SpokenPlace) {
        synchronized(waiting) { waiting[place.key] = place }
        mutableLatest.update { it + (place.key to place) }
    }

    /** Sends what was noted. Two calls never send at the same time, and the second finds what the first left. */
    suspend fun send() = sending.withLock {
        while (true) {
            val place = synchronized(waiting) { waiting.entries.firstOrNull()?.also { waiting.remove(it.key) }?.value } ?: break
            deliver(place)
        }
    }

    private suspend fun deliver(place: SpokenPlace) {
        // Unlinked: there is nobody to tell, now or later.
        val server = api() ?: return
        if (offline()) return outbox.placeLater(place)
        val body = ProgressRequest(place.seconds, place.durationSeconds.takeIf { it > 0 }, place.finished)
        val answer = attempt {
            when (place.kind) {
                SpokenKind.Episode -> server.saveEpisodeProgress(place.podcastId.orEmpty(), place.id, body)
                SpokenKind.Book -> server.saveBookProgress(place.id, body)
            }
        }
        when {
            answer is Outcome.Ok || (answer as Outcome.Failed).failure.isFinal() -> outbox.placeSettled(place.kind, place.id)
            // A refused key ends the session elsewhere; there will be nobody to send it for.
            (answer.failure as? Failure.Http)?.status == 401 -> Unit
            else -> outbox.placeLater(place)
        }
    }

    /** As in [Outbox]: an answer that asking again would not change. */
    private fun Failure.isFinal(): Boolean = when (this) {
        is Failure.Http -> status in 400..499 && status !in setOf(401, 408, 429)
        is Failure.BadAnswer -> true
        is Failure.Unreachable, is Failure.Untrusted -> false
    }

    /**
     * The places this device knows and the server may not: what was listened to since the app started,
     * and what still waits in the outbox from before.
     */
    suspend fun known(): Map<String, SpokenPlace> = outbox.places() + mutableLatest.value

    /** [server]'s place, or this device's own when that is the newer one. */
    fun newest(server: ListenProgress?, mine: SpokenPlace?): ListenProgress? {
        mine ?: return server
        val serverAt = server?.lastPlayedAt?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
        // A place of the server's without a readable time cannot be shown to be newer.
        return if (server == null || serverAt == null || mine.atMillis >= serverAt) mine.toProgress() else server
    }

    suspend fun overlay(episodes: List<Episode>): List<Episode> {
        val mine = known()
        if (mine.isEmpty()) return episodes
        return episodes.map { episode -> mine[SpokenPlace.key(SpokenKind.Episode, episode.id)]?.let { episode.copy(progress = newest(episode.progress, it)) } ?: episode }
    }

    suspend fun overlay(book: Audiobook): Audiobook {
        val mine = known()[SpokenPlace.key(SpokenKind.Book, book.id)] ?: return book
        return book.copy(progress = newest(book.progress, mine))
    }

    suspend fun overlayBooks(books: List<Audiobook>): List<Audiobook> {
        val mine = known()
        if (mine.isEmpty()) return books
        return books.map { book -> mine[SpokenPlace.key(SpokenKind.Book, book.id)]?.let { book.copy(progress = newest(book.progress, it)) } ?: book }
    }

    /** The place was cleared on purpose: nothing this device remembers of it may bring it back. */
    suspend fun forget(kind: SpokenKind, id: String) {
        val key = SpokenPlace.key(kind, id)
        synchronized(waiting) { waiting.remove(key) }
        mutableLatest.update { it - key }
        outbox.placeSettled(kind, id)
    }

    /** The device was unlinked: the places belong to the account that was signed in. */
    override suspend fun clear() {
        synchronized(waiting) { waiting.clear() }
        mutableLatest.value = emptyMap()
    }
}
