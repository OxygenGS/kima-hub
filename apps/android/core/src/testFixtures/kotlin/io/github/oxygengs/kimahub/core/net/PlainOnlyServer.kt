package io.github.oxygengs.kimahub.core.net

import java.io.Closeable
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.concurrent.thread
import okhttp3.HttpUrl.Companion.toHttpUrl

/**
 * A port that speaks only plain `http`, the way a real Kima does: an attempt to start `https` on it is
 * answered with "400" and a closed connection at once, and every `http` request gets [body].
 *
 * [FakeServer] cannot stand in for this: what MockWebServer does with the first bytes of an `https`
 * connection depends on those bytes, and about one time in six it keeps the connection open.
 */
class PlainOnlyServer(private val body: String) : Closeable {
    private val socket = ServerSocket(0, 50, InetAddress.getByName("localhost"))

    val address: ServerAddress get() = ServerAddress.of("http://localhost:${socket.localPort}/".toHttpUrl())

    /** As someone types it, without a scheme. */
    val typed: String get() = "localhost:${socket.localPort}"

    init {
        thread(isDaemon = true, name = "PlainOnlyServer") {
            while (true) {
                val client = try {
                    socket.accept()
                } catch (_: IOException) {
                    return@thread
                }
                thread(isDaemon = true) { runCatching { serve(client) } }
            }
        }
    }

    private fun serve(client: Socket) = client.use {
        it.soTimeout = 5_000
        val input = it.getInputStream().buffered()
        val output = it.getOutputStream()
        input.mark(1)
        val first = input.read()
        input.reset()
        if (first == TLS_HANDSHAKE) {
            output.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n".toByteArray())
            output.flush()
            return
        }
        val reader = input.bufferedReader()
        while (true) {
            val line = reader.readLine() ?: break
            if (line.isEmpty()) break
        }
        val bytes = body.toByteArray()
        output.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n".toByteArray())
        output.write(bytes)
        output.flush()
    }

    override fun close() = socket.close()

    private companion object {
        /** The first byte of every TLS connection: the record type "handshake". */
        const val TLS_HANDSHAKE = 0x16
    }
}
