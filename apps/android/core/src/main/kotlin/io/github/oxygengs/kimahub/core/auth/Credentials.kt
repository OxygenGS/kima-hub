package io.github.oxygengs.kimahub.core.auth

import io.github.oxygengs.kimahub.core.model.Account
import kotlinx.serialization.Serializable

/** What links this device to a server. The key is the only secret, and the password is never part of it. */
@Serializable
data class Credentials(
    val server: String,
    /** The certificate accepted for this server, when it is not one the system trusts. */
    val pin: String? = null,
    val apiKey: String,
    val apiKeyId: String? = null,
    val userId: String,
    val username: String,
    val deviceName: String,
) {
    override fun toString(): String = "Credentials(server=$server, username=$username, apiKey=<hidden>)"
}

/** A key that was removed from this device while the server could not be told. */
@Serializable
data class PendingRevocation(val server: String, val pin: String? = null, val apiKey: String) {
    override fun toString(): String = "PendingRevocation(server=$server, apiKey=<hidden>)"
}

/** Everything the credential file holds. The account is kept so the app can start without the network. */
@Serializable
data class Vault(
    val credentials: Credentials? = null,
    val account: Account? = null,
    val pendingRevocations: List<PendingRevocation> = emptyList(),
)
