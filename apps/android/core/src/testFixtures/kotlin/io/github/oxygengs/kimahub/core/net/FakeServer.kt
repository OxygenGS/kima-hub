package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.Fixtures
import java.io.Closeable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate

/** A local stand-in for a Kima server: routes answer with fixtures or with what a test gives them. */
class FakeServer(certificate: HeldCertificate? = null) : Closeable {
    val server = MockWebServer()
    val requests = CopyOnWriteArrayList<RecordedRequest>()
    private val routes = ConcurrentHashMap<String, (RecordedRequest) -> MockResponse>()
    private val others = CopyOnWriteArrayList<(RecordedRequest) -> MockResponse?>()

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                requests += request
                val handler = routes["${request.method} ${request.url.encodedPath}"]
                return handler?.invoke(request) ?: others.firstNotNullOfOrNull { it(request) } ?: json(404, """{"error":"Not found"}""")
            }
        }
        if (certificate != null) {
            server.useHttps(HandshakeCertificates.Builder().heldCertificate(certificate).build().sslSocketFactory())
        }
        server.start()
    }

    val address: ServerAddress get() = ServerAddress.of(server.url("/"))

    fun on(method: String, path: String, handler: (RecordedRequest) -> MockResponse) {
        routes["$method $path"] = handler
    }

    /** For paths with an id in them: asked when no route has the exact path; null passes the request on. */
    fun otherwise(handler: (RecordedRequest) -> MockResponse?) {
        others += handler
    }

    /** Answers a route with the server's own example answer. */
    fun fixture(method: String, path: String, name: String) = on(method, path) { json(Fixtures.status(name), Fixtures.body(name)) }

    fun requestsTo(path: String): List<RecordedRequest> = requests.filter { it.url.encodedPath == path }

    override fun close() = server.close()

    companion object {
        fun json(code: Int, body: String): MockResponse =
            MockResponse.Builder().code(code).addHeader("Content-Type", "application/json; charset=utf-8").body(body).build()

        fun selfSigned(vararg names: String): HeldCertificate =
            HeldCertificate.Builder().commonName(names.first()).apply { names.forEach { addSubjectAlternativeName(it) } }.build()
    }
}

val testIdentity = ClientIdentity(appVersion = "0.1.0-test")

fun testConnections(base: okhttp3.OkHttpClient = ConnectionFactory.baseClient()) = ConnectionFactory(base, testIdentity)
