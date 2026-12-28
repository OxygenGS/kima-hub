package io.github.oxygengs.kimahub.core.session

import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.PendingRevocation
import io.github.oxygengs.kimahub.core.contract.toAccount
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.net.ConnectionFactory
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.ServerAddress
import io.github.oxygengs.kimahub.core.net.ServerConnection
import io.github.oxygengs.kimahub.core.net.attempt
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** A device linked to a server: the connection that carries its key, and what is known about the account. */
class Session internal constructor(
    val connection: ServerConnection,
    val credentials: Credentials,
    internal val accountState: MutableStateFlow<Account>,
) {
    val account: StateFlow<Account> = accountState.asStateFlow()
}

sealed interface SessionState {
    /** The credential file has not been read yet. */
    data object Starting : SessionState

    data class SignedOut(val why: Reason = Reason.NotLinked) : SessionState

    data class SignedIn(val session: Session) : SessionState

    enum class Reason {
        NotLinked,

        /** The person signed out on this device. */
        SignedOut,

        /** The server refused the key: the device was removed in the web app. */
        Revoked,
    }
}

/** Something that holds data of the signed-in account and must let go of it when the link ends. */
fun interface SessionCleanup {
    suspend fun clear()
}

/**
 * The single owner of "is this device linked, and to what". Reads the stored key at start, hands out the
 * connection, and ends the session when the person signs out or the server refuses the key.
 */
