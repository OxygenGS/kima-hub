package io.github.oxygengs.kimahub.work

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import dagger.hilt.android.EntryPointAccessors
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome

/**
 * Brings the device and the server in step when there is a connection: what was done without one is
 * sent, the hearts are read again, and what is saved is compared with what the server now has.
 *
 * Downloads that were given up on are tried again only when the server was really reached here;
 * without that they would fail the same way and be given up on once more.
 */
class SyncWorker(context: Context, parameters: WorkerParameters, private val reach: WorkReach) : CoroutineWorker(context, parameters) {
    /** The constructor the system uses. */
    constructor(context: Context, parameters: WorkerParameters) :
        this(context, parameters, EntryPointAccessors.fromApplication(context.applicationContext, WorkReach::class.java))

    override suspend fun doWork(): Result {
        // First, so that whatever is put in the outbox from here on gets a run of its own behind this one.
        reach.work().syncStarted()
        val sessions = reach.sessions()
        sessions.start()
        if (sessions.current == null) return Result.success()
        // What the account may do, the permission to keep music among it, before anything acts on it.
        sessions.refreshAccount()

        val sent = reach.outbox().flush()
        // After the outbox, so that the hearts read here already hold what was just sent.
        reach.likes().load(force = true)
        val compared = reach.offlineSync().run()
        if (!sent.unreachable() && !compared.unreachable()) reach.offline().retryFailed()
        return if (sent.unreachable() || compared.unreachable()) Result.retry() else Result.success()
    }

    private fun Outcome<Unit>.unreachable(): Boolean = this is Outcome.Failed && failure is Failure.Unreachable
}
