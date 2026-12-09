package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.SubscribeRequest
import io.github.oxygengs.kimahub.core.contract.toEpisodePage
import io.github.oxygengs.kimahub.core.contract.toPodcast
import io.github.oxygengs.kimahub.core.contract.toPodcastDetail
import io.github.oxygengs.kimahub.core.contract.toPreview
import io.github.oxygengs.kimahub.core.contract.toSuggestion
import io.github.oxygengs.kimahub.core.model.EpisodeOrder
import io.github.oxygengs.kimahub.core.model.EpisodePage
import io.github.oxygengs.kimahub.core.model.Podcast
import io.github.oxygengs.kimahub.core.model.PodcastDetail
import io.github.oxygengs.kimahub.core.model.PodcastPreview
import io.github.oxygengs.kimahub.core.model.PodcastSuggestion
import io.github.oxygengs.kimahub.core.model.SpokenKind
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.map
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.builtins.ListSerializer

/**
 * The podcasts the account follows, their episodes, and the shows it could follow.
 *
 * The list of followed shows and the first page of each show are kept like the library's pages, so they
 * are there at once and without a connection. Where the account stopped in an episode is as the server
 * gave it, with one exception: a place this device knows to be newer (listened to a moment ago, or
 * still waiting to be sent) is shown instead, see [SpokenProgress].
 *
 * Screens ask [io.github.oxygengs.kimahub.core.model.Account.supportsPodcasts] before they offer any of
 * this: a server below contract level 4, or without the flag, has no podcasts for an app.
 *
 * [onUnsubscribed] is told the show that was just unfollowed, to remove its downloaded episodes.
 */
