package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.KSerializer

/**
 * A page of the app while it loads: [value] is what can be shown now (from the cache or fresh),
 * [refreshing] says the server is being asked, [failure] says the last attempt went wrong. A failure with
 * a value means "this is what I had".
 */
data class Loaded<out T>(val value: T? = null, val refreshing: Boolean = false, val failure: Failure? = null)

class DocumentStore(private val documents: DocumentDao, private val now: () -> Long) {
    /** Drops a cached copy that a change made here has outdated: the next look asks the server. */
    suspend fun forget(vararg keys: String) = keys.forEach { documents.delete(it) }

    /** Keeps [value] as the copy under [key], as if the server had just given it. */
    suspend fun <T> put(key: String, serializer: KSerializer<T>, value: T) =
        documents.put(Document(key, KimaJson.encodeToString(serializer, value), now()))

    /** The cached copy, however old; null when there is none that this version of the app can read. */
    suspend fun <T> peek(key: String, serializer: KSerializer<T>): T? =
        documents.get(key)?.let { runCatching { KimaJson.decodeFromString(serializer, it.json) }.getOrNull() }

    /**
     * Shows what is cached under [key], then asks the server unless the cached copy is younger than
     * [freshForMillis]. [force] asks in any case (pull to refresh).
     */
    fun <T> load(
        key: String,
        serializer: KSerializer<T>,
        freshForMillis: Long,
        force: Boolean = false,
        fetch: suspend () -> Outcome<T>,
    ): Flow<Loaded<T>> = flow {
        val cached = documents.get(key)
        // A copy written by an older version of the app that no longer reads is the same as no copy.
        val known = cached?.let { runCatching { KimaJson.decodeFromString(serializer, it.json) }.getOrNull() }
        val fresh = known != null && now() - cached.fetchedAt in 0 until freshForMillis
        if (fresh && !force) {
            emit(Loaded(known))
            return@flow
        }
        emit(Loaded(known, refreshing = true))
        when (val answer = fetch()) {
            is Outcome.Ok -> {
                documents.put(Document(key, KimaJson.encodeToString(serializer, answer.value), now()))
                emit(Loaded(answer.value))
            }
            is Outcome.Failed -> emit(Loaded(known, failure = answer.failure))
        }
    }
}
