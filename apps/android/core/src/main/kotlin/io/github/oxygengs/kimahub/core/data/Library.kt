package io.github.oxygengs.kimahub.core.data

import androidx.paging.ExperimentalPagingApi
import androidx.paging.InvalidatingPagingSourceFactory
import androidx.paging.Pager
import androidx.paging.PagingConfig
import androidx.paging.PagingData
import androidx.paging.map
import io.github.oxygengs.kimahub.core.contract.AddTracksRequest
import io.github.oxygengs.kimahub.core.contract.Bodies
import io.github.oxygengs.kimahub.core.contract.CreatePlaylistRequest
import io.github.oxygengs.kimahub.core.contract.KimaJson
import io.github.oxygengs.kimahub.core.contract.UpdatePlaylistRequest
import io.github.oxygengs.kimahub.core.contract.toAlbum
import io.github.oxygengs.kimahub.core.contract.toAlbumDetail
import io.github.oxygengs.kimahub.core.contract.toArtist
import io.github.oxygengs.kimahub.core.contract.toArtistDetail
import io.github.oxygengs.kimahub.core.contract.toPlaylist
import io.github.oxygengs.kimahub.core.contract.toPlaylistDetail
import io.github.oxygengs.kimahub.core.contract.toTrack
import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.model.AlbumDetail
import io.github.oxygengs.kimahub.core.model.Artist
import io.github.oxygengs.kimahub.core.model.ArtistDetail
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.model.PlaylistDetail
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.map
import io.github.oxygengs.kimahub.core.session.SessionCleanup
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer

/**
 * The library as the screens see it: long lists that load while scrolling, and pages that show their
 * cached copy first. Playlists of the account's own can be changed; a change drops the cached copies it
 * outdates, so the next look shows what the server now has.
 *
 * [api] gives the signed-in server's API, or null when the device is not linked.
 */
