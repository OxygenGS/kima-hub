package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.ErrorWire
import io.github.oxygengs.kimahub.core.contract.KimaJson
import java.io.IOException
import java.security.cert.CertPathValidatorException
import java.security.cert.CertificateException
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLPeerUnverifiedException
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.serialization.SerializationException
import retrofit2.HttpException

/** Why a request to the server gave no usable answer. */
sealed interface Failure {
    /** No connection, no route, a timeout: the server could not be reached. */
    data class Unreachable(val cause: IOException) : Failure

    /** The server's certificate was not accepted. */
    data class Untrusted(val cause: IOException) : Failure

    /** The server answered with an error. [message] is its own text, [code] its machine-readable code if any. */
    data class Http(val status: Int, val message: String? = null, val code: String? = null) : Failure

    /** An answer that is not what a Kima Hub server sends. */
    data class BadAnswer(val cause: Throwable) : Failure
}

sealed interface Outcome<out T> {
    data class Ok<T>(val value: T) : Outcome<T>
    data class Failed(val failure: Failure) : Outcome<Nothing>

    fun valueOrNull(): T? = (this as? Ok)?.value
}

inline fun <T, R> Outcome<T>.map(transform: (T) -> R): Outcome<R> = when (this) {
    is Outcome.Ok -> Outcome.Ok(transform(value))
    is Outcome.Failed -> this
}

/** Runs one API call and turns everything that can go wrong into a [Failure]. Cancellation passes through. */
suspend fun <T> attempt(call: suspend () -> T): Outcome<T> = try {
    Outcome.Ok(call())
} catch (cancelled: CancellationException) {
    throw cancelled
} catch (error: HttpException) {
    val body = runCatching { error.response()?.errorBody()?.string() }.getOrNull()
    val parsed = body?.let { runCatching { KimaJson.decodeFromString<ErrorWire>(it) }.getOrNull() }
    Outcome.Failed(Failure.Http(error.code(), parsed?.error, parsed?.code))
} catch (error: SerializationException) {
    Outcome.Failed(Failure.BadAnswer(error))
} catch (error: IOException) {
    Outcome.Failed(if (error.isAboutTrust()) Failure.Untrusted(error) else Failure.Unreachable(error))
} catch (error: IllegalArgumentException) {
    // Retrofit's converter reports a body that is not the expected JSON this way.
    Outcome.Failed(Failure.BadAnswer(error))
}

/**
 * True when a TLS failure is about who the server is, not about the connection itself.
 *
 * A name can lead to several addresses, an IPv6 and an IPv4 one for instance, and they are tried one
 * after the other. When one of them cannot be reached and another presents a certificate that is not
 * trusted, the error that is thrown may be the unreachable one, with the other attached to it. The
 * certificate is what the person has to hear about, so the attached errors are looked at too, also
 * when the whole error arrives wrapped in another.
 */
fun IOException.isAboutTrust(): Boolean =
    generateSequence<Throwable>(this) { it.cause }.take(8).any { link -> link.saysUntrusted() || link.suppressed.any { it.saysUntrusted() } }

private fun Throwable.saysUntrusted(): Boolean {
    if (this is SSLPeerUnverifiedException) return true
    if (this !is SSLHandshakeException) return false
    return generateSequence<Throwable>(this) { it.cause }.take(8).any { it is CertificateException || it is CertPathValidatorException }
}
