package io.github.oxygengs.kimahub.player

import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaConstants
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionError
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.guava.future

/**
 * The part of the playback service that a car talks to: the library as a tree ([BrowseTree]), search,
 * and playing what was chosen there or asked for by voice.
 *
 * Only a caller that [mayBrowse] lets in sees any of it. Anyone else is answered "not allowed" for every
 * question about the library, and cannot start an entry of the tree; what such a caller could do with
 * the player before is left as it was.
 *
 * [scope] runs on the player's thread and ends with the service. [savedQueue] is the queue as it was
 * last kept, for going on after the app was closed.
 */
@OptIn(UnstableApi::class)
internal open class BrowseCallback(
    private val tree: BrowseTree,
    private val scope: CoroutineScope,
    private val mayBrowse: (MediaSession.ControllerInfo) -> Boolean,
    private val savedQueue: () -> SavedQueue,
    private val note: (String) -> Unit = {},
) : MediaLibrarySession.Callback {
    override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?): ListenableFuture<LibraryResult<MediaItem>> {
        if (!mayBrowse(browser)) return refused(browser)
        // A car names how many tabs it shows. With fewer than the tree has branches, the lists move one level down.
        val tabs = params?.extras?.getInt(MediaConstants.EXTRAS_KEY_ROOT_CHILDREN_LIMIT, Int.MAX_VALUE) ?: Int.MAX_VALUE
        val extras = Bundle().apply {
            putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
            putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
            putBoolean(EXTRAS_KEY_SEARCH_SUPPORTED, true)
        }
        return Futures.immediateFuture(LibraryResult.ofItem(tree.root(compact = tabs < tree.branches()), LibraryParams.Builder().setExtras(extras).build()))
    }

    override fun onGetChildren(
        session: MediaLibrarySession,
        browser: MediaSession.ControllerInfo,
        parentId: String,
        page: Int,
        pageSize: Int,
        params: LibraryParams?,
    ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
        if (!mayBrowse(browser)) return refused(browser)
        if (page < 0 || pageSize < 1) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
        return scope.future {
            val children = runCatching { tree.children(parentId, page, pageSize) }.getOrElse { failure ->
                note("car: ${PlaybackLog.describe(failure)} while listing a folder")
                emptyList()
            }
            if (children == null) LibraryResult.ofError(SessionError.ERROR_BAD_VALUE) else LibraryResult.ofItemList(ImmutableList.copyOf(children), params)
        }
    }

    override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String): ListenableFuture<LibraryResult<MediaItem>> {
        if (!mayBrowse(browser)) return refused(browser)
        return scope.future {
            val item = runCatching { tree.item(mediaId) }.getOrNull()
            if (item == null) LibraryResult.ofError(SessionError.ERROR_BAD_VALUE) else LibraryResult.ofItem(item, null)
        }
    }

    override fun onSearch(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, params: LibraryParams?): ListenableFuture<LibraryResult<Void>> {
        if (!mayBrowse(browser)) return refused(browser)
        // The answer says only that the search was taken; what it found is announced when it is there.
        scope.future {
            val results = runCatching { tree.search(query) }.getOrDefault(emptyList())
            session.notifySearchResultChanged(browser, query, results.size, params)
        }
        return Futures.immediateFuture(LibraryResult.ofVoid(params))
    }

    override fun onGetSearchResult(
        session: MediaLibrarySession,
        browser: MediaSession.ControllerInfo,
        query: String,
        page: Int,
        pageSize: Int,
        params: LibraryParams?,
    ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
        if (!mayBrowse(browser)) return refused(browser)
        if (page < 0 || pageSize < 1) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
        return scope.future {
            val results = runCatching { tree.search(query) }.getOrDefault(emptyList())
            val from = (page.toLong() * pageSize).coerceAtMost(results.size.toLong()).toInt()
            val until = minOf(results.size.toLong(), from.toLong() + pageSize).toInt()
            LibraryResult.ofItemList(ImmutableList.copyOf(results.subList(from, until)), params)
        }
    }

    /**
     * A controller hands over what to play. One entry of the tree, or a request by voice, becomes the
     * queue it stands for here. Anything else is a list of queue entries, as the app's own screens send
     * them, and goes the usual way.
     */
    override fun onSetMediaItems(
        mediaSession: MediaSession,
        controller: MediaSession.ControllerInfo,
        mediaItems: List<MediaItem>,
        startIndex: Int,
        startPositionMs: Long,
    ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
        val asked = mediaItems.singleOrNull()
        val words = asked?.requestMetadata?.searchQuery
        val ofTheTree = asked != null && BrowseIds.isOurs(asked.mediaId)
        val byVoice = asked != null && asked.mediaId.isEmpty() && words != null
        if (asked == null || (!ofTheTree && !byVoice)) return super.onSetMediaItems(mediaSession, controller, mediaItems, startIndex, startPositionMs)
        if (!mayBrowse(controller)) {
            note("car: ${controller.packageName} may not play from the library")
            return Futures.immediateFailedFuture(SecurityException("Not a caller that may see the library"))
        }
        val player = mediaSession.player
        return scope.future {
            val current = standing(player)
            val playback = if (ofTheTree) tree.resolve(asked.mediaId, current) else tree.fromSearch(words.orEmpty(), current)
            if (playback == null || playback.entries.isEmpty()) {
                note("car: nothing to play for what was chosen")
                throw UnsupportedOperationException("Nothing to play")
            }
            note("car: ${playback.entries.size} entries to play from ${playback.index + 1}, ${if (ofTheTree) "chosen in the tree" else "asked by voice"}")
            if (playback.spoken) {
                // As when the app starts a book or an episode: neither means anything for the files of one book.
                if (player.isCommandAvailable(Player.COMMAND_SET_SHUFFLE_MODE)) player.shuffleModeEnabled = false
                if (player.isCommandAvailable(Player.COMMAND_SET_REPEAT_MODE)) player.repeatMode = Player.REPEAT_MODE_OFF
            }
            MediaSession.MediaItemsWithStartPosition(playback.entries.map { it.toMediaItem() }, playback.index, playback.positionMillis)
        }
    }

    /** The queue as it stands: what the player holds, and after a restart what was kept of it. */
    private fun standing(player: Player): SavedQueue {
        if (player.mediaItemCount == 0) return savedQueue()
        val entries = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).toQueueTrack() }
        return SavedQueue(entries, player.currentMediaItemIndex.coerceIn(0, entries.lastIndex), player.currentPosition.coerceAtLeast(0).takeIf { it != C.TIME_UNSET } ?: 0)
    }

    private fun <T : Any> refused(browser: MediaSession.ControllerInfo): ListenableFuture<LibraryResult<T>> {
        note("car: ${browser.packageName} may not see the library")
        return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_PERMISSION_DENIED))
    }

    private companion object {
        /** What the older browsers read to know that a search can be asked for. */
        const val EXTRAS_KEY_SEARCH_SUPPORTED = "android.media.browse.SEARCH_SUPPORTED"
    }
}
