package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.CastControlRequest
import io.github.oxygengs.kimahub.core.contract.CastPlayRequest
import io.github.oxygengs.kimahub.core.contract.CastQueueRequest
import io.github.oxygengs.kimahub.core.contract.CastRefusalWire
import io.github.oxygengs.kimahub.core.contract.CastStatusWire
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.contract.toSpeaker
import io.github.oxygengs.kimahub.core.contract.toStatus
import io.github.oxygengs.kimahub.core.model.CastRefusal
import io.github.oxygengs.kimahub.core.model.CastStatus
import io.github.oxygengs.kimahub.core.model.Speaker
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.map
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import retrofit2.HttpException

/** What the server said to a request about casting. */
sealed interface CastAnswer {
    /** Done; [status] is what is being cast now. */
    data class Done(val status: CastStatus) : CastAnswer

    /**
     * The server, or the speaker through it, said no. [status] is there when the server sent what is
     * being cast along with its refusal, and has been taken over already.
     */
    data class Refused(val why: CastRefusal, val status: CastStatus? = null) : CastAnswer

    /** Nothing was learned: no connection, a server that does not answer, a proxy that answers in its place. */
    data class Failed(val failure: Failure) : CastAnswer
}

/** A status with the moment it was read, on the clock the repository was given. */
data class CastReading(val status: CastStatus, val atMillis: Long)

/** What a remote may ask of a speaker that plays. */
enum class CastCommand(internal val wire: String) { Play("play"), Pause("pause"), Next("next"), Previous("previous") }

/**
 * Playing on a speaker or a TV. The server itself plays there; this is its remote control. There is one
 * cast per account, whichever device started it, so what the web app starts is seen and stopped here too.
 *
 * Nothing is sent as an event: [refresh] asks, and whoever shows the cast asks every two seconds while
 * one is active. Offered when the account has
 * [io.github.oxygengs.kimahub.core.model.Account.supportsCast].
 *
 * [mediaBase] is the address this device reaches the server at, which the speaker fetches the music
 * from; [clock] only has to move on evenly.
 */
