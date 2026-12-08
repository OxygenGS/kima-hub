package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.toTrack
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.SetSerializer
import kotlinx.serialization.builtins.serializer

/**
 * The tracks the account likes. They are the same likes a Subsonic client shows as "starred", and the
 * web app as a filled heart.
 *
 * A heart answers the finger at once; the server is told right after. When the server refuses, the heart
 * goes back to what it was.
 *
 * When the server cannot be reached at all, what happens depends on [later]. Without one the heart goes
 * back as well. With one the heart stays as the person set it and the change is handed over, to be sent
 * when there is a connection again; until then it is laid over whatever the server says.
 */
class Likes(
    cache: LibraryCache,
    private val api: () -> KimaApi?,
    private val later: LikesLater? = null,
    private val now: () -> Long = System::currentTimeMillis,
) : SessionCleanup {
    private val documents = DocumentStore(cache.documents(), now)
    private val mutableIds = MutableStateFlow<Set<String>?>(null)

    /** Null until known: from the cache right after start, from the server soon after. */
    val ids: StateFlow<Set<String>?> = mutableIds.asStateFlow()

    /** What the person last asked for, per track, while the server has not confirmed it. */
    private val wanted = mutableMapOf<String, Boolean>()
    private val state = Mutex()
    private val writes = Mutex()
    private var refreshedAt = Long.MIN_VALUE

    /** Shows what was known last time, then asks the server unless that was done a moment ago. */
    suspend fun load(force: Boolean = false): Outcome<Unit> {
        if (mutableIds.value == null) {
            val cached = documents.peek(IDS, SetSerializer(String.serializer()))
            if (cached != null) {
                val waiting = later?.queued().orEmpty()
                state.withLock { if (mutableIds.value == null) mutableIds.value = cached.with(waiting).withWanted() }
            }
        }
        if (!force && mutableIds.value != null && now() - refreshedAt in 0 until FRESH_MILLIS) return Outcome.Ok(Unit)
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        // Looked at before and after asking. A change that is sent while the server answers is then still
        // laid over an answer that may not know it yet, and one that is queued meanwhile is not missed.
        val waitingBefore = later?.queued().orEmpty()
        return when (val answer = attempt { signedIn.likedIds() }) {
            is Outcome.Ok -> {
                val fromServer = answer.value.ids.toSet()
                documents.put(IDS, SetSerializer(String.serializer()), fromServer)
                val waiting = waitingBefore + later?.queued().orEmpty()
                state.withLock {
                    refreshedAt = now()
                    mutableIds.value = fromServer.with(waiting).withWanted()
                }
                Outcome.Ok(Unit)
            }
            is Outcome.Failed -> answer
        }
    }

    /**
     * Likes a track or takes the like away. The answer is how the track now stands: on the server, or,
     * when the change could only be kept for later, as the person set it.
     */
    suspend fun set(trackId: String, liked: Boolean): Outcome<Boolean> {
        state.withLock {
            wanted[trackId] = liked
            mutableIds.update { (it ?: emptySet()).with(trackId, liked) }
        }
        // One at a time, in the order they were asked: a quick like and unlike ends as the last of the two.
        return writes.withLock {
            val want = state.withLock { wanted[trackId] } ?: return@withLock Outcome.Ok(liked)
            val signedIn = api()
            val answer = if (signedIn == null) Outcome.Failed(Failure.Http(401)) else attempt { if (want) signedIn.like(trackId) else signedIn.unlike(trackId) }
            state.withLock {
                val stillWanted = wanted[trackId] == want
                if (stillWanted) wanted.remove(trackId)
                when (answer) {
                    is Outcome.Ok -> {
                        if (stillWanted) mutableIds.update { (it ?: emptySet()).with(trackId, answer.value.liked) }
                        // An older change of this track that still waits would undo this one when it is sent.
                        later?.settled(trackId)
                        documents.forget(TRACKS)
                        mutableIds.value?.let { documents.put(IDS, SetSerializer(String.serializer()), it) }
                        Outcome.Ok(answer.value.liked)
                    }
                    is Outcome.Failed -> {
                        val unreached = answer.failure is Failure.Unreachable || answer.failure is Failure.Untrusted
                        if (later != null && unreached) {
                            // Not refused, only not delivered: the heart stays and the change is sent later.
                            later.later(trackId, want)
                            Outcome.Ok(want)
                        } else {
                            if (stillWanted) mutableIds.update { (it ?: emptySet()).with(trackId, !want) }
                            answer
                        }
                    }
                }
            }
        }
    }

    /** The liked tracks, newest like first. */
    fun tracks(force: Boolean = false): Flow<Loaded<List<Track>>> =
        documents.load(TRACKS, ListSerializer(Track.serializer()), FRESH_MILLIS, force) {
            val signedIn = api() ?: return@load Outcome.Failed(Failure.Http(401))
            val all = mutableListOf<Track>()
            while (all.size < MAX_LISTED) {
                when (val page = attempt { signedIn.liked(PAGE, all.size) }) {
                    is Outcome.Ok -> {
                        all += page.value.tracks.map { it.toTrack() }
                        if (page.value.tracks.isEmpty() || all.size >= page.value.total) break
                    }
                    is Outcome.Failed -> return@load page
                }
            }
            Outcome.Ok(all.toList())
        }

    override suspend fun clear() {
        state.withLock {
            wanted.clear()
            refreshedAt = Long.MIN_VALUE
            mutableIds.value = null
        }
    }

    /** What the server says, with what the person asked for in the meantime on top. Called under [state]. */
    private fun Set<String>.withWanted(): Set<String> = wanted.entries.fold(this) { ids, (id, liked) -> ids.with(id, liked) }

    private fun Set<String>.with(changes: Map<String, Boolean>): Set<String> = changes.entries.fold(this) { ids, (id, liked) -> ids.with(id, liked) }

    private fun Set<String>.with(id: String, liked: Boolean): Set<String> = if (liked) this + id else this - id

    companion object {
        private const val IDS = "liked-ids"
        private const val TRACKS = "liked"
        private const val PAGE = 100

        /** More likes than this are still likes; the list shows the newest. */
        const val MAX_LISTED = 2_000
        const val FRESH_MILLIS = 30_000L
    }
}

/**
 * Where a like goes that could not be sent. Whoever takes it sends it when the server can be reached
 * again; see [io.github.oxygengs.kimahub.core.offline.Outbox].
 */
interface LikesLater {
    /** Keeps the change, in place of an earlier one of the same track that still waits. */
    suspend fun later(trackId: String, liked: Boolean)

    /** What still waits: per track, whether it is to be liked. */
    suspend fun queued(): Map<String, Boolean>

    /** The server has just been told how [trackId] stands: nothing older about it needs sending. */
    suspend fun settled(trackId: String)
}
