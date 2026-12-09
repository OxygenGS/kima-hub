package io.github.oxygengs.kimahub.core.offline

import io.github.oxygengs.kimahub.core.contract.toAlbumDetail
import io.github.oxygengs.kimahub.core.contract.toPlaylistDetail
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Keeps what is saved in step with the server. To be run when the app starts or comes back online, and
 * after downloads.
 *
 * - The permission to keep music comes first: without it everything saved is removed.
 * - Every saved playlist is read again, every time. Playlists are small and change from other devices.
 *   New tracks are queued, tracks it no longer has are released, and a playlist that was deleted on the
 *   server, or is no longer shared with this account, is no longer kept here.
 * - Saved albums are read again only when the server's library revision is not the one remembered from
 *   the last complete comparison, or the server is too old to give one. Besides that, an album is read
 *   when it was never compared since it was saved, or when it needs a track the server turned out not
 *   to have.
 * - A track saved by itself that the server no longer has is no longer kept. The same goes for a podcast
 *   episode: one the server no longer gives (it is gone, or the account stopped following the show on
 *   another device) is no longer kept either.
 *
 * What is not done here: a track is never fetched again because the quality setting changed. The
 * setting applies to new downloads only; fetching a whole collection again behind the person's back
 * would cost them hours and data they did not ask to spend.
 *
 * Each step is complete in itself, so a comparison that stops half way, for want of a connection,
 * leaves everything consistent and is simply done again later.
 */
class OfflineSync(
    private val db: OfflineDb,
    private val offline: Offline,
    private val api: () -> KimaApi?,
) {
    private val running = Mutex()

    suspend fun run(): Outcome<Unit> = running.withLock {
        offline.enforcePermission()
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        val saved = db.groups().all()
        if (saved.isEmpty()) return Outcome.Ok(Unit)

        for (playlist in saved.filter { it.kind == GroupKind.PLAYLIST }) {
            val failed = follow(playlist.key, attempt { signedIn.playlist(playlist.refId).toPlaylistDetail() }) { offline.follow(it) }
            if (failed != null) return failed
        }

        val albums = saved.filter { it.kind == GroupKind.ALBUM }
        if (albums.isNotEmpty()) {
            val revision = when (val answer = attempt { signedIn.libraryRevision().revision }) {
                is Outcome.Ok -> answer.value.ifBlank { null }
                // A server from before the revision existed: nothing says the library is unchanged.
                is Outcome.Failed -> if (answer.failure.isNotFound()) null else return answer
            }
            val changed = revision == null || revision != db.notes().get(REVISION)
            val doubtful = db.groups().withGoneTracks().toSet()
            for (album in albums) {
                if (!changed && album.checkedAt != 0L && album.key !in doubtful) continue
                val failed = follow(album.key, attempt { signedIn.album(album.refId).toAlbumDetail() }) { offline.follow(it) }
                if (failed != null) return failed
            }
            // Remembered only now: a comparison that stopped half way is done in full the next time.
            if (revision != null) db.notes().put(OfflineNote(REVISION, revision))
        }

        val gone = db.tracks().goneIds().toSet()
        for (single in saved.filter { it.kind == GroupKind.TRACK && it.refId in gone }) offline.remove(single.key)
        for (episode in saved.filter { it.kind == GroupKind.EPISODE && SpokenIds.episode(it.refId) in gone }) offline.remove(episode.key)
        return Outcome.Ok(Unit)
    }

    /** Takes over what the server answered for one group. The result is the failure to stop for, if any. */
    private suspend fun <T> follow(key: String, answer: Outcome<T>, take: suspend (T) -> Unit): Outcome.Failed? = when (answer) {
        is Outcome.Ok -> {
            take(answer.value)
            null
        }
        is Outcome.Failed -> if (answer.failure.isNotFound() || answer.failure.isForbidden()) {
            // Deleted on the server, or (a playlist of somebody else's) no longer shared with this
            // account: there is nothing left to follow, and nothing to keep it for.
            offline.remove(key)
            null
        } else {
            answer
        }
    }

    private fun Failure.isNotFound(): Boolean = this is Failure.Http && status == 404

    private fun Failure.isForbidden(): Boolean = this is Failure.Http && status == 403

    private companion object {
        const val REVISION = "library-revision"
    }
}
