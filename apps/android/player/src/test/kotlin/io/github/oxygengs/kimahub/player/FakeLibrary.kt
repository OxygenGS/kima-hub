package io.github.oxygengs.kimahub.player

import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest
import okio.Buffer

/**
 * A small library for [FakeKima], in the shapes of the server's own answers: enough albums to need more
 * than one page, a few artists and playlists, a mix, a podcast with more episodes than one page holds,
 * and two audiobooks. Ids say what a thing is (`al7`, `al7t2`, `ar1`, `pl1`), so a test reads without a table.
 */
class FakeLibrary(kima: FakeKima) {
    var albums = 130
    var artists = 3
    val tracksPerAlbum = 3
    var episodes = 60

    /** Track ids whose file the server has lost. */
    val missing = HashSet<String>()

    /** Answered with this status instead, by path. */
    val failing = HashMap<String, Int>()

    /** The bytes every cover is answered with. */
    var picture: ByteArray = PICTURE

    init {
        kima.others += ::answer
    }

    private fun artistOf(album: Int) = album % artists

    private fun track(album: Int, number: Int): String {
        val id = "al${album}t$number"
        val gone = if (id in missing) ""","missingSince":"2026-01-01T00:00:00.000Z"""" else ""
        return """{"id":"$id","albumId":"al$album","title":"Track $number of album $album","trackNo":$number,"duration":${FakeKima.SECONDS}$gone,"album":${albumJson(album, tracks = false)}}"""
    }

    private fun albumJson(album: Int, tracks: Boolean): String {
        val inside = if (tracks) ""","tracks":[${(1..tracksPerAlbum).joinToString(",") { track(album, it) }}]""" else ""
        return """{"id":"al$album","artistId":"ar${artistOf(album)}","title":"Album ${"%03d".format(album)}","year":2020,"primaryType":"Album","coverArt":"cover-al$album","artist":{"id":"ar${artistOf(album)}","name":"Artist ${artistOf(album)}"}$inside}"""
    }

    private fun playlistTrack(album: Int, number: Int) =
        """{"id":"al${album}t$number","albumId":"al$album","title":"Track $number of album $album","trackNo":$number,"duration":${FakeKima.SECONDS},"album":{"id":"al$album","artistId":"ar${artistOf(album)}","title":"Album ${"%03d".format(album)}","coverArt":"cover-al$album","artist":{"id":"ar${artistOf(album)}","name":"Artist ${artistOf(album)}"}}}"""

    private fun playlist(number: Int, items: Boolean): String {
        val entries = (0 until 4).joinToString(",") { """{"id":"pl${number}i$it","trackId":"al${it}t1","rank":"a$it","type":"track","track":${playlistTrack(it, 1)}}""" }
        return """{"id":"pl$number","name":"Playlist $number","user":{"username":"listener"},"trackCount":4,"isOwner":true,"items":[${if (items) entries else ""}]}"""
    }

    private fun flat(album: Int, number: Int) =
        """{"id":"al${album}t$number","title":"Track $number of album $album","duration":${FakeKima.SECONDS},"trackNo":$number,"artist":{"id":"ar${artistOf(album)}","name":"Artist ${artistOf(album)}"},"album":{"id":"al$album","title":"Album ${"%03d".format(album)}","coverArt":"cover-al$album"}}"""

    private fun episode(number: Int): String {
        val heard = if (number == 2) ""","progress":{"currentTime":2,"progress":50,"isFinished":false,"lastPlayedAt":"2026-01-01T00:00:00.000Z"}""" else ""
        return """{"id":"ep$number","title":"Episode $number","duration":${FakeKima.SECONDS},"publishedAt":"2026-01-01T00:00:00.000Z","isDownloaded":true$heard}"""
    }

    private fun book(number: Int, detail: Boolean): String {
        val heard = if (number == 2) ""","progress":{"currentTime":5,"progress":62.5,"isFinished":false,"lastPlayedAt":"2026-01-02T00:00:00.000Z"}""" else ""
        val files = if (detail) ""","tracks":[{"index":1,"startOffset":0,"duration":4,"title":"One"},{"index":2,"startOffset":4,"duration":4,"title":"Two"}]""" else ""
        return """{"id":"bk$number","title":"Book $number","author":"Writer","coverUrl":"/audiobooks/bk$number/cover","duration":8$heard$files}"""
    }