class Cast(
    private val api: () -> KimaApi?,
    private val mediaBase: () -> String?,
    private val clock: () -> Long,
) : SessionCleanup {
    private val mutableReading = MutableStateFlow<CastReading?>(null)

    /** What is being cast, as far as it was last heard; null before the first answer. */
    val reading: StateFlow<CastReading?> = mutableReading.asStateFlow()

    /**
     * Counts the answers that were taken over, so that a slow answer never undoes a newer one. A question
     * ("what is cast?") counts from when it was asked. A change (play, a command, stop) counts from when
     * its answer arrived: starting a cast takes many seconds, and its answer says how things stand at the
     * end of them. So a question asked before or during a change never replaces that change's answer.
     */
    private var asked = 0L
    private var adopted = 0L

    /** How many changes wait for their answer. */
    private var changing = 0

    /**
     * The speakers the server can play on, the added ones first. Takes seconds: the server looks on the
     * network while it answers. [refresh] makes it look again; [near] is this device's address on the Wi-Fi.
     */
    suspend fun speakers(refresh: Boolean = false, near: String? = null): Outcome<List<Speaker>> {
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        return attempt { signedIn.castDevices(refresh = if (refresh) "1" else null, near = near?.takeIf { it.isNotBlank() }) }
            .map { answer -> answer.devices.filter { it.id.isNotBlank() }.map { it.toSpeaker() } }
    }

    /** Asks what is being cast. A failure leaves what was known as it is. */
    suspend fun refresh(): CastAnswer = ask(change = false) { it.castStatus() }

    /**
     * Plays [trackIds] on the speaker, beginning at [startIndex] and [positionSeconds] into that track,
     * in place of whatever was being cast. At most [MOST_TRACKS] are sent: the ones from [startIndex] on
     * first. Takes up to half a minute. [repeat] (`off`, `all` or `one`) is only for a server of contract
     * level 6, see [io.github.oxygengs.kimahub.core.model.Account.castFollowsQueue].
     */
    suspend fun play(speakerId: String, trackIds: List<String>, startIndex: Int = 0, positionSeconds: Double = 0.0, repeat: String? = null): CastAnswer {
        if (trackIds.isEmpty()) return CastAnswer.Refused(CastRefusal.NothingCastable)
        val base = mediaBase()?.takeIf { it.isNotBlank() } ?: return CastAnswer.Failed(Failure.Http(401))
        val start = startIndex.coerceIn(0, trackIds.lastIndex)
        val from = start.coerceAtMost((trackIds.size - MOST_TRACKS).coerceAtLeast(0))
        val sent = trackIds.subList(from, (from + MOST_TRACKS).coerceAtMost(trackIds.size))
        val request = CastPlayRequest(
            deviceId = speakerId, trackIds = sent, startIndex = start - from,
            position = positionSeconds.coerceIn(0.0, MOST_SECONDS), mediaBase = base, repeat = repeat,
        )
        return ask { it.castPlay(request) }
    }

    /**
     * Contract level 6. Gives the speaker [trackIds] as its queue while the track it is on plays on (the
     * server looks that track up in them), and sets how the queue repeats. What is null stays as it is.
     * At most [MOST_TRACKS] are sent: the ones around [keep], the place of the track that plays.
     */
    suspend fun queue(trackIds: List<String>?, repeat: String?, keep: Int = 0): CastAnswer {
        if (trackIds == null && repeat == null) return refresh()
        if (trackIds != null && trackIds.isEmpty()) return CastAnswer.Refused(CastRefusal.NothingCastable)
        val sent = trackIds?.let { ids ->
            val from = keep.coerceIn(0, ids.lastIndex).coerceAtMost((ids.size - MOST_TRACKS).coerceAtLeast(0))
            ids.subList(from, (from + MOST_TRACKS).coerceAtMost(ids.size))
        }
        return ask { it.castQueue(CastQueueRequest(sent, repeat)) }
    }

    suspend fun command(command: CastCommand): CastAnswer = ask { it.castControl(CastControlRequest(command.wire)) }

    suspend fun seekTo(positionSeconds: Double): CastAnswer = ask { it.castControl(CastControlRequest("seek", positionSeconds.coerceAtLeast(0.0))) }

    /** [level] from 0 to 1. */
    suspend fun volume(level: Double): CastAnswer = ask { it.castControl(CastControlRequest("volume", level.coerceIn(0.0, 1.0))) }

    /** Ends the cast. Also done when nothing was being cast. */
    suspend fun stop(): CastAnswer = ask { it.castStop() }

    private suspend fun ask(change: Boolean = true, call: suspend (KimaApi) -> CastStatusWire): CastAnswer {
        val signedIn = api() ?: return CastAnswer.Failed(Failure.Http(401))
        val askedAt = synchronized(this) {
            if (change) changing++
            ++asked
        }
        var open = change
        // A change's answer is newer than every question asked before it came.
        fun turn(): Long = synchronized(this) {
            if (!change) return@synchronized askedAt
            if (open) {
                open = false
                changing--
            }
            ++asked
        }
        return try {
            val wire = call(signedIn)
            CastAnswer.Done(adopt(wire, turn(), change))
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: HttpException) {
            val body = runCatching { error.response()?.errorBody()?.string() }.getOrNull()
            val refusal = body?.let { runCatching { KimaJson.decodeFromString(CastRefusalWire.serializer(), it) }.getOrNull() }
            // Without a code the answer is not Kima's own: a proxy in front of it, or a server in trouble.
            if (refusal?.code == null) CastAnswer.Failed(Failure.Http(error.code(), refusal?.error?.takeIf { it.isNotBlank() }))
            else CastAnswer.Refused(CastRefusal.fromCode(refusal.code), refusal.status?.let { adopt(it, turn(), change) })
        } catch (error: Exception) {
            // Everything else is told apart the way it is for every other request.
            CastAnswer.Failed((attempt<Unit> { throw error } as Outcome.Failed).failure)
        } finally {
            synchronized(this) {
                if (open) {
                    open = false
                    changing--
                }
            }
        }
    }

    private fun adopt(wire: CastStatusWire, turn: Long, change: Boolean): CastStatus = synchronized(this) {
        val status = wire.toStatus()
        // While a change waits for its answer, a question's answer may be from before it: it is left out.
        if (turn > adopted && (change || changing == 0)) {
            adopted = turn
            mutableReading.value = CastReading(status, clock())
        }
        status
    }

    /** The device was unlinked: what the account casts is no longer this device's to know. */
    override suspend fun clear() = synchronized(this) {
        adopted = ++asked
        mutableReading.value = null
    }

    companion object {
        /** As many as the server takes in one request. */
        const val MOST_TRACKS = 1000

        /** The longest place in a track the server takes: a day. */
        const val MOST_SECONDS = 86_400.0
    }
}
