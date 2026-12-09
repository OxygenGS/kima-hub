package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.KimaJson
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.Request

/** Something the server told this account's devices. [data] is the whole message, [type] its `type`. */
data class ServerEvent(val type: String, val data: JsonObject) {
    fun text(name: String): String? = runCatching { data[name]?.jsonPrimitive?.takeIf { it.isString }?.content }.getOrNull()

    companion object {
        /** The first message of every connection. After it, nothing is missed until the connection ends. */
        const val CONNECTED = "connected"
        const val PLAYBACK_STATE = "playback-state:updated"

        /** Since contract level 4. A new notification, or an old one that came back unread: `id`, `title`. */
        const val NOTIFICATION = "notification"

        /** With `id`: that notification was read; without: all of them were. */
        const val NOTIFICATION_READ = "notification:read"

        /** With `id`: that notification left the list; without: all of them did. */
        const val NOTIFICATION_CLEARED = "notification:cleared"

        /** The events after which the list of notifications is worth reading again. */
        val ABOUT_NOTIFICATIONS = setOf(NOTIFICATION, NOTIFICATION_READ, NOTIFICATION_CLEARED)
    }
}

/**
 * The server's stream of events for the signed-in account, kept open for as long as it is collected.
 *
 * A stream that ends or fails is opened again, after a wait that grows up to a minute and starts over
 * once a connection worked. Events sent while there was no connection are not sent again: every
 * (re)connection starts with a [ServerEvent.CONNECTED], and whoever follows something through this
 * stream looks at the server once when it sees that.
 */
class EventStream(
    private val connection: ServerConnection,
    private val retryDelaysMillis: List<Long> = listOf(1_000, 2_000, 5_000, 15_000, 30_000, 60_000),
) {
    fun events(): Flow<ServerEvent> = flow {
        var failures = 0
        while (true) {
            val outcome = runCatching { connectOnce { event ->
                failures = 0
                emit(event)
            } }
            val error = outcome.exceptionOrNull()
            if (error is CancellationException) throw error
            // A read that was hung up on because this was cancelled is not a broken line.
            currentCoroutineContext().ensureActive()
            // The key was refused: the session ends elsewhere, and there is nothing to wait for here.
            if (error is Refused) return@flow
            delay(retryDelaysMillis[failures.coerceAtMost(retryDelaysMillis.lastIndex)])
            failures++
        }
    }.flowOn(Dispatchers.IO)

    private class Refused : IOException("The key was refused")

    /** One connection, from ticket to its end. Returns when the server closed the stream; throws when it broke. */
    private suspend fun connectOnce(deliver: suspend (ServerEvent) -> Unit) {
        val ticket = when (val answer = attempt { connection.api.eventTicket() }) {
            is Outcome.Ok -> answer.value.ticket
            is Outcome.Failed -> {
                if ((answer.failure as? Failure.Http)?.status == 401) throw Refused()
                throw IOException("No ticket: ${answer.failure}")
            }
        }
        val url = connection.address.resolve("api/events").newBuilder().addQueryParameter("ticket", ticket).build()
        val request = Request.Builder()
            .url(url)
            .header("Accept", "text/event-stream")
            // The server sends a heartbeat every half minute: a silence much longer than that is a dead line.
            .header(KimaApi.READ_TIMEOUT_HEADER, HEARTBEAT_PATIENCE_SECONDS.toString())
            .build()
        val call = connection.http.newCall(request)
        coroutineScope {
            // Reading waits on the network and does not notice a cancellation by itself: this does, and
            // hangs up, which ends the read.
            val hangUp = launch {
                try {
                    awaitCancellation()
                } finally {
                    call.cancel()
                }
            }
            try {
                call.execute().use { response ->
                    if (response.code == 401) throw Refused()
                    if (!response.isSuccessful) throw IOException("Event stream answered ${response.code}")
                    val source = response.body.source()
                    val data = StringBuilder()
                    while (true) {
                        val line = source.readUtf8Line() ?: break
                        when {
                            line.isEmpty() -> {
                                if (data.isNotEmpty()) parse(data.toString())?.let { deliver(it) }
                                data.setLength(0)
                            }
                            // A comment: the heartbeat.
                            line.startsWith(":") -> Unit
                            line.startsWith("data:") -> {
                                if (data.isNotEmpty()) data.append('\n')
                                data.append(line.removePrefix("data:").removePrefix(" "))
                            }
                        }
                    }
                }
            } finally {
                hangUp.cancel()
            }
        }
    }

    private fun parse(text: String): ServerEvent? = runCatching {
        val message = KimaJson.parseToJsonElement(text).jsonObject
        val type = message["type"]?.jsonPrimitive?.content ?: return null
        ServerEvent(type, message)
    }.getOrNull()

    private companion object {
        const val HEARTBEAT_PATIENCE_SECONDS = 75
    }
}
