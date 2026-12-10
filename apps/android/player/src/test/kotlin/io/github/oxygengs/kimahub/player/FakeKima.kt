package io.github.oxygengs.kimahub.player

import java.io.Closeable
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okio.Buffer

/** A stand-in server for the player: streams generated silence, records plays and prewarm requests. */
class FakeKima : Closeable {
    val server = MockWebServer()
    val requests = CopyOnWriteArrayList<RecordedRequest>()

    /** Track ids that answer with an error status instead of audio. */
    val broken = ConcurrentHashMap<String, Int>()

    /** What the server measured, for tracks that are asked about. */
    val loudness = ConcurrentHashMap<String, Double>()
    private val saved = java.util.concurrent.atomic.AtomicInteger()

    /** A status the server answers a play report with instead of recording it. Null: it records. */
    @Volatile
    var refusePlays: Int? = null

    /** The account's saved queue as another device left it, as the server would answer it. Null: nothing is saved. */
    @Volatile
    var onAnotherDevice: String? = null

    /** What Flow answers, one batch of track ids per request. Nothing left: an empty batch. */
    val flowBatches = java.util.concurrent.ConcurrentLinkedQueue<List<String>>()

    /** How long the audio of an episode (by its id) or of a book's file (by "<bookId>/<index>") is. Not said: [SECONDS]. */
    val spokenSeconds = ConcurrentHashMap<String, Int>()

    /**
     * How a saved place in an episode or a book is answered: null takes it, a status refuses it, and
     * [NO_ANSWER] drops the connection as a server out of reach would.
     */
    @Volatile
    var placeAnswer: Int? = null

    /** Further routes a test adds, asked before the ones below; null passes the request on. */
    val others = CopyOnWriteArrayList<(RecordedRequest) -> MockResponse?>()

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                requests += request
                others.firstNotNullOfOrNull { it(request) }?.let { return it }
                val path = request.url.encodedPath
                val stream = Regex("^/api/library/tracks/([^/]+)/stream$").find(path)
                val episode = Regex("^/api/podcasts/([^/]+)/episodes/([^/]+)/stream$").find(path)
                val book = Regex("^/api/audiobooks/([^/]+)/stream$").find(path)
                return when {
                    episode != null -> audio(spokenSeconds[episode.groupValues[2]] ?: SECONDS, broken[episode.groupValues[2]])
                    book != null -> {
                        val file = "${book.groupValues[1]}/${request.url.queryParameter("trackIndex") ?: "-"}"
                        audio(spokenSeconds[file] ?: SECONDS, broken[file])
                    }
                    path.endsWith("/progress") && request.method == "POST" -> when (val answer = placeAnswer) {
                        null -> json(200, """{"success":true,"progress":{"currentTime":0,"progress":0,"isFinished":false}}""")
                        NO_ANSWER -> MockResponse.Builder().onResponseStart(mockwebserver3.SocketEffect.CloseSocket()).build()
                        else -> json(answer, """{"error":"Not taken"}""")
                    }
                    stream != null -> {
                        val id = stream.groupValues[1]
                        broken[id]?.let { return json(it, """{"error":"Audio file not found"}""") }
                        MockResponse.Builder().code(200).addHeader("Content-Type", "audio/wav").addHeader("Accept-Ranges", "bytes")
                            .body(Buffer().write(silentWav(SECONDS))).build()
                    }
                    path == "/api/plays" -> refusePlays?.let { json(it, """{"error":"Not a play"}""") } ?: json(200, """{"recorded":true,"playId":"p"}""")
                    path == "/api/library/tracks/loudness" -> {
                        val asked = request.url.queryParameter("ids").orEmpty().split(",").filter { it.isNotEmpty() }
                        json(200, """{"tracks":[${asked.joinToString(",") { """{"id":"$it","loudness":${loudness[it]}}""" }}]}""")
                    }
                    path == "/api/playback-state" && request.method == "GET" -> json(200, onAnotherDevice ?: "null")
                    path == "/api/playback-state" -> json(200, """{"playbackType":"track","updatedAt":"2026-01-01T12:00:00.${"%03d".format(saved.incrementAndGet())}Z"}""")
                    path == "/api/vibe/flow" -> {
                        val tracks = flowBatches.poll().orEmpty().joinToString(",") {
                            """{"id":"$it","title":"Title $it","duration":$SECONDS,"artist":{"id":"ar","name":"Artist"},"album":{"id":"al","title":"Album","coverArt":null},"reason":"similar","feedback":null}"""
                        }
                        json(200, """{"seedTrackId":null,"tracks":[$tracks]}""")
                    }
                    path.endsWith("/prewarm") -> json(202, """{"ok":true}""")
                    else -> json(404, """{"error":"Not found"}""")
                }
            }
        }
        server.start()
    }

    private fun audio(seconds: Int, status: Int?): MockResponse = status?.let { json(it, """{"error":"Audio file not found"}""") }
        ?: MockResponse.Builder().code(200).addHeader("Content-Type", "audio/wav").addHeader("Accept-Ranges", "bytes").body(Buffer().write(silentWav(seconds))).build()

    /** The places in episodes and books the server was told: the path and what was sent. */
    fun places(): List<Pair<String, String>> = requests.filter { it.url.encodedPath.endsWith("/progress") && it.method == "POST" }.map { it.url.encodedPath to it.body!!.utf8() }

    fun streams(): List<RecordedRequest> = requests.filter { it.url.encodedPath.endsWith("/stream") }
    fun savedStates(): List<String> = requests.filter { it.url.encodedPath == "/api/playback-state" && it.method == "POST" }.map { it.body!!.utf8() }
    fun flowRequests(): List<String> = requests.filter { it.url.encodedPath == "/api/vibe/flow" }.map { it.body!!.utf8() }
    fun plays(): List<String> = requests.filter { it.url.encodedPath == "/api/plays" }.map { it.body!!.utf8() }
    fun prewarms(): List<String> = requests.filter { it.url.encodedPath.endsWith("/prewarm") }.map { it.url.encodedPath + "?" + it.url.encodedQuery }

    override fun close() = server.close()

    companion object {
        const val SECONDS = 4
        const val NO_ANSWER = -1

        fun json(code: Int, body: String): MockResponse =
            MockResponse.Builder().code(code).addHeader("Content-Type", "application/json").body(body).build()

        /** Silence: 8 kHz, mono, 16 bit. */
        fun silentWav(seconds: Int): ByteArray {
            val sampleRate = 8000
            val dataSize = sampleRate * 2 * seconds
            val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
            header.put("RIFF".toByteArray()).putInt(36 + dataSize).put("WAVE".toByteArray())
            header.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(sampleRate).putInt(sampleRate * 2).putShort(2).putShort(16)
            header.put("data".toByteArray()).putInt(dataSize)
            return header.array() + ByteArray(dataSize)
        }
    }
}