class SessionRepository(
    private val store: CredentialStore,
    private val connections: ConnectionFactory,
    private val cleanups: () -> Set<SessionCleanup>,
    private val scope: CoroutineScope,
    private val io: CoroutineDispatcher = Dispatchers.IO,
    /** How long after a refused request the server is asked again before the link is ended. */
    private val confirmDelayMillis: Long = 2_000L,
) {
    private val mutex = Mutex()
    private val mutableState = MutableStateFlow<SessionState>(SessionState.Starting)
    val state: StateFlow<SessionState> = mutableState.asStateFlow()

    val current: Session? get() = (mutableState.value as? SessionState.SignedIn)?.session

    /** Reads the stored link. Safe to call more than once. */
    suspend fun start() {
        mutex.withLock {
            if (mutableState.value != SessionState.Starting) return
            val vault = withContext(io) { store.read() }
            val credentials = vault.credentials
            val address = credentials?.let { ServerAddress.stored(it.server) }
            mutableState.value = if (credentials != null && address != null) {
                SessionState.SignedIn(open(credentials, address, vault.account))
            } else {
                SessionState.SignedOut()
            }
        }
        scope.launch { retryRevocations() }
        if (current != null) scope.launch { refreshAccount() }
    }

    /** Takes a freshly obtained key into use and stores it. Throws when it cannot be stored safely. */
    suspend fun adopt(credentials: Credentials) {
        val address = requireNotNull(ServerAddress.stored(credentials.server)) { "Not a server address" }
        mutex.withLock {
            withContext(io) { store.update { it.copy(credentials = credentials, account = null) } }
            mutableState.value = SessionState.SignedIn(open(credentials, address, null))
        }
        refreshAccount()
    }

    /**
     * The server now presents another certificate (a renewed one of the owner's own) and the person
     * accepted it: the link stays, and from here on only [pin] is trusted for it. Null goes back to the
     * system's own judgement, for a server that moved to a certificate every device knows.
     */
    suspend fun acceptCertificate(pin: String?) {
        mutex.withLock {
            val session = current ?: return
            val credentials = session.credentials.copy(pin = pin)
            val address = ServerAddress.stored(credentials.server) ?: return
            withContext(io) { store.update { it.copy(credentials = credentials) } }
            mutableState.value = SessionState.SignedIn(open(credentials, address, session.account.value))
        }
        refreshAccount()
    }

    /** Asks the server who this is and what they may do. A refused key ends the session by itself. */
    suspend fun refreshAccount(): Outcome<Account> {
        val session = current ?: return Outcome.Failed(Failure.Http(401))
        val result = attempt { session.connection.api.bootstrap().toAccount() }
        if (result is Outcome.Ok && current === session) {
            session.accountState.value = result.value
            withContext(io) { runCatching { store.update { if (it.credentials == session.credentials) it.copy(account = result.value) else it } } }
        }
        return result
    }

    /**
     * Signs out on this device: the key is removed from the server, then from the phone. Without a
     * connection the phone's copy still goes at once, and the server is told later.
     */
    suspend fun signOut() {
        val session = current ?: return
        val removed = withTimeoutOrNull(SIGN_OUT_PATIENCE_MILLIS) { attempt { session.connection.api.removeCurrentKey() } }
        val serverKnows = removed is Outcome.Ok || (removed as? Outcome.Failed)?.failure.let { it is Failure.Http && it.status in setOf(401, 404) }
        end(session, SessionState.Reason.SignedOut, rememberToRevoke = !serverKnows)
    }

    private suspend fun end(session: Session, why: SessionState.Reason, rememberToRevoke: Boolean) {
        mutex.withLock {
            if (current !== session) return
            val credentials = session.credentials
            withContext(io) {
                runCatching {
                    store.update { vault ->
                        val pending = if (rememberToRevoke) {
                            vault.pendingRevocations + PendingRevocation(credentials.server, credentials.pin, credentials.apiKey)
                        } else {
                            vault.pendingRevocations
                        }
                        vault.copy(credentials = null, account = null, pendingRevocations = pending)
                    }
                }
            }
            mutableState.value = SessionState.SignedOut(why)
        }
        cleanups().forEach { runCatching { it.clear() } }
    }

    /** Tells servers about keys that were removed here while they could not be reached. */
    suspend fun retryRevocations() {
        val pending = withContext(io) { store.read().pendingRevocations }
        for (revocation in pending) {
            val address = ServerAddress.stored(revocation.server)
            val done = address == null || when (val result = attempt { connections.open(address, revocation.pin, key = { revocation.apiKey }).api.removeCurrentKey() }) {
                is Outcome.Ok -> true
                // Refused or unknown: the key is already gone on the server.
                is Outcome.Failed -> (result.failure as? Failure.Http)?.status in setOf(401, 404)
            }
            if (done) withContext(io) { runCatching { store.update { it.copy(pendingRevocations = it.pendingRevocations - revocation) } } }
        }
    }

    private fun open(credentials: Credentials, address: ServerAddress, account: Account?): Session {
        val connection = connections.open(
            address = address,
            pin = credentials.pin,
            key = { credentials.apiKey },
            onRejected = { rejected -> scope.launch { onRejected(rejected) } },
        )
        return Session(connection, credentials, MutableStateFlow(account ?: Account(userId = credentials.userId, username = credentials.username)))
    }

    /**
     * One "401" does not end the link. Ending it deletes every download and every change not sent yet, and
     * a server whose database is restarting, or a proxy in front of it, can answer 401 for a moment while
     * the key is fine. So the server is asked once more, a little later, who this is: only a second
     * refusal, of that question, means the device was removed. Anything else leaves the link as it is.
     */
    private suspend fun onRejected(key: String) {
        val session = current ?: return
        if (session.credentials.apiKey != key) return
        // The question below is refused through this same path; its answer is read here, not there.
        if (!confirming.compareAndSet(false, true)) return
        try {
            delay(confirmDelayMillis)
            if (current !== session) return
            val answer = attempt { session.connection.api.bootstrap() }
            val refusedAgain = ((answer as? Outcome.Failed)?.failure as? Failure.Http)?.status == 401
            if (refusedAgain) end(session, SessionState.Reason.Revoked, rememberToRevoke = false)
        } finally {
            confirming.set(false)
        }
    }

    private val confirming = AtomicBoolean(false)

    private companion object {
        const val SIGN_OUT_PATIENCE_MILLIS = 8_000L
    }
}
