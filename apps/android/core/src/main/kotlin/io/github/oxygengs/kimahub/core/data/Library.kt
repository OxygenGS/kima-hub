package io.github.oxygengs.kimahub.core.data

import androidx.paging.ExperimentalPagingApi
import androidx.paging.InvalidatingPagingSourceFactory
import androidx.paging.Pager
import androidx.paging.PagingConfig
import androidx.paging.PagingData
import androidx.paging.map
import io.github.oxygengs.kimahub.core.contract.KimaJson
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
 * cached copy first. Everything is read-only in this phase.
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

    fun artist(id: String, force: Boolean = false): Flow<Loaded<ArtistDetail>> =
        documents.load("artist/$id", ArtistDetail.serializer(), PAGE_FRESH_MILLIS, force) { ask { it.artistOverview(id) }.map { it.toArtistDetail() } }

    fun album(id: String, force: Boolean = false): Flow<Loaded<AlbumDetail>> =
        documents.load("album/$id", AlbumDetail.serializer(), PAGE_FRESH_MILLIS, force) { ask { it.album(id) }.map { it.toAlbumDetail() } }

    fun playlists(force: Boolean = false): Flow<Loaded<List<Playlist>>> =
        documents.load("playlists", ListSerializer(Playlist.serializer()), PLAYLISTS_FRESH_MILLIS, force) {
            ask { it.playlists() }.map { all -> all.filterNot { it.isHidden }.map { it.toPlaylist() } }
        }

    fun playlist(id: String, force: Boolean = false): Flow<Loaded<PlaylistDetail>> =
        documents.load("playlist/$id", PlaylistDetail.serializer(), PLAYLISTS_FRESH_MILLIS, force) { ask { it.playlist(id) }.map { it.toPlaylistDetail() } }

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
