package io.github.oxygengs.kimahub.ui.podcasts

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.data.Podcasts
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.EpisodeOrder
import io.github.oxygengs.kimahub.core.model.Podcast
import io.github.oxygengs.kimahub.core.model.PodcastDetail
import io.github.oxygengs.kimahub.core.model.PodcastPreview
import io.github.oxygengs.kimahub.core.model.PodcastSuggestion
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.offline.tellSaved
import io.github.oxygengs.kimahub.ui.shell.PodcastPreviewRoute
import io.github.oxygengs.kimahub.ui.shell.PodcastRoute
import javax.inject.Inject
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/**
 * The place the account stopped at in an episode that is played from the device, where the episode was
 * kept without it: from the saved page of its show, and from this device's own newer place.
 */
class EpisodePlaces @Inject constructor(private val podcasts: Podcasts, private val places: SpokenProgress) {
    suspend fun withProgress(episode: Episode): Episode {
        val page = withTimeoutOrNull(LOOK_MILLIS) { podcasts.podcast(episode.podcastId).firstOrNull { it.value != null || !it.refreshing } }?.value
        val server = page?.episodes?.firstOrNull { it.id == episode.id }?.progress
        return places.overlay(listOf(episode.copy(progress = server ?: episode.progress))).first()
    }

    private companion object {
        /** Without a connection the saved page answers at once; with a slow one, playing does not wait long. */
        const val LOOK_MILLIS = 3_000L
    }
}