class Library(
    private val cache: LibraryCache,
    private val api: () -> KimaApi?,
    private val now: () -> Long = System::currentTimeMillis,
) : SessionCleanup {
    private val documents = DocumentStore(cache.documents(), now)

    /** Hands out the cached form of each long list, and renews the ones on screen when a page was stored. */
    private val sources = listOf(ARTISTS, ALBUMS, TRACKS).associateWith { list -> InvalidatingPagingSourceFactory { cache.lists().paged(list) } }

    fun artists(): Flow<PagingData<Artist>> = paged(ARTISTS, Artist.serializer())

    fun albums(): Flow<PagingData<Album>> = paged(ALBUMS, Album.serializer())

    fun tracks(): Flow<PagingData<Track>> = paged(TRACKS, Track.serializer())

    /** The cached tracks of the "all tracks" list from [position] on: what plays on after a tapped track. */
    suspend fun tracksFrom(position: Int, limit: Int): List<Track> = withContext(Dispatchers.IO) {
        cache.lists().slice(TRACKS, position, limit).mapNotNull { runCatching { KimaJson.decodeFromString(Track.serializer(), it.json) }.getOrNull() }
    }

    /** The same, starting at the track with [trackId]. Empty when the cache no longer holds it. */
    suspend fun tracksFrom(trackId: String, limit: Int): List<Track> {
        val position = withContext(Dispatchers.IO) { cache.lists().positionOf(TRACKS, trackId) } ?: return emptyList()
        return tracksFrom(position, limit)
    }

    /**
     * A stretch of the list of all albums for something that asks by position instead of scrolling: the
     * car. See [stretch].
     */
    suspend fun albumsStretch(offset: Int, limit: Int): List<Album> =
        stretch(ALBUMS, Album.serializer(), offset, limit) { api, size, from -> api.albums(size, from).albums.map { it.toAlbum() } }

    /** A stretch of the list of all artists; see [stretch]. */
    suspend fun artistsStretch(offset: Int, limit: Int): List<Artist> =
        stretch(ARTISTS, Artist.serializer(), offset, limit) { api, size, from -> api.artists(size, from).artists.map { it.toArtist() } }

    /**
     * The entries [offset] until [offset] + [limit] of a long list. When the list was read a moment ago
     * and the cache holds the stretch, it comes from there. Otherwise the server is asked, at most
     * [STRETCH_REQUEST] entries per request; when it cannot be reached, what the cache has of the stretch
     * is the answer. Nothing is written: the cache stays what the screens made of it.
     */
    private suspend fun <T> stretch(
        list: String,
        serializer: KSerializer<T>,
        offset: Int,
        limit: Int,
        fetch: suspend (KimaApi, Int, Int) -> List<T>,
    ): List<T> {
        if (offset < 0 || limit <= 0) return emptyList()
        suspend fun held(): List<T> = withContext(Dispatchers.IO) {
            cache.lists().slice(list, offset, limit).mapNotNull { runCatching { KimaJson.decodeFromString(serializer, it.json) }.getOrNull() }
        }
        val state = withContext(Dispatchers.IO) { cache.lists().state(list) }
        if (state != null && now() - state.refreshedAt in 0 until LIST_FRESH_MILLIS) {
            val cached = held()
            if (cached.size == limit || offset + cached.size >= state.total) return cached
        }
        val fetched = ArrayList<T>()
        while (fetched.size < limit) {
            val size = minOf(STRETCH_REQUEST, limit - fetched.size)
            when (val answer = ask { fetch(it, size, offset + fetched.size) }) {
                is Outcome.Ok -> {
                    fetched += answer.value
                    if (answer.value.size < size) return fetched
                }
                // Part of it is better than nothing only when it came from the server in one piece.
                is Outcome.Failed -> return fetched.ifEmpty { held() }
            }
        }
        return fetched
    }

    fun artist(id: String, force: Boolean = false): Flow<Loaded<ArtistDetail>> =
        documents.load("artist/$id", ArtistDetail.serializer(), PAGE_FRESH_MILLIS, force) { ask { it.artistOverview(id) }.map { it.toArtistDetail() } }

    fun album(id: String, force: Boolean = false): Flow<Loaded<AlbumDetail>> =
        documents.load("album/$id", AlbumDetail.serializer(), PAGE_FRESH_MILLIS, force) { ask { it.album(id) }.map { it.toAlbumDetail() } }

    fun playlists(force: Boolean = false): Flow<Loaded<List<Playlist>>> =
        documents.load(PLAYLISTS, ListSerializer(Playlist.serializer()), PLAYLISTS_FRESH_MILLIS, force) {
            ask { it.playlists() }.map { all -> all.filterNot { it.isHidden }.map { it.toPlaylist() } }
        }

    fun playlist(id: String, force: Boolean = false): Flow<Loaded<PlaylistDetail>> =
        documents.load(playlistKey(id), PlaylistDetail.serializer(), PLAYLISTS_FRESH_MILLIS, force) { ask { it.playlist(id) }.map { it.toPlaylistDetail() } }

    /** A new, empty playlist of the account's own. The answer is its id. */
    suspend fun createPlaylist(name: String): Outcome<String> =
        ask { it.createPlaylist(CreatePlaylistRequest(name.trim())) }.map { it.id }.alsoForget(PLAYLISTS)

    suspend fun renamePlaylist(id: String, name: String): Outcome<Unit> =
        ask { it.updatePlaylist(id, UpdatePlaylistRequest(name = name.trim())) }.map { }.alsoForget(PLAYLISTS, playlistKey(id))

    suspend fun deletePlaylist(id: String): Outcome<Unit> =
        ask { it.deletePlaylist(id) }.map { }.alsoForget(PLAYLISTS, playlistKey(id))

    /**
     * Adds tracks at the end, in the order given, a thousand per request as the server takes them. A track
     * that is already there is not added twice. When nothing at all could be added because everything was
     * there already, that is an answer and not a failure.
     */
    suspend fun addToPlaylist(id: String, trackIds: List<String>): Outcome<PlaylistAddition> {
        var total = PlaylistAddition()
        for (batch in trackIds.distinct().chunked(ADD_AT_ONCE)) {
            when (val answer = ask { it.addToPlaylist(id, AddTracksRequest(batch)) }) {
                is Outcome.Ok -> total = total.copy(added = total.added + answer.value.added, alreadyThere = total.alreadyThere + answer.value.duplicates)
                is Outcome.Failed -> {
                    if (total.added > 0) documents.forget(PLAYLISTS, playlistKey(id))
                    return answer
                }
            }
        }
        documents.forget(PLAYLISTS, playlistKey(id))
        return Outcome.Ok(total)
    }

    suspend fun removeFromPlaylist(id: String, trackId: String): Outcome<Unit> =
        ask { it.removeFromPlaylist(id, trackId) }.map { }.alsoForget(PLAYLISTS, playlistKey(id))

    /**
     * Shows in the saved copy of a playlist a change that could not be sent yet and waits in the outbox,
     * so that the page has it when it is opened again without a connection. The server's own version
     * takes its place the next time it is read.
     *
     * [otherwise] is the playlist as the caller last saw it, for when the saved copy is gone: a request
     * that got no answer drops the copy, because nobody knows what it did. Without either, nothing happens.
     */
    suspend fun amendPlaylist(id: String, otherwise: PlaylistDetail? = null, change: (PlaylistDetail) -> PlaylistDetail) {
        val copy = documents.peek(playlistKey(id), PlaylistDetail.serializer()) ?: otherwise ?: return
        documents.put(playlistKey(id), PlaylistDetail.serializer(), change(copy))
    }

    /** Puts the entry [itemId] directly after [afterItemId], or first when that is null. */
    suspend fun movePlaylistItem(id: String, itemId: String, afterItemId: String?): Outcome<Unit> =
        ask { it.movePlaylistItem(id, itemId, Bodies.moveItem(afterItemId)) }.map { }.alsoForget(playlistKey(id))

    private suspend fun <T> Outcome<T>.alsoForget(vararg keys: String): Outcome<T> {
        // Also after a failure: a request that timed out may still have changed the playlist.
        if (this is Outcome.Ok || (this as Outcome.Failed).failure !is Failure.Http) documents.forget(*keys)
        return this
    }

    private fun playlistKey(id: String) = "playlist/$id"

    /** Forgets everything: called when the device is unlinked. */
    override suspend fun clear() = withContext(Dispatchers.IO) { cache.clearAllTables() }

    private suspend fun <T> ask(call: suspend (KimaApi) -> T): Outcome<T> {
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        return attempt { call(signedIn) }
    }

    private fun <T> page(items: List<T>, total: Int, serializer: KSerializer<T>, id: (T) -> String) =
        FetchedPage(items.map { id(it) to KimaJson.encodeToString(serializer, it) }, total)

    /** Where a list comes from and how many entries one request asks for. */
    internal fun pageSize(list: String): Int = if (list == TRACKS) 200 else 100

    internal fun source(list: String) = sources.getValue(list)

    internal fun mediator(list: String) = ListMediator(cache, list, LIST_FRESH_MILLIS, now, stored = { source(list).invalidate() }) { limit, offset ->
        when (list) {
            ARTISTS -> ask { it.artists(limit, offset) }.map { page -> page(page.artists.map { a -> a.toArtist() }, page.total, Artist.serializer()) { it.id } }
            ALBUMS -> ask { it.albums(limit, offset) }.map { page -> page(page.albums.map { a -> a.toAlbum() }, page.total, Album.serializer()) { it.id } }
            else -> ask { it.tracks(limit, offset) }.map { page -> page(page.tracks.map { t -> t.toTrack() }, page.total, Track.serializer()) { it.id } }
        }
    }

    internal fun pagingConfig(list: String): PagingConfig {
        val size = pageSize(list)
        return PagingConfig(pageSize = size, initialLoadSize = size, prefetchDistance = size / 2, enablePlaceholders = false)
    }

    @OptIn(ExperimentalPagingApi::class)
    private fun <T : Any> paged(list: String, serializer: KSerializer<T>): Flow<PagingData<T>> = Pager(
        config = pagingConfig(list),
        remoteMediator = mediator(list),
        pagingSourceFactory = source(list),
    ).flow.map { data -> data.map { row -> KimaJson.decodeFromString(serializer, row.json) } }

    companion object {
        private const val PLAYLISTS = "playlists"
        private const val ADD_AT_ONCE = 1000

        /** The most the server gives of a long list in one answer. */
        private const val STRETCH_REQUEST = 100
        const val ARTISTS = "artists"
        const val ALBUMS = "albums"
        const val TRACKS = "tracks"

        /** Opening a long list again within this time shows the cache without asking the server. */
        const val LIST_FRESH_MILLIS = 30 * 60_000L
        const val PAGE_FRESH_MILLIS = 5 * 60_000L

        /** Playlists change from other devices, so they are asked for more readily. */
        const val PLAYLISTS_FRESH_MILLIS = 30_000L
    }
}

/** What adding tracks to a playlist did. */
data class PlaylistAddition(val added: Int = 0, val alreadyThere: Int = 0)
