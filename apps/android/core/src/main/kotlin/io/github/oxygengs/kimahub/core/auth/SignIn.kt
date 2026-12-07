package io.github.oxygengs.kimahub.core.auth

import io.github.oxygengs.kimahub.core.contract.CreateKeyRequest
import io.github.oxygengs.kimahub.core.contract.LinkRequest
import io.github.oxygengs.kimahub.core.contract.LoginRequest
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.attempt
import java.security.SecureRandom

sealed interface LinkResult {
    data class Linked(val credentials: Credentials) : LinkResult

    /** No such code on this server. */
    data object WrongCode : LinkResult

    /** The owner pressed "deny". */
    data object Denied : LinkResult

    /** The code is past its five minutes, or was used already. A new one is needed. */
    data object CodeSpent : LinkResult

    /** Another device is waiting on the same code. */
    data object Busy : LinkResult

    /** Nobody approved in the time the app was willing to wait. */
    data object NoAnswer : LinkResult

    data class Failed(val failure: Failure) : LinkResult
}

/**
 * Links this device with a code from the web app's "Link a device" page. The app never sees a password:
 * the person approves in the web app, where they are already signed in, and the app receives a key of
 * its own.
 */
class DeviceLinker(
    private val random: SecureRandom = SecureRandom(),
    private val now: () -> Long = System::currentTimeMillis,
) {
    /** Four digits shown on both screens, so the owner approves this device and not a stranger's. */
    fun newPairingNumber(): String = "%04d".format(random.nextInt(10_000))

    /**
     * Waits until the owner approves or denies. The server ends each wait after about 45 seconds; the
     * app asks again until [patienceMillis] have passed. Cancelling the coroutine tells the server the
     * app has left.
     */
    suspend fun link(
        connection: ServerConnection,
        code: String,
        deviceName: String,
        pairingNumber: String,
        patienceMillis: Long = 5 * 60_000L,
    ): LinkResult {
        val started = now()
        while (true) {
            when (val answer = attempt { connection.api.verifyLink(LinkRequest(code, deviceName, pairingNumber)) }) {
                is Outcome.Ok -> return LinkResult.Linked(
                    Credentials(
                        server = connection.address.display,
                        pin = connection.pin,
                        apiKey = answer.value.apiKey,
                        apiKeyId = answer.value.apiKeyId,
                        userId = answer.value.userId,
                        username = answer.value.username,
                        deviceName = deviceName,
                    ),
                )
                is Outcome.Failed -> {
                    val http = answer.failure as? Failure.Http ?: return LinkResult.Failed(answer.failure)
                    when (http.status) {
                        408 -> if (now() - started >= patienceMillis) return LinkResult.NoAnswer
                        404 -> return LinkResult.WrongCode
                        403 -> return LinkResult.Denied
                        409 -> return LinkResult.Busy
                        400 -> return LinkResult.CodeSpent
                        else -> return LinkResult.Failed(http)
                    }
                }
            }
        }
    }
}

sealed interface PasswordResult {
    data class SignedIn(val credentials: Credentials) : PasswordResult

    /** The account uses two-factor: ask for the code (or a recovery code) and call again with it. */
    data object NeedsSecondFactor : PasswordResult

    data object WrongPassword : PasswordResult
    data object WrongSecondFactor : PasswordResult
    data object TooManyAttempts : PasswordResult
    data class Failed(val failure: Failure) : PasswordResult
}

/**
 * The fallback for someone with only the phone at hand. The password and the short-lived token it buys
 * exist in memory for the length of this call: the token is used once, to create a key named after the
 * device, and neither is ever written anywhere.
 */
class PasswordSignIn {
    suspend fun signIn(
        connection: ServerConnection,
        username: String,
        password: String,
        secondFactor: String?,
        deviceName: String,
    ): PasswordResult {
        val factor = secondFactor?.trim()?.takeIf { it.isNotEmpty() }
        val login = when (val answer = attempt { connection.api.login(LoginRequest(username.trim(), password, factor)) }) {
            is Outcome.Ok -> answer.value
            is Outcome.Failed -> return when ((answer.failure as? Failure.Http)?.status) {
                401 -> if (factor != null) PasswordResult.WrongSecondFactor else PasswordResult.WrongPassword
                429 -> PasswordResult.TooManyAttempts
                else -> PasswordResult.Failed(answer.failure)
            }
        }
        val token = login.token
        if (token == null) {
            return if (login.requires2FA) PasswordResult.NeedsSecondFactor else PasswordResult.Failed(Failure.BadAnswer(IllegalStateException("No token")))
        }
        return when (val created = attempt { connection.api.createKey("Bearer $token", CreateKeyRequest(deviceName)) }) {
            is Outcome.Ok -> PasswordResult.SignedIn(
                Credentials(
                    server = connection.address.display,
                    pin = connection.pin,
                    apiKey = created.value.apiKey,
                    apiKeyId = created.value.id,
                    userId = login.user?.id.orEmpty(),
                    username = login.user?.username ?: username.trim(),
                    deviceName = deviceName,
                ),
            )
            is Outcome.Failed -> PasswordResult.Failed(created.failure)
        }
    }
}
