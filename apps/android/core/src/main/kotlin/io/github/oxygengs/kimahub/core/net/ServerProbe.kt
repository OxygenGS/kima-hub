package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.ClientInfoWire
import io.github.oxygengs.kimahub.core.contract.HealthWire
import io.github.oxygengs.kimahub.core.contract.KimaJson
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request

/** What the app learned about an address before anyone signs in. */
sealed interface ProbeResult {
    /** A Kima Hub server this app can work with. [address] is where it really lives, after any redirect. */
    data class Found(val address: ServerAddress, val pin: String?, val info: ClientInfoWire) : ProbeResult

    /** Something answered, but the app cannot work with it. [why] is never [Compat.Works]. */
    data class Incompatible(val address: ServerAddress, val why: Compat) : ProbeResult

    /**
     * The server's certificate is not one the system trusts. [certificate] is what it presented, to show
     * and ask about. [changed] is true when another certificate had been accepted for this server before.
     */
    data class Untrusted(val address: ServerAddress, val certificate: ServerCertificate?, val changed: Boolean) : ProbeResult

    data class Unreachable(val address: ServerAddress, val cause: IOException) : ProbeResult
}

class ServerProbe(
    private val connections: ConnectionFactory,
    private val certificates: CertificateReader = HandshakeCertificateReader(),
) {
    /**
     * Tries [candidates] in order (see [AddressRules.read]) and stops at the first server found. An `https`
     * address whose certificate is not trusted also stops the search: the person is asked about it, and
     * `http` is not tried behind their back. When nothing is found, the most telling result is returned.
     */
    suspend fun find(candidates: List<ServerAddress>): ProbeResult {
        var best: ProbeResult? = null
        for (candidate in candidates) {
            when (val result = check(candidate)) {
                is ProbeResult.Found, is ProbeResult.Untrusted -> return result
                is ProbeResult.Incompatible ->
                    if (result.why != Compat.NotKimaHub) return result else if (best !is ProbeResult.Incompatible) best = result
                is ProbeResult.Unreachable -> if (best == null) best = result
            }
        }
        return best ?: error("No address to try")
    }

    /** Asks one address who it is. [pin] is the certificate accepted for it earlier, if any. */
    suspend fun check(address: ServerAddress, pin: String? = null): ProbeResult = withContext(Dispatchers.IO) {
        // Asking who is there must not take long: an address that stays silent is given up on, so the
        // next one can be tried and the person is not left looking at a spinner.
        val http = connections.open(address, pin).http.newBuilder()
            .connectTimeout(CONNECT_SECONDS, TimeUnit.SECONDS)
            .readTimeout(ANSWER_SECONDS, TimeUnit.SECONDS)
            .callTimeout(CONNECT_SECONDS + ANSWER_SECONDS, TimeUnit.SECONDS)
            .build()
        try {
            val answer = fetch(http, address.resolve(INFO_PATH))
            val info = answer.json?.let { runCatching { KimaJson.decodeFromJsonElement(ClientInfoWire.serializer(), it) }.getOrNull() }
                ?.takeIf { answer.status == 200 && it.product.isNotEmpty() }
            val health = if (info == null) healthVersion(http, address) else null
            when (val compat = Compat.judge(info, health)) {
                Compat.Works -> ProbeResult.Found(homeOf(answer.finalUrl) ?: address, pin, info!!)
                else -> ProbeResult.Incompatible(address, compat)
            }
        } catch (error: IOException) {
            if (error.isAboutTrust()) {
                ProbeResult.Untrusted(address, certificates.read(address), changed = pin != null)
            } else {
                ProbeResult.Unreachable(address, error)
            }
        }
    }

    /** An older Kima has no client contract but does tell its version. */
    private suspend fun healthVersion(http: OkHttpClient, address: ServerAddress): String? = try {
        val json = fetch(http, address.resolve("api/health")).json ?: return null
        val health = KimaJson.decodeFromJsonElement(HealthWire.serializer(), json)
        health.version?.takeIf { json.containsKey("status") && it.isNotBlank() }
    } catch (_: IOException) {
        null
    } catch (_: IllegalArgumentException) {
        null
    }

    private class Answer(val status: Int, val json: JsonObject?, val finalUrl: HttpUrl)

    private suspend fun fetch(http: OkHttpClient, url: HttpUrl): Answer =
        http.newCall(Request.Builder().url(url).header("Accept", "application/json").build()).await().use { response ->
            // A page of any size may answer here; a Kima answer is a few hundred bytes.
            val text = response.peekBody(64 * 1024).string()
            Answer(response.code, runCatching { KimaJson.parseToJsonElement(text).jsonObject }.getOrNull(), response.request.url)
        }

    /** A server that redirects (to `https`, or to its real name) is kept under the address it ended on. */
    private fun homeOf(finalUrl: HttpUrl): ServerAddress? {
        val path = finalUrl.encodedPath
        if (!path.endsWith("/$INFO_PATH")) return null
        return ServerAddress.of(finalUrl.newBuilder().encodedPath(path.removeSuffix(INFO_PATH)).build())
    }

    private companion object {
        const val INFO_PATH = "api/client/info"
        const val CONNECT_SECONDS = 6L
        const val ANSWER_SECONDS = 10L
    }
}