    private fun answer(request: RecordedRequest): MockResponse? {
        val path = request.url.encodedPath
        failing[path]?.let { return FakeKima.json(it, """{"error":"No"}""") }
        fun number(name: String, otherwise: Int) = request.url.queryParameter(name)?.toIntOrNull() ?: otherwise
        fun stretch(total: Int) = (number("offset", 0) until minOf(total, number("offset", 0) + number("limit", 50)))
        val album = Regex("^/api/library/albums/al(\\d+)$").find(path)?.groupValues?.get(1)?.toInt()
        val artist = Regex("^/api/library/artists/ar(\\d+)/overview$").find(path)?.groupValues?.get(1)?.toInt()
        val playlist = Regex("^/api/playlists/pl(\\d+)$").find(path)?.groupValues?.get(1)?.toInt()
        return when {
            request.method != "GET" -> null
            path == "/api/library/albums" -> FakeKima.json(200, """{"albums":[${stretch(albums).joinToString(",") { albumJson(it, tracks = false) }}],"total":$albums,"offset":${number("offset", 0)},"limit":${number("limit", 50)}}""")
            path == "/api/library/artists" -> FakeKima.json(200, """{"artists":[${stretch(artists).joinToString(",") { """{"id":"ar$it","name":"Artist $it","coverArt":"cover-ar$it","albumCount":1,"trackCount":3}""" }}],"total":$artists,"offset":0,"limit":50}""")
            album != null -> if (album < albums) FakeKima.json(200, albumJson(album, tracks = true)) else FakeKima.json(404, """{"error":"Album not found"}""")
            artist != null -> FakeKima.json(200, """{"id":"ar$artist","name":"Artist $artist","coverArt":"cover-ar$artist","albums":[${(0 until albums).filter { artistOf(it) == artist }.take(5).joinToString(",") { albumJson(it, tracks = false) }}]}""")
            path == "/api/playlists" -> FakeKima.json(200, "[${playlist(1, items = false)},${playlist(2, items = false)}]")
            playlist != null -> FakeKima.json(200, playlist(playlist, items = true))
            path == "/api/library/liked" -> FakeKima.json(200, """{"tracks":[${track(5, 1)},${track(6, 1)}],"total":2,"offset":0,"limit":200}""")
            path == "/api/library/recently-listened" -> FakeKima.json(200, """{"items":[{"id":"ar1","type":"artist","name":"Artist 1","coverArt":"cover-ar1"},{"id":"ar2","type":"artist","name":"Artist 2","coverArt":null}]}""")
            path == "/api/library/recently-added" -> FakeKima.json(200, """{"artists":[]}""")
            path == "/api/mixes" -> FakeKima.json(200, """[{"id":"mix1","type":"daily","name":"Daily Mix","description":"For today","trackIds":["al1t1","al2t1"],"coverUrls":["cover-al1"],"trackCount":2}]""")
            path == "/api/mixes/mix1" -> FakeKima.json(200, """{"id":"mix1","type":"daily","name":"Daily Mix","description":"For today","trackCount":2,"tracks":[${playlistTrack(1, 1)},${playlistTrack(2, 1)}]}""")
            path == "/api/mixes/mood/buckets/presets" -> FakeKima.json(200, "[]")
            path == "/api/library/radio" -> FakeKima.json(200, """{"tracks":[${flat(9, 1)},${flat(8, 2)},${flat(7, 3)}]}""")
            path == "/api/search" -> {
                val words = request.url.queryParameter("q").orEmpty()
                when {
                    words.startsWith("artist ", ignoreCase = true) -> FakeKima.json(200, """{"artists":[{"id":"ar${words.substring(7)}","name":"Artist ${words.substring(7)}"}],"albums":[],"tracks":[${track(3, 1)}]}""")
                    words == "nothing" -> FakeKima.json(200, """{"artists":[],"albums":[],"tracks":[]}""")
                    else -> FakeKima.json(200, """{"artists":[{"id":"ar1","name":"Artist 1"}],"albums":[${albumJson(4, tracks = false)}],"tracks":[${track(4, 1)},${track(4, 2)}]}""")
                }
            }
            path == "/api/podcasts" -> FakeKima.json(200, """[{"id":"pod1","title":"Show","author":"Host","coverUrl":"/podcasts/pod1/cover","episodeCount":$episodes,"episodes":[${episode(0)}]}]""")
            path == "/api/podcasts/pod1" -> FakeKima.json(200, """{"id":"pod1","title":"Show","author":"Host","coverUrl":"/podcasts/pod1/cover","feedUrl":"https://feeds.example/show","episodeCount":$episodes,"episodeTotal":$episodes,"episodes":[${stretch(episodes).joinToString(",") { episode(it) }}]}""")
            path == "/api/podcasts/pod1/episodes" -> FakeKima.json(200, """{"episodes":[${stretch(episodes).joinToString(",") { episode(it) }}],"total":$episodes,"offset":${number("offset", 0)},"limit":${number("limit", 50)}}""")
            path == "/api/audiobooks" -> FakeKima.json(200, "[${book(1, detail = false)},${book(2, detail = false)}]")
            path == "/api/audiobooks/bk1" || path == "/api/audiobooks/bk2" -> FakeKima.json(200, book(path.last().digitToInt(), detail = true))
            path == "/api/library/cover-art" || path.endsWith("/cover") ->
                MockResponse.Builder().code(200).addHeader("Content-Type", "image/png").body(Buffer().write(picture)).build()
            else -> null
        }
    }

    companion object {
        /** Not a picture anyone could draw; the tests only compare the bytes. */
        val PICTURE = ByteArray(2048) { (it % 251).toByte() }
    }
}