class Podcasts(
    cache: LibraryCache,
    private val api: () -> KimaApi?,
    private val places: SpokenProgress? = null,
    now: () -> Long = System::currentTimeMillis,
    private val onUnsubscribed: suspend (podcastId: String) -> Unit = {},
) {
    private val documents = DocumentStore(cache.documents(), now)

    /** The followed shows, the one followed last first, each with its newest episodes. */
    fun subscriptions(force: Boolean = false): Flow<Loaded<List<Podcast>>> =
        documents.load(LIST, ListSerializer(Podcast.serializer()), FRESH_MILLIS, force) { ask { it.podcasts() }.map { all -> all.map { show -> show.toPodcast() } } }
            .map { loaded -> loaded.copy(value = loaded.value?.map { it.copy(latest = shown(it.latest)) }) }

    /**
     * One followed show with the first [PAGE] of its episodes, in [order]. Further pages come from
     * [episodes]. A show the account does not follow answers `404`.
     */
    fun podcast(id: String, order: EpisodeOrder = EpisodeOrder.Newest, force: Boolean = false): Flow<Loaded<PodcastDetail>> =
        documents.load(detailKey(id, order), PodcastDetail.serializer(), FRESH_MILLIS, force) { ask { it.podcast(id, PAGE, 0, order.wire) }.map { it.toPodcastDetail() } }
            .map { loaded -> loaded.copy(value = loaded.value?.let { it.copy(episodes = shown(it.episodes)) }) }

    /** The episodes of [podcast] from [offset] on. Not kept: a long list is read again as it is scrolled. */
    suspend fun episodes(podcast: Podcast, offset: Int, order: EpisodeOrder = EpisodeOrder.Newest, limit: Int = PAGE): Outcome<EpisodePage> =
        ask { it.podcastEpisodes(podcast.id, limit.coerceIn(1, MAX_PAGE), offset.coerceAtLeast(0), order.wire) }
            .map { it.toEpisodePage(podcast) }
            .map { page -> page.copy(episodes = shown(page.episodes)) }

    /** Popular shows from outside catalogues. Empty when the catalogues cannot be reached; that is not a failure. */
    suspend fun top(limit: Int = 20): Outcome<List<PodcastSuggestion>> =
        ask { it.topPodcasts(limit.coerceIn(1, 50)) }.map { all -> all.map { it.toSuggestion() } }

    /** A show from an outside catalogue before it is followed. [id] is a suggestion's id. */
    suspend fun preview(id: String): Outcome<PodcastPreview> = ask { it.previewPodcast(id) }.map { it.toPreview() }

    /**
     * Follows the show whose feed is at [feedUrl]. The answer is the followed show's id; following a
     * show that is already followed is the same answer. A feed that cannot be read answers `422`, an
     * address the server may not fetch `400`.
     */
    suspend fun subscribe(feedUrl: String): Outcome<String> = follow(SubscribeRequest(feedUrl = feedUrl.trim()))

    /**
     * Follows a previewed show: by its feed when the preview has one, otherwise by the number the
     * catalogue knows it by, which the server then looks up. A preview with neither cannot be followed.
     */
    suspend fun subscribe(preview: PodcastPreview): Outcome<String> = when {
        !preview.feedUrl.isNullOrBlank() -> follow(SubscribeRequest(feedUrl = preview.feedUrl))
        !preview.itunesId.isNullOrBlank() -> follow(SubscribeRequest(itunesId = preview.itunesId))
        else -> Outcome.Failed(Failure.Http(400))
    }

    /** Follows a suggested show that names its feed or its catalogue number; one with neither needs its [preview] first. */
    suspend fun subscribe(suggestion: PodcastSuggestion): Outcome<String> =
        subscribe(PodcastPreview(title = suggestion.title, feedUrl = suggestion.feedUrl, itunesId = suggestion.itunesId))

    private suspend fun follow(body: SubscribeRequest): Outcome<String> {
        val answer = ask { it.subscribePodcast(body) }
        // Also after a request that got no answer: it may have gone through.
        if (answer is Outcome.Ok || (answer as Outcome.Failed).failure !is Failure.Http) documents.forget(LIST)
        return when (answer) {
            is Outcome.Ok -> answer.value.podcast?.id?.let { Outcome.Ok(it) } ?: Outcome.Failed(Failure.BadAnswer(IllegalStateException("No show in the answer")))
            is Outcome.Failed -> answer
        }
    }

    /**
     * Stops following a show. The server forgets the account's places in its episodes, and the episodes
     * of it that were downloaded leave the device. A show that is already not followed (`404`) is done
     * with all the same.
     */
    suspend fun unsubscribe(podcastId: String): Outcome<Unit> {
        val answer = ask { it.unsubscribePodcast(podcastId) }
        val gone = answer is Outcome.Ok || ((answer as Outcome.Failed).failure as? Failure.Http)?.status == 404
        if (gone || (answer as? Outcome.Failed)?.failure !is Failure.Http) forget(podcastId)
        if (!gone) return answer.map { }
        onUnsubscribed(podcastId)
        return Outcome.Ok(Unit)
    }

    /**
     * Has the server read the show's feed now. The answer is how many episodes were new. This may take
     * as long as the publisher takes, and is only ever done because a person asked for it.
     */
    suspend fun refresh(podcastId: String): Outcome<Int> =
        ask { it.refreshPodcast(podcastId) }.map { it.newEpisodesCount }.also { if (it is Outcome.Ok) forget(podcastId) }

    /** The episode reads as never started, here and on the server. */
    suspend fun clearProgress(podcastId: String, episodeId: String): Outcome<Unit> =
        ask { it.clearEpisodeProgress(podcastId, episodeId) }.map { }.also {
            if (it is Outcome.Ok) {
                places?.forget(SpokenKind.Episode, episodeId)
                forget(podcastId)
            }
        }

    private suspend fun shown(episodes: List<io.github.oxygengs.kimahub.core.model.Episode>) = places?.overlay(episodes) ?: episodes

    private suspend fun forget(podcastId: String) =
        documents.forget(LIST, *EpisodeOrder.entries.map { detailKey(podcastId, it) }.toTypedArray())

    private fun detailKey(id: String, order: EpisodeOrder) = "podcast/$id/${order.wire}"

    private suspend fun <T> ask(call: suspend (KimaApi) -> T): Outcome<T> {
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        return attempt { call(signedIn) }
    }

    companion object {
        private const val LIST = "podcasts"

        /** New episodes arrive a few times a day at most; a pull refreshes at once. */
        const val FRESH_MILLIS = 5 * 60_000L
        const val PAGE = 50

        /** The most the server gives in one page. */
        const val MAX_PAGE = 200
    }
}
