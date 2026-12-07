package io.github.oxygengs.kimahub.player

import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest

/**
 * The saved queue of one account, kept the way the real server keeps it (backend/src/routes/playbackState.ts):
 * a save without a queue is a small update, a save with `baseUpdatedAt` lands only on the version it names,
 * and a client that moves to another track without saying where it is resets the position.
 */
class SharedQueueServer(private val kima: FakeServer = FakeServer()) : AutoCloseable {
    val address get() = kima.address

    /** What is saved now; null when nothing is. */
    @Volatile
    var row: JsonObject? = null
        private set
    private var version = 0

    /** Called after every save that landed, with the new `updatedAt`. */
    @Volatile
    var onSaved: (String) -> Unit = {}

    init {
        kima.on("GET", "/api/playback-state", ::read)
        kima.on("POST", "/api/playback-state", ::save)
    }

    val saves: List<JsonObject> get() = kima.requests.filter { it.method == "POST" && it.url.encodedPath == "/api/playback-state" }.map { KimaJson.parseToJsonElement(it.body!!.utf8()).jsonObject }
    val reads: List<RecordedRequest> get() = kima.requests.filter { it.method == "GET" && it.url.encodedPath == "/api/playback-state" }

    val updatedAt: String? get() = row?.get("updatedAt")?.jsonPrimitive?.content
    val queueIds: List<String> get() = (row?.get("queue") as? JsonArray).orEmpty().map { it.jsonObject.getValue("id").jsonPrimitive.content }
    fun number(name: String): Long? = row?.get(name)?.jsonPrimitive?.longOrNull
    fun text(name: String): String? = (row?.get(name) as? JsonPrimitive)?.takeIf { it.isString }?.content
    val shuffle: Boolean get() = row?.get("isShuffle")?.jsonPrimitive?.booleanOrNull ?: false

    /** Another kind of client writes straight into the saved state: the web app, a podcast, a clear. */
    @Synchronized
    fun put(state: JsonObject?) {
        row = state?.let { JsonObject(it + ("updatedAt" to JsonPrimitive(stamp()))) }
    }

    @Synchronized
    private fun read(request: RecordedRequest): MockResponse {
        val current = row ?: return json(200, "null")
        val since = request.url.queryParameter("since")
        if (since != null && since == updatedAt) return json(200, """{"unchanged":true,"updatedAt":"$since"}""")
        return json(200, current.toString())
    }

    @Synchronized
    private fun save(request: RecordedRequest): MockResponse {
        val body = KimaJson.parseToJsonElement(request.body!!.utf8()).jsonObject
        val base = body.text("baseUpdatedAt")
        val stored = row
        if (base != null && stored != null && base != updatedAt) {
            return json(409, """{"error":"Playback state changed on another device","updatedAt":"$updatedAt"}""")
        }
        val queueGiven = body["queue"] is JsonArray
        val queue = if (queueGiven) (body["queue"] as JsonArray).takeIf { it.isNotEmpty() } else stored?.get("queue") as? JsonArray
        val length = queue?.size ?: 0
        val index = body["currentIndex"]?.jsonPrimitive?.intOrNull
        val itemChanged = stored != null && body.containsKey("trackId") && body.text("trackId") != stored.text("trackId")
        val next = buildJsonObject {
            put("playbackType", body.text("playbackType") ?: "track")
            put("trackId", if (body.containsKey("trackId")) body["trackId"] ?: JsonNull else stored?.get("trackId") ?: JsonNull)
            put("queue", queue ?: JsonNull)
            put("currentIndex", (index ?: stored?.get("currentIndex")?.jsonPrimitive?.intOrNull ?: 0).coerceIn(0, (length - 1).coerceAtLeast(0)))
            put("isShuffle", body["isShuffle"]?.jsonPrimitive?.booleanOrNull ?: stored?.get("isShuffle")?.jsonPrimitive?.booleanOrNull ?: false)
            put("position", body["position"]?.jsonPrimitive?.longOrNull ?: if (itemChanged) 0 else stored?.get("position")?.jsonPrimitive?.longOrNull ?: 0)
            put("changedBy", if (body.containsKey("changedBy")) body["changedBy"] ?: JsonNull else if (itemChanged) JsonNull else stored?.get("changedBy") ?: JsonNull)
            put("updatedAt", stamp())
        }
        row = next
        val answer = JsonObject(next - "queue")
        onSaved(updatedAt!!)
        return json(200, answer.toString())
    }

    private fun stamp() = "2026-01-01T12:00:00.%03dZ".format(++version)

    private fun JsonObject.text(name: String): String? = (this[name] as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun put(name: String, value: JsonElement) = name to value

    override fun close() = kima.close()
}
