package io.github.oxygengs.kimahub.player

import android.net.Uri
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaConstants
import io.github.oxygengs.kimahub.core.data.Audiobooks
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.data.Podcasts
import io.github.oxygengs.kimahub.core.model.Account
import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.model.Artist
import io.github.oxygengs.kimahub.core.model.Audiobook
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.ListenProgress
import io.github.oxygengs.kimahub.core.model.Mix
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.model.Podcast
import io.github.oxygengs.kimahub.core.model.SearchResults
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.model.Station
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.GroupKind
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.SavedGroupView
import io.github.oxygengs.kimahub.core.offline.SavedState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first

/** The words of the tree that are not names from the server. The app gives them in the person's language. */
enum class BrowseLabel {
    Home,
    Library,
    Playlists,
    Albums,
    Artists,
    Downloads,
    Podcasts,
    Audiobooks,
    Liked,

    /** Above the entry that goes on with the queue. */
    Continue,
    RecentlyPlayed,
    Mixes,

    /** Above the books that were started and not finished. */
    ContinueListening,
    Tracks,

    /** The one entry of a device that is not linked: it says where to link it. */
    NotLinked,
}

fun interface BrowseLabels {
    fun text(label: BrowseLabel): String
}

/**
 * The names of the tree's entries. A folder is `browse/…`, something that plays is `play/…`; neither can
 * be taken for the id of a track (letters and digits) or of an episode or a book (see
 * [io.github.oxygengs.kimahub.core.model.SpokenIds]), which is what a queue entry is named by. Ids of the
 * server are carried as they are, each as one part.
 */
object BrowseIds {
    const val ROOT = "kimahub.root"

    /** The root for a car that shows only a few tabs: the lists of the library are one level down. */
    const val ROOT_COMPACT = "kimahub.root.compact"
    private const val BROWSE = "browse"
    private const val PLAY = "play"

    val HOME = folder("home")
    val LIBRARY = folder("library")
    val PLAYLISTS = folder("playlists")
    val ALBUMS = folder("albums")
    val ARTISTS = folder("artists")
    val DOWNLOADS = folder("downloads")
    val PODCASTS = folder("podcasts")
    val AUDIOBOOKS = folder("audiobooks")
    val LIKED = folder("liked")
    val RESUME = play("resume")
    val NOT_LINKED = play("link")

    fun folder(vararg parts: String): String = join(BROWSE, parts)

    fun play(vararg parts: String): String = join(PLAY, parts)

    private fun join(kind: String, parts: Array<out String>) = kind + "/" + parts.joinToString("/") { Uri.encode(it) }

    /** Whether [mediaId] is one of the tree's, and not the id of a queue entry. */
    fun isOurs(mediaId: String): Boolean = mediaId == ROOT || mediaId == ROOT_COMPACT || mediaId.startsWith("$BROWSE/") || mediaId.startsWith("$PLAY/")

    /** The parts of one of the tree's ids, the kind first; null for anything else. */
    internal fun parts(mediaId: String): List<String>? {
        if (!mediaId.startsWith("$BROWSE/") && !mediaId.startsWith("$PLAY/")) return null
        val parts = mediaId.split("/").map { Uri.decode(it) }
        return parts.takeIf { all -> all.size >= 2 && all.none { it.isEmpty() } }
    }

    internal fun isFolder(parts: List<String>) = parts.first() == BROWSE
}

/** What choosing an entry of the tree plays: a queue, where in it, and how far into that entry. */
class Playback(val entries: List<QueueTrack>, val index: Int = 0, val positionMillis: Long = 0) {
    /** An episode or a book: shuffle and repeat mean nothing for it. */
    val spoken: Boolean get() = entries.firstOrNull()?.isSpoken == true
}

