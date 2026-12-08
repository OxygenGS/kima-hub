package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.ClientInfoWire

/** The contract level this app was built for, and the oldest it can still work with. */
object AppContract {
    const val PRODUCT = "kima-hub"
    const val API_LEVEL = 3
    /** Level 1 was never part of a server release; the first server with a contract has level 2. */
    const val MIN_SERVER_API_LEVEL = 2

    /** The first server release that answers `/api/client/info`. Shown when a server is too old. */
    const val FIRST_SERVER_VERSION = "1.43"
}

/** Whether this app and a server can work together. See "How the app behaves" in docs/apps/ARCHITECTURE.md. */
sealed interface Compat {
    data object Works : Compat

    /** The address answers, but not as a Kima Hub server. */
    data object NotKimaHub : Compat

    /** A Kima from before the client contract, or one below the app's minimum. */
    data class ServerTooOld(val serverVersion: String?) : Compat

    /** The server no longer accepts this app's level. */
    data object AppTooOld : Compat

    companion object {
        /** [info] is null when the server has no `/api/client/info`. */
        fun judge(info: ClientInfoWire?, healthVersion: String? = null): Compat = when {
            info == null -> if (healthVersion != null) ServerTooOld(healthVersion) else NotKimaHub
            info.product != AppContract.PRODUCT -> NotKimaHub
            info.apiLevel < AppContract.MIN_SERVER_API_LEVEL -> ServerTooOld(info.version.ifBlank { null })
            info.minClientApiLevel > AppContract.API_LEVEL -> AppTooOld
            else -> Works
        }
    }
}
