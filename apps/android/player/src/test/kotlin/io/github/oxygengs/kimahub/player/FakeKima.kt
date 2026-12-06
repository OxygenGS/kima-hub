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

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                requests += request
                val path = request.url.encodedPath
                val stream = Regex("^/api/library/tracks/([^/]+)/stream$").find(path)
                return when {
                    stream != null -> {
                        val id = stream.groupValues[1]
                        broken[id]?.let { return json(it, """{"error":"Audio file not found"}""") }
                        MockResponse.Builder().code(200).addHeader("Content-Type", "audio/wav").addHeader("Accept-Ranges", "bytes")
                            .body(Buffer().write(silentWav(SECONDS))).build()
                    }
                    path == "/api/plays" -> json(200, """{"recorded":true,"playId":"p"}""")
                    path.endsWith("/prewarm") -> json(202, """{"ok":true}""")
                    else -> json(404, """{"error":"Not found"}""")
                }
            }
        }
        server.start()
    }

    fun streams(): List<RecordedRequest> = requests.filter { it.url.encodedPath.endsWith("/stream") }
    fun plays(): List<String> = requests.filter { it.url.encodedPath == "/api/plays" }.map { it.body!!.utf8() }
    fun prewarms(): List<String> = requests.filter { it.url.encodedPath.endsWith("/prewarm") }.map { it.url.encodedPath + "?" + it.url.encodedQuery }

    override fun close() = server.close()

    companion object {
        const val SECONDS = 4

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