/**
 * The library as a car shows it: a tree of folders and of things to play, asked for one folder at a
 * time. It is the same library the app's screens show, read through the same stores, so what the app
 * has in its cache is there at once and the same rules hold:
 *
 * - Podcasts and audiobooks are there only when the linked server says it has them, downloads only for
 *   an account that may keep music on the device.
 * - Without a connection only what is on the device is offered: saved albums and playlists with their
 *   downloaded tracks, downloaded episodes, and going on with the queue.
 * - A track whose file the server has lost is left out.
 *
 * Nothing here knows the server's address or the key. A picture is named by an address of the app's own
 * ([covers]), which another app can open and which says nothing about the server.
 *
 * [account] is the signed-in account, or null while the device is not linked.
 */
@OptIn(UnstableApi::class)
class BrowseTree(
    private val account: () -> Account?,
    private val offline: () -> Boolean,
    private val library: Library,
    private val listening: Listening,
    private val likes: Likes,
    private val podcasts: Podcasts,
    private val audiobooks: Audiobooks,
    private val saved: Offline,
    private val labels: BrowseLabels,
    private val covers: (reference: String?) -> Uri? = { null },
    /** The entry of the queue that going on would play, or null when there is no queue. */
    private val continuing: () -> QueueTrack? = { null },
) {
    /** What was found last, by what was asked: the entries of a search are asked for after the search itself. */
    private val found = Remembered<String, SearchResults>(SEARCHES_KEPT)

    /** Episodes that were listed, by id: one of them is played without asking for its show's whole list again. */
    private val listed = Remembered<String, Episode>(EPISODES_KEPT)

    val linked: Boolean get() = account() != null

    /** The device was unlinked: what was found and listed belonged to the account that was signed in. */
    fun forget() {
        found.clear()
        listed.clear()
    }

    /** [compact] is for a car that shows fewer tabs than the tree has branches. */
    fun root(compact: Boolean = false): MediaItem =
        folder(if (compact) BrowseIds.ROOT_COMPACT else BrowseIds.ROOT, "", type = MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)

    /** How many branches the full root has for the account as it is now. */
    fun branches(): Int = account()?.let { branchesOf(it, compact = false).size } ?: 1

    /**
     * The entries of the folder [parentId], [pageSize] of them from page [page] on. Null when there is no
     * such folder. A folder the server could not be asked about is empty, or shows what was kept of it.
     */
    suspend fun children(parentId: String, page: Int, pageSize: Int): List<MediaItem>? {
        val window = Window(page, pageSize)
        val account = account()
        if (account == null) {
            // Not linked: one entry that says so, in the root and nowhere else.
            return if (parentId == BrowseIds.ROOT || parentId == BrowseIds.ROOT_COMPACT) window.of(listOf(notLinked())) else null
        }
        val away = offline()
        return when (parentId) {
            BrowseIds.ROOT -> window.of(branchesOf(account, compact = false))
            BrowseIds.ROOT_COMPACT -> window.of(branchesOf(account, compact = true))
            BrowseIds.LIBRARY -> window.of(libraryBranches(account))
            BrowseIds.HOME -> window.of(home(away))
            BrowseIds.PLAYLISTS -> window.of(playlists(account, away))
            BrowseIds.ALBUMS -> if (away) window.of(savedFolders(GroupKind.ALBUM)) else library.albumsStretch(window.offset, window.limit).map(::albumFolder)
            BrowseIds.ARTISTS -> if (away) emptyList() else library.artistsStretch(window.offset, window.limit).map { artistFolder(it) }
            BrowseIds.DOWNLOADS -> if (account.canKeepOffline) window.of(downloads()) else null
            BrowseIds.PODCASTS -> when {
                !account.supportsPodcasts -> null
                away -> window.of(saved.downloadedEpisodes().map { episodeEntry(it) })
                else -> window.of(podcasts.subscriptions().settled().value.orEmpty().map(::podcastFolder))
            }
            BrowseIds.AUDIOBOOKS -> when {
                !account.supportsAudiobooks -> null
                // Books are streamed, never kept.
                away -> emptyList()
                else -> window.of(books())
            }
            BrowseIds.LIKED -> if ("likes" in account.capabilities) window.of(likedTracks().map { trackEntry(it, "liked") }) else null
            else -> {
                val parts = BrowseIds.parts(parentId)?.takeIf(BrowseIds::isFolder) ?: return null
                when {
                    parts.size == 3 && parts[1] == "album" -> window.of(albumTracks(parts[2]).map { trackEntry(it, "album", parts[2]) })
                    parts.size == 3 && parts[1] == "playlist" -> window.of(playlistTracks(parts[2]).map { trackEntry(it, "playlist", parts[2]) })
                    parts.size == 3 && parts[1] == "mix" -> window.of(mixTracks(parts[2]).map { trackEntry(it, "mix", parts[2]) })
                    parts.size == 3 && parts[1] == "artist" -> if (away) emptyList() else window.of(library.artist(parts[2]).settled().value?.albums.orEmpty().map(::albumFolder))
                    parts.size == 3 && parts[1] == "podcast" -> if (account.supportsPodcasts) episodes(parts[2], window, away) else null
                    parts.size == 4 && parts[1] == "saved" -> window.of(savedTracks(parts[2] + "/" + parts[3]).map { trackEntry(it, "saved", parts[2], parts[3]) })
                    else -> null
                }
            }
        }
    }

    /** One entry of the tree by its id, for a car that kept the id and wants its name again. Null when it cannot be said. */
    suspend fun item(mediaId: String): MediaItem? {
        val account = account() ?: return if (mediaId == BrowseIds.ROOT || mediaId == BrowseIds.ROOT_COMPACT) root(mediaId == BrowseIds.ROOT_COMPACT) else null
        if (mediaId == BrowseIds.ROOT) return root()
        if (mediaId == BrowseIds.ROOT_COMPACT) return root(compact = true)
        (branchesOf(account, compact = true) + libraryBranches(account)).firstOrNull { it.mediaId == mediaId }?.let { return it }
        val parts = BrowseIds.parts(mediaId)?.takeIf { BrowseIds.isFolder(it) && it.size == 3 } ?: return null
        if (offline()) return null
        return when (parts[1]) {
            "album" -> library.album(parts[2]).settled().value?.album?.let(::albumFolder)
            "artist" -> library.artist(parts[2]).settled().value?.artist?.let { artistFolder(it) }
            "playlist" -> library.playlists().settled().value?.firstOrNull { it.id == parts[2] }?.let(::playlistFolder)
            "podcast" -> if (account.supportsPodcasts) podcasts.subscriptions().settled().value?.firstOrNull { it.id == parts[2] }?.let(::podcastFolder) else null
            else -> null
        }
    }

    /**
     * What [query] finds, as entries: tracks to play first, then albums and artists to open. Without a
     * connection it looks through the names of the downloaded tracks. The answer is kept, so that asking
     * for it in pages does not search again.
     */
    suspend fun search(query: String): List<MediaItem> {
        if (account() == null) return emptyList()
        val results = find(query.trim())
        return results.tracks.filter(::playsNow).map { trackEntry(it, "found", query.trim(), group = labels.text(BrowseLabel.Tracks)) } +
            results.albums.map { albumFolder(it, group = labels.text(BrowseLabel.Albums)) } +
            results.artists.map { artistFolder(it, group = labels.text(BrowseLabel.Artists)) }
    }

    /**
     * What plays when the entry [mediaId] is chosen: the track in the list it was shown in, so that the
     * list goes on after it; an album, a playlist or a mix from its start; an artist's station; an
     * episode or a book from where the account stopped. [current] is the queue as it stands, for going on
     * with it. Null when there is nothing to play: the entry is gone, or it needs a connection.
     */
    suspend fun resolve(mediaId: String, current: SavedQueue): Playback? {
        val account = account() ?: return null
        val parts = BrowseIds.parts(mediaId) ?: return null
        val folder = BrowseIds.isFolder(parts)
        val context = parts.drop(1)
        // The last part of something that plays names the track to start at; a folder starts at its top.
        val start = if (folder) null else context.lastOrNull()
        val place = if (folder) context else context.dropLast(1)
        return when {
            mediaId == BrowseIds.RESUME -> current.takeUnless { it.isEmpty }?.let { Playback(it.tracks, it.index, it.positionMillis) }
            mediaId == BrowseIds.LIKED || place == listOf("liked") -> if ("likes" in account.capabilities) queue(likedTracks(), start) else null
            place.size == 2 && place[0] == "album" -> queue(albumTracks(place[1]), start)
            place.size == 2 && place[0] == "playlist" -> queue(playlistTracks(place[1]), start)
            place.size == 2 && place[0] == "mix" -> queue(mixTracks(place[1]), start)
            place.size == 3 && place[0] == "saved" -> queue(savedTracks(place[1] + "/" + place[2]), start)
            place == listOf("kept") -> queue(keptSingly(), start)
            place.size == 2 && place[0] == "found" -> queue(find(place[1]).tracks, start)
            folder && place.size == 2 && place[0] == "artist" -> station(Station.OfArtist(place[1]))
            !folder && context.size == 3 && context[0] == "episode" -> if (account.supportsPodcasts) episode(context[1], context[2])?.let(::playbackOf) else null
            !folder && context.size == 2 && context[0] == "book" -> if (account.supportsAudiobooks) book(context[1]) else null
            else -> null
        }
    }

    /**
     * What "play …" by voice plays. Without words: the queue goes on, and when there is none, a station
     * of the whole library (the downloads, shuffled, without a connection). With words: the artist or the
     * album of exactly that name, otherwise the tracks that were found, otherwise the first album or
     * artist that was.
     */
    suspend fun fromSearch(query: String, current: SavedQueue): Playback? {
        if (account() == null) return null
        val words = query.trim()
        if (words.isEmpty()) {
            if (!current.isEmpty) return Playback(current.tracks, current.index, current.positionMillis)
            return if (offline()) queue(saved.downloadedTracks().shuffled(), null) else station(Station.Everything)
        }
        val results = find(words)
        if (!offline()) {
            results.artists.firstOrNull { it.name.equals(words, ignoreCase = true) }?.let { artist -> station(Station.OfArtist(artist.id))?.let { return it } }
            results.albums.firstOrNull { it.title.equals(words, ignoreCase = true) }?.let { album -> queue(albumTracks(album.id), null)?.let { return it } }
        }
        queue(results.tracks, null)?.let { return it }
        if (offline()) return null
        results.albums.firstOrNull()?.let { album -> queue(albumTracks(album.id), null)?.let { return it } }
        return results.artists.firstOrNull()?.let { station(Station.OfArtist(it.id)) }
    }

    // ---- The folders ----

    private fun branchesOf(account: Account, compact: Boolean): List<MediaItem> = buildList {
        add(folder(BrowseIds.HOME, labels.text(BrowseLabel.Home), grid = true))
        if (compact) add(folder(BrowseIds.LIBRARY, labels.text(BrowseLabel.Library))) else addAll(libraryBranches(account))
        if (account.canKeepOffline) add(folder(BrowseIds.DOWNLOADS, labels.text(BrowseLabel.Downloads), type = MediaMetadata.MEDIA_TYPE_FOLDER_MIXED))
    }

    private fun libraryBranches(account: Account): List<MediaItem> = buildList {
        add(folder(BrowseIds.PLAYLISTS, labels.text(BrowseLabel.Playlists), type = MediaMetadata.MEDIA_TYPE_FOLDER_PLAYLISTS, grid = true))
        add(folder(BrowseIds.ALBUMS, labels.text(BrowseLabel.Albums), type = MediaMetadata.MEDIA_TYPE_FOLDER_ALBUMS, grid = true))
        add(folder(BrowseIds.ARTISTS, labels.text(BrowseLabel.Artists), type = MediaMetadata.MEDIA_TYPE_FOLDER_ARTISTS))
        if (account.supportsPodcasts) add(folder(BrowseIds.PODCASTS, labels.text(BrowseLabel.Podcasts), type = MediaMetadata.MEDIA_TYPE_FOLDER_PODCASTS, grid = true))
        if (account.supportsAudiobooks) add(folder(BrowseIds.AUDIOBOOKS, labels.text(BrowseLabel.Audiobooks), type = MediaMetadata.MEDIA_TYPE_FOLDER_AUDIO_BOOKS, playableGrid = true))
    }

    /** Going on with the queue, the artists listened to last, and the day's mixes. Without a connection only the first. */
    private suspend fun home(away: Boolean): List<MediaItem> = buildList {
        continuing()?.let { next ->
            val what = listOf(next.title, next.artistName).filter { it.isNotBlank() }.joinToString(" · ")
            add(entry(BrowseIds.RESUME, labels.text(BrowseLabel.Continue), what, next.coverArt, MediaMetadata.MEDIA_TYPE_PLAYLIST, group = null))
        }
        if (away) return@buildList
        val home = listening.home().settled().value ?: return@buildList
        home.recentArtists.forEach { add(artistFolder(it, group = labels.text(BrowseLabel.RecentlyPlayed))) }
        home.mixes.forEach { add(mixFolder(it)) }
    }

    private suspend fun playlists(account: Account, away: Boolean): List<MediaItem> {
        if (away) return savedFolders(GroupKind.PLAYLIST)
        val liked = if ("likes" in account.capabilities) listOf(folder(BrowseIds.LIKED, labels.text(BrowseLabel.Liked), type = MediaMetadata.MEDIA_TYPE_PLAYLIST)) else emptyList()
        return liked + library.playlists().settled().value.orEmpty().map(::playlistFolder)
    }

    /** Everything that is kept and has something to play: albums and playlists to open, single tracks and episodes to play. */
    private suspend fun downloads(): List<MediaItem> = saved.groups.first().filter { it.done > 0 }.mapNotNull { group ->
        when (group.kind) {
            GroupKind.ALBUM, GroupKind.PLAYLIST -> savedFolder(group)
            GroupKind.TRACK -> saved.tracksOf(group.key).firstOrNull()?.let { trackEntry(it, "kept") }
            GroupKind.EPISODE -> saved.episodeOf(group.key)?.let { episodeEntry(it) }
        }
    }

    private suspend fun savedFolders(kind: GroupKind): List<MediaItem> = saved.groups.first().filter { it.kind == kind && it.done > 0 }.map(::savedFolder)

    private suspend fun books(): List<MediaItem> {
        val shelf = audiobooks.shelf().settled().value ?: return emptyList()
        val underway = shelf.continueListening
        return underway.map { bookEntry(it, group = labels.text(BrowseLabel.ContinueListening)) } +
            shelf.books.filterNot { book -> underway.any { it.id == book.id } }.map { bookEntry(it, group = labels.text(BrowseLabel.Audiobooks)) }
    }

    private suspend fun episodes(podcastId: String, window: Window, away: Boolean): List<MediaItem> {
        if (away) return window.of(saved.downloadedEpisodes().filter { it.podcastId == podcastId }.map { episodeEntry(it) })
        val detail = podcasts.podcast(podcastId).settled().value ?: return emptyList()
        val first = detail.episodes
        // The first stretch is the page the app keeps; further on the server is asked for exactly what is wanted.
        if (window.offset + window.limit <= first.size || first.size >= detail.episodeTotal) return window.of(first.map { episodeEntry(it) })
        val asked = minOf(window.limit, Podcasts.MAX_PAGE)
        return when (val page = podcasts.episodes(detail.podcast, window.offset, limit = asked)) {
            is Outcome.Ok -> page.value.episodes.map { episodeEntry(it) }
            is Outcome.Failed -> window.of(first.map { episodeEntry(it) })
        }
    }

    // ---- What a folder holds, as tracks ----

    private suspend fun albumTracks(albumId: String): List<Track> =
        if (offline()) savedTracks(GroupKind.ALBUM.key(albumId)) else library.album(albumId).settled().value?.tracks.orEmpty().filter(::playsNow)

    private suspend fun playlistTracks(playlistId: String): List<Track> =
        if (offline()) savedTracks(GroupKind.PLAYLIST.key(playlistId)) else library.playlist(playlistId).settled().value?.tracks.orEmpty().filter(::playsNow)

    private suspend fun mixTracks(mixId: String): List<Track> =
        if (offline()) emptyList() else listening.mix(mixId).settled().value?.tracks.orEmpty().filter(::playsNow)

    private suspend fun likedTracks(): List<Track> = likes.tracks().settled().value.orEmpty().filter(::playsNow)

    /** The tracks of a saved group that are on the device, in the group's order. */
    private suspend fun savedTracks(groupKey: String): List<Track> {
        val states = saved.trackStates.value
        return saved.tracksOf(groupKey).filter { states[it.id] == SavedState.DONE }
    }

    /** The tracks that were kept one by one and are on the device, as the downloads list them. */
    private suspend fun keptSingly(): List<Track> =
        saved.groups.first().filter { it.kind == GroupKind.TRACK && it.done > 0 }.mapNotNull { saved.tracksOf(it.key).firstOrNull() }

    private suspend fun find(words: String): SearchResults {
        if (words.isEmpty()) return SearchResults()
        found[words]?.let { return it }
        val results = if (offline()) {
            SearchResults(tracks = saved.downloadedTracks().filter { track -> listOf(track.title, track.artistName, track.albumTitle).any { it.contains(words, ignoreCase = true) } })
        } else {
            when (val answer = listening.search(words)) {
                is Outcome.Ok -> answer.value
                // Not kept: the next time it is asked again.
                is Outcome.Failed -> return SearchResults()
            }
        }
        found[words] = results
        return results
    }

    private fun playsNow(track: Track): Boolean = track.playable && (!offline() || saved.trackStates.value[track.id] == SavedState.DONE)

    // ---- What plays ----

    /** [tracks] as a queue that starts at the track [startId], or at the top without one or when it is no longer there. */
    private fun queue(tracks: List<Track>, startId: String?): Playback? {
        val playable = tracks.filter(::playsNow)
        if (playable.isEmpty()) return null
        val at = startId?.let { id -> playable.indexOfFirst { it.id == id } }?.coerceAtLeast(0) ?: 0
        // A list longer than a queue may be: the stretch that begins at the chosen track.
        val from = if (at >= PlayerConnection.MAX_QUEUE) at else 0
        return Playback(playable.drop(from).take(PlayerConnection.MAX_QUEUE).map { it.toQueueTrack() }, at - from)
    }

    private suspend fun station(station: Station): Playback? {
        if (offline()) return null
        return (listening.station(station) as? Outcome.Ok)?.value?.let { queue(it, null) }
    }

    private suspend fun episode(podcastId: String, episodeId: String): Episode? {
        listed[episodeId]?.takeIf { it.podcastId == podcastId }?.let { return it }
        saved.savedEpisode(episodeId)?.takeIf { saved.trackStates.value[SpokenIds.episode(episodeId)] == SavedState.DONE }?.let { return it }
        if (offline()) return null
        return podcasts.podcast(podcastId).settled().value?.episodes?.firstOrNull { it.id == episodeId }
    }

    private fun playbackOf(episode: Episode): Playback? {
        val onDevice = saved.trackStates.value[SpokenIds.episode(episode.id)] == SavedState.DONE
        if (offline() && !onDevice) return null
        return Playback(listOf(episode.toQueueTrack()), 0, ((episode.progress?.resumeSeconds ?: 0.0) * 1000).toLong())
    }

    private suspend fun book(bookId: String): Playback? {
        if (offline()) return null
        val detail = audiobooks.book(bookId).settled().value ?: return null
        val entries = detail.toQueue()
        val place = BookMath.locate(entries.map { it.startOffsetSeconds }, detail.book.progress?.resumeSeconds ?: 0.0)
        return Playback(entries, place.file, place.positionMillis)
    }

    // ---- Entries ----

    private fun notLinked() = entry(BrowseIds.NOT_LINKED, labels.text(BrowseLabel.NotLinked), null, null, MediaMetadata.MEDIA_TYPE_MIXED, null)

    private fun albumFolder(album: Album, group: String? = null) =
        folder(BrowseIds.folder("album", album.id), album.title, album.artistName, album.coverArt, MediaMetadata.MEDIA_TYPE_ALBUM, group = group)

    private fun artistFolder(artist: Artist, group: String? = null) =
        folder(BrowseIds.folder("artist", artist.id), artist.name, null, artist.coverArt, MediaMetadata.MEDIA_TYPE_ARTIST, grid = true, group = group)

    private fun playlistFolder(playlist: Playlist) =
        folder(BrowseIds.folder("playlist", playlist.id), playlist.name, playlist.ownerName.takeIf { !playlist.isOwner }, playlist.covers.firstOrNull(), MediaMetadata.MEDIA_TYPE_PLAYLIST)

    private fun mixFolder(mix: Mix) =
        folder(BrowseIds.folder("mix", mix.id), mix.name, mix.description, mix.covers.firstOrNull(), MediaMetadata.MEDIA_TYPE_PLAYLIST, group = labels.text(BrowseLabel.Mixes))

    private fun podcastFolder(podcast: Podcast) =
        folder(BrowseIds.folder("podcast", podcast.id), podcast.title, podcast.author, podcast.cover, MediaMetadata.MEDIA_TYPE_PODCAST)

    private fun savedFolder(group: SavedGroupView) = folder(
        BrowseIds.folder("saved", group.key.substringBefore('/'), group.refId), group.title, group.subtitle, group.coverArt,
        if (group.kind == GroupKind.ALBUM) MediaMetadata.MEDIA_TYPE_ALBUM else MediaMetadata.MEDIA_TYPE_PLAYLIST,
    )

    /** A track as an entry that plays it within [place], the list it is shown in. */
    private fun trackEntry(track: Track, vararg place: String, group: String? = null) = entry(
        BrowseIds.play(*place, track.id), track.title, track.artistName, track.coverArt, MediaMetadata.MEDIA_TYPE_MUSIC, group,
        durationSeconds = track.durationSeconds, album = track.albumTitle,
    )

    private fun episodeEntry(episode: Episode): MediaItem {
        listed[episode.id] = episode
        return entry(
            BrowseIds.play("episode", episode.podcastId, episode.id), episode.title, episode.podcastTitle, episode.cover,
            MediaMetadata.MEDIA_TYPE_PODCAST_EPISODE, group = null, durationSeconds = episode.durationSeconds, progress = episode.progress,
        )
    }

    private fun bookEntry(book: Audiobook, group: String?) = entry(
        BrowseIds.play("book", book.id), book.title, book.author, book.cover, MediaMetadata.MEDIA_TYPE_AUDIO_BOOK, group,
        durationSeconds = book.durationSeconds.toInt(), progress = book.progress,
    )

    /**
     * A folder. [grid] and [playableGrid] say how its entries look: the folders in it, and what plays in
     * it, as tiles with a picture instead of lines.
     */
    private fun folder(
        id: String,
        title: String,
        subtitle: String? = null,
        cover: String? = null,
        type: Int = MediaMetadata.MEDIA_TYPE_FOLDER_MIXED,
        grid: Boolean = false,
        playableGrid: Boolean = false,
        group: String? = null,
    ): MediaItem {
        val extras = Bundle().apply {
            putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, if (grid) MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM else MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
            putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE, if (playableGrid) MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM else MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
            group?.let { putString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE, it) }
        }
        return MediaItem.Builder()
            .setMediaId(id)
            .setMediaMetadata(
                MediaMetadata.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle?.takeIf { it.isNotBlank() })
                    .setArtist(subtitle?.takeIf { it.isNotBlank() })
                    .setArtworkUri(covers(cover))
                    .setIsBrowsable(true)
                    .setIsPlayable(false)
                    .setMediaType(type)
                    .setExtras(extras)
                    .build(),
            )
            .build()
    }

    /** Something that plays when it is chosen. What plays is worked out then, see [resolve]. */
    private fun entry(
        id: String,
        title: String,
        subtitle: String?,
        cover: String?,
        type: Int,
        group: String?,
        durationSeconds: Int = 0,
        album: String? = null,
        progress: ListenProgress? = null,
    ): MediaItem {
        val extras = Bundle().apply {
            group?.let { putString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE, it) }
            if (progress != null) {
                val status = when {
                    progress.finished -> MediaConstants.EXTRAS_VALUE_COMPLETION_STATUS_FULLY_PLAYED
                    progress.underway -> MediaConstants.EXTRAS_VALUE_COMPLETION_STATUS_PARTIALLY_PLAYED
                    else -> MediaConstants.EXTRAS_VALUE_COMPLETION_STATUS_NOT_PLAYED
                }
                putInt(MediaConstants.EXTRAS_KEY_COMPLETION_STATUS, status)
                if (progress.underway) putDouble(MediaConstants.EXTRAS_KEY_COMPLETION_PERCENTAGE, (progress.percent / 100).coerceIn(0.0, 1.0))
            }
        }
        return MediaItem.Builder()
            .setMediaId(id)
            .setMediaMetadata(
                MediaMetadata.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle?.takeIf { it.isNotBlank() })
                    .setArtist(subtitle?.takeIf { it.isNotBlank() })
                    .setAlbumTitle(album?.takeIf { it.isNotBlank() })
                    .setArtworkUri(covers(cover))
                    .setIsBrowsable(false)
                    .setIsPlayable(true)
                    .setMediaType(type)
                    .setDurationMs(if (durationSeconds > 0) durationSeconds * 1000L else null)
                    .setExtras(extras)
                    .build(),
            )
            .build()
    }

    /**
     * The stretch of a list a car asks for. A car that does not ask in pages asks for everything at
     * once; of a list the server gives in pages it then gets the first [MOST_AT_ONCE].
     */
    private class Window(page: Int, pageSize: Int) {
        val limit: Int = pageSize.coerceIn(1, MOST_AT_ONCE)
        val offset: Int = (page.coerceAtLeast(0).toLong() * pageSize.coerceAtLeast(1)).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        private val whole = pageSize.coerceAtLeast(1)

        /** The stretch of a list that is there in full. Such a list is not cut short: it was read already. */
        fun <T> of(all: List<T>): List<T> = if (offset >= all.size) emptyList() else all.subList(offset, minOf(all.size.toLong(), offset.toLong() + whole).toInt())
    }

    companion object {
        /** The most a car gets of a long list in one answer. */
        const val MOST_AT_ONCE = 500
        private const val SEARCHES_KEPT = 8
        private const val EPISODES_KEPT = 600
    }
}

/** The answer of a page once the server was asked or did not have to be: what there is to show now. */
internal suspend fun <T> Flow<Loaded<T>>.settled(): Loaded<T> = first { !it.refreshing }

/** A few things kept by name, the ones used longest ago forgotten first. Safe to use from any thread. */
internal class Remembered<K, V>(private val most: Int) {
    private val kept = object : LinkedHashMap<K, V>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<K, V>?): Boolean = size > most
    }

    @Synchronized
    operator fun get(key: K): V? = kept[key]

    @Synchronized
    operator fun set(key: K, value: V) {
        kept[key] = value
    }

    @Synchronized
    fun clear() = kept.clear()
}
