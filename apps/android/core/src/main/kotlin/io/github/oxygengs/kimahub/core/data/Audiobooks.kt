package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.toAudiobook
import io.github.oxygengs.kimahub.core.contract.toAudiobookDetail
import io.github.oxygengs.kimahub.core.contract.toBookshelf
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Audiobook
import io.github.oxygengs.kimahub.core.model.AudiobookDetail
import io.github.oxygengs.kimahub.core.model.Bookshelf
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.map
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map

/**
 * The audiobooks of the server, which live in an Audiobookshelf next to it.
 *
 * The server gives every book in one answer; [Bookshelf] turns that into the rows of a page
 * ([Bookshelf.shelves]) and into what to go on with ([Bookshelf.continueListening]), which is worked out
 * from the same list and not asked for separately. Where the account stopped is as the server gave it,
 * unless this device knows a newer place, see [SpokenProgress].
 *
 * Without the capability nothing is asked at all: a server that has no Audiobookshelf answers the list
 * with an object instead of the books, and the routes of one book with an error. Both answers are read
 * without harm should they arrive all the same (a flag that changed since the account was last read).
 *
 * [account] is the signed-in account, or null when the device is not linked.
 */
class Audiobooks(
    cache: LibraryCache,
    private val api: () -> KimaApi?,
    private val account: () -> Account?,
    private val places: SpokenProgress? = null,
    now: () -> Long = System::currentTimeMillis,
) {
    private val documents = DocumentStore(cache.documents(), now)

    /** Every book. Empty, and marked as not enabled, on a server without audiobooks. */
    fun shelf(force: Boolean = false): Flow<Loaded<Bookshelf>> {
        if (account()?.supportsAudiobooks != true) return flowOf(Loaded(Bookshelf(enabled = false)))
        return documents.load(SHELF, Bookshelf.serializer(), FRESH_MILLIS, force) { ask { it.audiobooks() }.map { it.toBookshelf() } }
            .map { loaded -> loaded.copy(value = loaded.value?.let { it.copy(books = places?.overlayBooks(it.books) ?: it.books) }) }
    }

    /** One book with its audio files and chapters: what the player needs to play it. */
    fun book(id: String, force: Boolean = false): Flow<Loaded<AudiobookDetail>> {
        if (account()?.supportsAudiobooks != true) return flowOf(Loaded(failure = Failure.Http(404)))
        return documents.load("audiobook/$id", AudiobookDetail.serializer(), FRESH_MILLIS, force) { ask { it.audiobook(id) }.map { it.toAudiobookDetail() } }
            .map { loaded -> loaded.copy(value = loaded.value?.let { it.copy(book = places?.overlay(it.book) ?: it.book) }) }
    }

    /** The books of one series, in reading order, as the server sorts them. */
    suspend fun series(name: String): Outcome<List<Audiobook>> {
        if (account()?.supportsAudiobooks != true) return Outcome.Ok(emptyList())
        return ask { it.audiobookSeries(name) }.map { all -> all.map { it.toAudiobook() } }.map { places?.overlayBooks(it) ?: it }
    }

    /**
     * The book reads as never started, here, on the server and in Audiobookshelf. A server that says it
     * did not do it (it has no Audiobookshelf) is a failure, although it answers `200`.
     */
    suspend fun clearProgress(bookId: String): Outcome<Unit> {
        val answer = ask { it.clearBookProgress(bookId) }
        if (answer is Outcome.Ok && !answer.value.success) return Outcome.Failed(Failure.Http(503, answer.value.message))
        if (answer is Outcome.Ok) {
            places?.forget(SpokenKind.Book, bookId)
            documents.forget(SHELF, "audiobook/$bookId")
        }
        return answer.map { }
    }

    private suspend fun <T> ask(call: suspend (KimaApi) -> T): Outcome<T> {
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        return attempt { call(signedIn) }
    }

    companion object {
        private const val SHELF = "audiobooks"
        const val FRESH_MILLIS = 5 * 60_000L
    }
}
