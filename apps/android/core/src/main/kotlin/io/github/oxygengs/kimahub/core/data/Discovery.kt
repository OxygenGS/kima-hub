package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.ReleaseRequest
import io.github.oxygengs.kimahub.core.contract.toDiscoverWeek
import io.github.oxygengs.kimahub.core.contract.toReleaseRadar
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.DiscoverWeek
import io.github.oxygengs.kimahub.core.model.Release
import io.github.oxygengs.kimahub.core.model.ReleaseRadar
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.map
import kotlinx.coroutines.flow.Flow

/**
 * Music from outside the library that the server suggests: Discover Weekly, and Release Radar with the
 * albums of the artists the server follows. Both are for reading; the one thing that can be asked for
 * is an album of the radar, and only by an account that may request albums.
 *
 * [account] is the signed-in account, or null when the device is not linked.
 */
class Discovery(
    cache: LibraryCache,
    private val api: () -> KimaApi?,
    private val account: () -> Account?,
    now: () -> Long = System::currentTimeMillis,
) {
    private val documents = DocumentStore(cache.documents(), now)

    /** The account's newest Discover Weekly. Empty for an account that never had one. */
    fun week(force: Boolean = false): Flow<Loaded<DiscoverWeek>> =
        documents.load(WEEK, DiscoverWeek.serializer(), FRESH_MILLIS, force) { ask { it.discoverWeek() }.map { it.toDiscoverWeek() } }

    /** Upcoming and recent albums. Both lists are empty on a server without a Lidarr; the capability says so beforehand. */
    fun radar(force: Boolean = false): Flow<Loaded<ReleaseRadar>> =
        documents.load(RADAR, ReleaseRadar.serializer(), FRESH_MILLIS, force) { ask { it.releaseRadar() }.map { it.toReleaseRadar() } }

    /**
     * Asks the server to get [release]. The answer comes at once; the download goes on afterwards and
     * its end shows up as a notification. Asking twice is harmless.
     *
     * An account that may not request albums is refused: here, without asking, when the app knows it,
     * and by the server (`403`) in any case. [isRefusal] recognises both.
     */
    suspend fun request(release: Release): Outcome<Unit> {
        if (account()?.canRequestReleases != true) return Outcome.Failed(Failure.Http(403, code = NOT_ALLOWED))
        if (release.albumMbid.isBlank()) return Outcome.Failed(Failure.Http(400))
        return ask { it.requestRelease(release.albumMbid, ReleaseRequest(release.artistName, release.title)) }.map { }
    }

    private suspend fun <T> ask(call: suspend (KimaApi) -> T): Outcome<T> {
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        return attempt { call(signedIn) }
    }

    companion object {
        private const val WEEK = "discover-week"
        private const val RADAR = "release-radar"
        private const val NOT_ALLOWED = "canRequestAlbums"
        const val FRESH_MILLIS = 10 * 60_000L

        /** The request was turned down because the account may not request albums. */
        fun isRefusal(failure: Failure): Boolean = failure is Failure.Http && failure.status == 403
    }
}