/** The shows the account follows, and the episodes on the device for when there is no connection. */
@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class PodcastsViewModel @Inject constructor(
    podcasts: Podcasts,
    private val offline: Offline,
    places: SpokenProgress,
) : ViewModel() {
    val list = LoadedSource<List<Podcast>>(viewModelScope) { force -> podcasts.subscriptions(force) }.also { it.load() }

    /** Read again whenever a download starts, ends or is removed, and when a place changes while one plays. */
    val downloaded: StateFlow<List<Episode>> = combine(offline.trackStates, places.latest) { _, _ -> Unit }
        .mapLatest { places.overlay(offline.downloadedEpisodes()) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun removeDownload(episode: Episode) {
        viewModelScope.launch { offline.removeEpisode(episode.id) }
    }
}

/** The popular shows, and following one by the address of its feed. */
data class FindState(
    val top: Loaded<List<PodcastSuggestion>> = Loaded(refreshing = true),
    val subscribing: Boolean = false,
    /** Why the address that was given could not be followed, in words; null when nothing went wrong. */
    val problem: Int? = null,
)

@HiltViewModel
class PodcastFindViewModel @Inject constructor(private val podcasts: Podcasts, private val notices: Notices) : ViewModel() {
    private val mutable = MutableStateFlow(FindState())
    val state: StateFlow<FindState> = mutable.asStateFlow()

    init {
        loadTop()
    }

    fun loadTop() {
        mutable.update { it.copy(top = it.top.copy(refreshing = true, failure = null)) }
        viewModelScope.launch {
            when (val answer = podcasts.top()) {
                is Outcome.Ok -> mutable.update { it.copy(top = Loaded(answer.value)) }
                is Outcome.Failed -> mutable.update { it.copy(top = it.top.copy(refreshing = false, failure = answer.failure)) }
            }
        }
    }

    fun typed() = mutable.update { it.copy(problem = null) }

    /** Follows the show at [feedUrl]; [then] gets the id of the followed show. */
    fun subscribe(feedUrl: String, then: (String) -> Unit) {
        if (feedUrl.isBlank() || mutable.value.subscribing) return
        mutable.update { it.copy(subscribing = true, problem = null) }
        viewModelScope.launch {
            val answer = podcasts.subscribe(feedUrl)
            mutable.update { it.copy(subscribing = false, problem = (answer as? Outcome.Failed)?.failure?.let(::subscribeProblem)) }
            when (answer) {
                is Outcome.Ok -> then(answer.value)
                is Outcome.Failed -> if (answer.failure !is Failure.Http) notices.failed(answer.failure)
            }
        }
    }
}

/** What a refused subscription means, said calmly; null where the general message about the connection fits better. */
internal fun subscribeProblem(failure: Failure): Int? = when {
    failure !is Failure.Http -> null
    failure.status == 422 -> R.string.podcasts_feed_unreadable
    failure.status == 400 -> R.string.podcasts_feed_not_allowed
    else -> R.string.podcasts_subscribe_failed
}

/** A show before it is followed: what it is, its latest episodes, and the button to follow it. */
@HiltViewModel
class PodcastPreviewViewModel @Inject constructor(private val podcasts: Podcasts, private val notices: Notices, saved: SavedStateHandle) : ViewModel() {
    private val id = saved.toRoute<PodcastPreviewRoute>().id

    private val mutable = MutableStateFlow(Loaded<PodcastPreview>(refreshing = true))
    val preview: StateFlow<Loaded<PodcastPreview>> = mutable.asStateFlow()

    private val mutableSubscribing = MutableStateFlow(false)
    val subscribing: StateFlow<Boolean> = mutableSubscribing.asStateFlow()

    init {
        load()
    }

    fun load() {
        mutable.update { it.copy(refreshing = true) }
        viewModelScope.launch {
            when (val answer = podcasts.preview(id)) {
                is Outcome.Ok -> mutable.value = Loaded(answer.value)
                is Outcome.Failed -> mutable.update { it.copy(refreshing = false, failure = answer.failure) }
            }
        }
    }

    /** Follows the show; [then] gets the id it has from now on. */
    fun subscribe(then: (String) -> Unit) {
        val shown = mutable.value.value ?: return
        if (mutableSubscribing.value) return
        mutableSubscribing.value = true
        viewModelScope.launch {
            val answer = podcasts.subscribe(shown)
            mutableSubscribing.value = false
            when (answer) {
                is Outcome.Ok -> then(answer.value)
                is Outcome.Failed -> subscribeProblem(answer.failure)?.let { notices.tell(it) } ?: notices.failed(answer.failure)
            }
        }
    }
}

/** One followed show, as its page shows it. [episodes] are all that were read so far, with the newest places. */
data class PodcastPage(
    val detail: PodcastDetail,
    val episodes: List<Episode>,
    val order: EpisodeOrder,
    val loadingMore: Boolean = false,
) {
    val hasMore: Boolean get() = episodes.size < detail.episodeTotal

    /** What the big button plays: the episode listened to last that was not finished, or else the first in the list. */
    val toResume: Episode? get() = episodes.filter { it.progress?.underway == true }.maxByOrNull { it.progress?.lastPlayedAt.orEmpty() }
}

@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class PodcastViewModel @Inject constructor(
    private val podcasts: Podcasts,
    private val places: SpokenProgress,
    private val offline: Offline,
    private val notices: Notices,
    saved: SavedStateHandle,
) : ViewModel() {
    private val id = saved.toRoute<PodcastRoute>().id

    private val order = MutableStateFlow(EpisodeOrder.Newest)

    /** The first page, kept on the device; the pages after it are read as the list is scrolled. */
    private val first = LoadedSource<PodcastDetail>(viewModelScope) { force -> podcasts.podcast(id, order.value, force) }.also { it.load() }
    private val more = MutableStateFlow<List<Episode>>(emptyList())
    private val loadingMore = MutableStateFlow(false)

    private val mutableBusy = MutableStateFlow(false)

    /** Checking for new episodes, or leaving the show, is under way. */
    val busy: StateFlow<Boolean> = mutableBusy.asStateFlow()

    /** The page, with the places of what plays on this device brought in as they change. */
    val page: StateFlow<Loaded<PodcastPage>> = combine(first.state, more, order, loadingMore, places.latest) { loaded, more, order, loading, _ ->
        Pair(loaded, PageParts(more, order, loading))
    }.mapLatest { (loaded, parts) ->
        val detail = loaded.value ?: return@mapLatest Loaded<PodcastPage>(refreshing = loaded.refreshing, failure = loaded.failure)
        val episodes = places.overlay((detail.episodes + parts.more).distinctBy { it.id })
        Loaded(PodcastPage(detail, episodes, parts.order, parts.loading), loaded.refreshing, loaded.failure)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), Loaded(refreshing = true))

    private data class PageParts(val more: List<Episode>, val order: EpisodeOrder, val loading: Boolean)

    fun reload() {
        more.value = emptyList()
        first.load(force = true)
    }

    fun setOrder(wanted: EpisodeOrder) {
        if (wanted == order.value) return
        order.value = wanted
        more.value = emptyList()
        first.load()
    }

    /** The next page of episodes, after the ones that are shown. */
    fun loadMore() {
        val detail = first.state.value.value ?: return
        if (loadingMore.value) return
        loadingMore.value = true
        viewModelScope.launch {
            val offset = detail.episodes.size + more.value.size
            when (val answer = podcasts.episodes(detail.podcast, offset, order.value)) {
                is Outcome.Ok -> more.update { it + answer.value.episodes }
                is Outcome.Failed -> notices.failed(answer.failure)
            }
            loadingMore.value = false
        }
    }

    /** Asks the server to read the feed now. */
    fun checkForNew() {
        if (mutableBusy.value) return
        mutableBusy.value = true
        viewModelScope.launch {
            when (val answer = podcasts.refresh(id)) {
                is Outcome.Ok -> {
                    notices.tell(if (answer.value > 0) R.string.podcast_found_new else R.string.podcast_nothing_new)
                    reload()
                }
                is Outcome.Failed -> if (answer.failure is Failure.Http) notices.tell(R.string.podcast_refresh_failed) else notices.failed(answer.failure)
            }
            mutableBusy.value = false
        }
    }

    /** Stops following the show; [then] runs once that is done, to leave its page. */
    fun unsubscribe(then: () -> Unit) {
        if (mutableBusy.value) return
        mutableBusy.value = true
        viewModelScope.launch {
            when (val answer = podcasts.unsubscribe(id)) {
                is Outcome.Ok -> then()
                is Outcome.Failed -> if (answer.failure is Failure.Http) notices.tell(R.string.podcast_remove_failed) else notices.failed(answer.failure)
            }
            mutableBusy.value = false
        }
    }

    /** Forgets how far [episode] was listened to, here and on the server. */
    fun markNotListened(episode: Episode) {
        viewModelScope.launch {
            when (val answer = podcasts.clearProgress(id, episode.id)) {
                is Outcome.Ok -> {
                    more.update { all -> all.map { if (it.id == episode.id) it.copy(progress = null) else it } }
                    first.change { detail -> detail.copy(episodes = detail.episodes.map { if (it.id == episode.id) it.copy(progress = null) else it }) }
                    first.load(force = true)
                }
                is Outcome.Failed -> notices.failed(answer.failure)
            }
        }
    }

    fun download(episode: Episode) {
        viewModelScope.launch { notices.tellSaved(offline.saveEpisode(episode)) }
    }

    fun removeDownload(episode: Episode) {
        viewModelScope.launch { offline.removeEpisode(episode.id) }
    }
}
