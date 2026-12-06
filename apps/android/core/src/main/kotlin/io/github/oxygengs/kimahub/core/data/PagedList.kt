package io.github.oxygengs.kimahub.core.data

import androidx.paging.ExperimentalPagingApi
import androidx.paging.LoadType
import androidx.paging.PagingState
import androidx.paging.RemoteMediator
import androidx.room.withTransaction
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome

/** One page as the server gave it: the entries (id and the app's own JSON of each) and the size of the whole list. */
class FetchedPage(val entries: List<Pair<String, String>>, val total: Int)

/** A request to the server that failed, in the form the paging library carries errors. */
class LoadFailed(val failure: Failure) : Exception(failure.toString())

/**
 * Fills one cached list from the server, a page at a time, as the person scrolls.
 *
 * - The cached entries are shown first. They are replaced only by a first page that arrived whole, so a
 *   slow or failing network leaves the previous state on the screen.
 * - A list that was refreshed less than [freshForMillis] ago is not fetched again by merely opening it.
 * - [stored] is called once a page is in the cache. The lists on screen are renewed through it, because the
 *   database's own notice of a change is not enough: a list that is still busy with its first read ignores
 *   that notice (room-paging 2.8), and would keep showing what it read a moment before the page arrived.
 */
@OptIn(ExperimentalPagingApi::class)
class ListMediator(
    private val cache: LibraryCache,
    private val list: String,
    private val freshForMillis: Long,
    private val now: () -> Long,
    private val stored: () -> Unit = {},
    private val fetch: suspend (limit: Int, offset: Int) -> Outcome<FetchedPage>,
) : RemoteMediator<Int, ListRow>() {
    override suspend fun initialize(): InitializeAction {
        val state = cache.lists().state(list)
        val fresh = state != null && now() - state.refreshedAt in 0 until freshForMillis
        return if (fresh) InitializeAction.SKIP_INITIAL_REFRESH else InitializeAction.LAUNCH_INITIAL_REFRESH
    }

    override suspend fun load(loadType: LoadType, state: PagingState<Int, ListRow>): MediatorResult {
        val lists = cache.lists()
        val offset = when (loadType) {
            LoadType.REFRESH -> 0
            LoadType.PREPEND -> return MediatorResult.Success(endOfPaginationReached = true)
            LoadType.APPEND -> {
                val known = lists.state(list)
                val held = lists.count(list)
                if (known != null && held >= known.total) return MediatorResult.Success(endOfPaginationReached = true)
                held
            }
        }
        val limit = if (loadType == LoadType.REFRESH) state.config.initialLoadSize else state.config.pageSize
        val page = when (val answer = fetch(limit, offset)) {
            is Outcome.Ok -> answer.value
            is Outcome.Failed -> return MediatorResult.Error(LoadFailed(answer.failure))
        }
        cache.withTransaction {
            if (loadType == LoadType.REFRESH) lists.clear(list)
            lists.insert(page.entries.mapIndexed { index, (id, json) -> ListRow(list, offset + index, id, json) })
            val refreshedAt = if (loadType == LoadType.REFRESH) now() else lists.state(list)?.refreshedAt ?: now()
            lists.setState(ListState(list, page.total, refreshedAt))
        }
        stored()
        return MediatorResult.Success(endOfPaginationReached = page.entries.isEmpty() || offset + page.entries.size >= page.total)
    }
}
