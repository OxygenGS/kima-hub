package io.github.oxygengs.kimahub.ui

import io.github.oxygengs.kimahub.core.net.FakeServer
import io.github.oxygengs.kimahub.core.net.FakeServer.Companion.json
import java.awt.Color
import java.awt.GradientPaint
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import javax.imageio.ImageIO
import mockwebserver3.MockResponse
import okio.Buffer

/**
 * A stand-in server with a small music collection, enough to fill a screen: the answers have the shape
 * of the server's own (see the contract fixtures), with more in them. Every cover is a coloured square.
 */
object DemoServer {
    /** How large every track of this server is. */
    const val STREAM_BYTES = 48 * 1024

    private val artists = listOf("Aurora Fields", "Émile & the Quiet", "Noordzee", "The Paper Kites", "Marta Solís", "Unterwegs", "Low Roar", "Søren Juul", "Hania")
    private val albums = listOf(
        "First Light", "Low Tide", "Stille Nacht", "Nocturnes for an Empty Room", "Zeewind", "Vuelta", "Im Regen", "Harbour", "Still", "A Very Long Album Title That Does Not Fit On One Line",
        "Wintergasten", "Blue Hour", "Lanterns", "Kleine Stad",
    )
    private val titles = listOf("Daybreak", "Fields", "Afterglow", "Paper Boats", "Salt", "Wide Open", "Noorderlicht", "Half Past Nine", "Les Heures", "Interlude", "Homeward", "Dust")

    private fun artist(index: Int) = """{"id":"ar$index","name":"${artists[index % artists.size]}"}"""

    private fun album(index: Int) = """{"id":"al$index","artistId":"ar${index % artists.size}","title":"${albums[index]}","displayTitle":null,"year":${2008 + index},""" +
        """"displayYear":null,"originalYear":null,"primaryType":"Album","coverArt":"native:albums/al$index.png","artist":${artist(index)}}"""

    private fun track(index: Int, albumIndex: Int, nested: Boolean, disc: Int = 1, number: Int = index + 1, available: Boolean = true) =
        """{"id":"t$albumIndex-$index","albumId":"al$albumIndex","title":"${titles[index % titles.size]}","displayTitle":null,"trackNo":$number,"displayTrackNo":null,""" +
            """"discNumber":$disc,"discSubtitle":null,"duration":${171 + index * 23},"mime":"FLAC","fileSize":1000,"fileModified":"2026-01-01T12:00:00.000Z","corrupt":false,""" +
            """"missingSince":null,"loudness":-12.5,"isAvailable":$available""" + (if (nested) ""","album":${album(albumIndex)}""" else "") + "}"

    private fun page(request: mockwebserver3.RecordedRequest, name: String, count: Int, item: (Int) -> String): MockResponse {
        val limit = request.url.queryParameter("limit")?.toInt() ?: 100
        val offset = request.url.queryParameter("offset")?.toInt() ?: 0
        val items = (offset until minOf(offset + limit, count)).joinToString(",", transform = item)
        return json(200, """{"$name":[$items],"total":$count,"offset":$offset,"limit":$limit}""")
    }

    /** A square in the colours of [seed], as a picture file. */
    private fun cover(seed: Int): ByteArray {
        val image = BufferedImage(160, 160, BufferedImage.TYPE_INT_RGB)
        val hue = (seed * 47 % 360) / 360f
        image.createGraphics().apply {
            paint = GradientPaint(0f, 0f, Color.getHSBColor(hue, 0.55f, 0.75f), 160f, 160f, Color.getHSBColor(hue + 0.12f, 0.7f, 0.3f))
            fillRect(0, 0, 160, 160)
            dispose()
        }
        return ByteArrayOutputStream().also { ImageIO.write(image, "png", it) }.toByteArray()
    }

    /** A track as radio, Flow and "similar" give it: artist and album next to each other. */
    private fun flat(index: Int, albumIndex: Int, extra: String = "") =
        """{"id":"t$albumIndex-$index","title":"${titles[index % titles.size]}","duration":${171 + index * 23},"artist":${artist(albumIndex)},""" +
            """"album":{"id":"al$albumIndex","title":"${albums[albumIndex]}","coverArt":"native:albums/al$albumIndex.png"}$extra}"""

    private fun flats(count: Int, extra: (Int) -> String = { "" }) = (0 until count).joinToString(",") { flat(it % 12, (it * 5 + 2) % albums.size, extra(it)) }

    private fun mix(index: Int, withTracks: Boolean = false): String {
        val names = listOf("Your 1990s Mix" to "Random picks from the 1990s", "Late Night" to "Slow and quiet", "Top Tracks" to "What you played most", "Deep Cuts" to "Tracks you rarely hear")
        val (name, description) = names[index % names.size]
        val covers = (0 until 4).joinToString(",") { "\"native:albums/al${(index * 3 + it) % albums.size}.png\"" }
        val tracks = if (withTracks) ""","tracks":[${(0 until 9).joinToString(",") { track(it, (index + it) % 4, nested = true) }}]""" else ""
        return """{"id":"mix$index","type":"era","name":"$name","description":"$description","trackIds":[],"coverUrls":[$covers],"trackCount":${15 + index * 5}$tracks}"""
    }

    private fun playlist(id: String, name: String, count: Int): String {
        val items = (0 until count).joinToString(",") { """{"id":"item$it","trackId":"t1-$it","rank":"a$it","type":"track","track":${track(it, 1, nested = true)}}""" }
        return """{"id":"$id","name":"$name","isPublic":false,"user":{"username":"contract-listener"},"updatedAt":"2026-01-01T12:00:00.000Z","trackCount":$count,""" +
            """"isOwner":true,"isHidden":false,"isSmart":false,"items":[$items]}"""
    }

    private val lyrics = listOf("Light comes over the fields", "And the day begins", "Paper boats on the water", "Carry what we were", "Out past the harbour wall", "Where the morning is", "Hold on to the quiet", "It will not be long", "Light comes over the fields", "And the day begins")

    /** The names playlists were made with, so that a new one can be opened afterwards. */
    private val made = java.util.concurrent.ConcurrentHashMap<String, String>()

    /** What contract level 2 added: everything behind Home, Search, the hearts and the menus. */
    private fun fillListening(server: FakeServer, everything: Boolean) {
        if (everything) {
            // The contract's example server has no analysed tracks; this one has, so Flow and "similar" show.
            server.on("GET", "/api/client/bootstrap") {
                json(200, io.github.oxygengs.kimahub.core.contract.Fixtures.body("client.bootstrap").replace(Regex(""""vibe"\s*:\s*false"""), "\"vibe\":true"))
            }
        }
        server.on("GET", "/api/search") { request ->
            val query = request.url.queryParameter("q").orEmpty()
            if (query.startsWith("zzz")) return@on json(200, """{"artists":[],"albums":[],"tracks":[]}""")
            json(200, """{"artists":[{"id":"ar0","name":"${artists[0]}","heroUrl":null},{"id":"ar2","name":"${artists[2]}","heroUrl":null}],""" +
                """"albums":[${album(0)},${album(3)},${album(7)}],"tracks":[${(0 until 5).joinToString(",") { track(it, it % 3, nested = true) }}]}""")
        }
        server.on("GET", "/api/library/liked/ids") { json(200, """{"ids":["t0-1","t3-2","t1-0","q2"],"total":4}""") }
        server.on("GET", "/api/library/liked") { request -> page(request, "tracks", 7) { track(it + 1, it % 4, nested = true) } }
        server.on("GET", "/api/library/recently-listened") {
            json(200, """{"items":[${(0 until 6).joinToString(",") { """{"id":"ar$it","type":"artist","name":"${artists[it]}","coverArt":"native:artists/ar$it.png"}""" }}]}""")
        }
        server.on("GET", "/api/library/recently-added") {
            json(200, """{"artists":[${(3 until 9).joinToString(",") { """{"id":"ar$it","name":"${artists[it]}","coverArt":${if (it == 4) "null" else "\"native:artists/ar$it.png\""},"albumCount":${1 + it % 3}}""" }}]}""")
        }
        server.on("GET", "/api/mixes") { json(200, "[${(0 until 4).joinToString(",") { mix(it) }}]") }
        server.on("GET", "/api/mixes/mood/buckets/presets") {
            json(200, """[{"id":"happy","name":"Upbeat","trackCount":42},{"id":"sad","name":"Melancholic","trackCount":0},{"id":"chill","name":"Calm","trackCount":15},""" +
                """{"id":"aggressive","name":"Intense","trackCount":8},{"id":"party","name":"Energetic","trackCount":23}]""")
        }
        server.on("GET", "/api/library/radio") { json(200, """{"tracks":[${flats(30)}]}""") }
        server.on("GET", "/api/library/genres") {
            json(200, """{"genres":[${listOf("ambient" to 19, "folk" to 64, "indie pop" to 112, "jazz" to 31, "klassiek" to 207, "post-rock" to 12).joinToString(",") { (genre, count) -> """{"genre":"$genre","count":$count}""" }}]}""")
        }
        server.on("GET", "/api/library/decades") { json(200, """{"decades":[${listOf(1970, 1980, 1990, 2000, 2010, 2020).joinToString(",") { """{"decade":$it,"count":${it % 97}}""" }}]}""") }
        server.on("POST", "/api/vibe/flow") { json(200, """{"seedTrackId":null,"tracks":[${flats(20) { ""","reason":"energy","feedback":null""" }}]}""") }
        server.on("PUT", "/api/vibe/flow/feedback") { json(200, """{"trackId":"x","feedback":"more"}""") }
        server.on("PUT", "/api/settings/language") { request -> json(200, request.body?.utf8() ?: """{"language":null}""") }
        server.on("POST", "/api/playlists") { request ->
            val name = Regex(""""name"\s*:\s*"([^"]*)"""").find(request.body?.utf8().orEmpty())?.groupValues?.get(1) ?: "New"
            val id = "made-${made.size + 1}"
            made[id] = name
            json(201, """{"id":"$id","name":"$name","isPublic":false}""")
        }
        server.on("GET", "/api/playback-state") { json(200, "null") }
        server.otherwise { request ->
            val path = request.url.encodedPath
            val method = request.method
            val last = path.substringAfterLast('/')
            when {
                path.startsWith("/api/library/tracks/") && path.endsWith("/like") ->
                    json(200, """{"trackId":"${path.split('/')[4]}","liked":${method == "PUT"},"likedAt":${if (method == "PUT") "\"2026-01-01T12:00:00.000Z\"" else "null"}}""")
                path.startsWith("/api/library/tracks/") && path.endsWith("/lyrics") -> {
                    val synced = lyrics.mapIndexed { index, line -> "[00:%02d.00] %s".format(index * 4, line) }.joinToString("\\n")
                    json(200, """{"plainLyrics":"${lyrics.joinToString("\\n")}","syncedLyrics":"$synced","source":"embedded"}""")
                }
                method == "GET" && path.startsWith("/api/mixes/mood/buckets/") -> json(200, mix(1, withTracks = true).replace("\"type\":\"era\"", "\"type\":\"mood\",\"mood\":\"$last\""))
                method == "GET" && path.startsWith("/api/mixes/") -> json(200, mix(last.removePrefix("mix").toIntOrNull() ?: 0, withTracks = true))
                method == "GET" && path.startsWith("/api/vibe/similar/") ->
                    json(200, """{"sourceTrackId":"$last","tracks":[${flats(12) { ""","similarity":${0.95 - it * 0.04}""" }}]}""")
                method == "DELETE" && path.startsWith("/api/vibe/flow/feedback/") -> json(200, """{"trackId":"$last","feedback":null}""")
                method == "GET" && path.startsWith("/api/playlists/made-") -> json(200, playlist(last, made[last] ?: "New", 0))
                method == "GET" && path == "/api/playlists/long" -> json(200, playlist("long", "Onderweg", 9))
                path.startsWith("/api/playlists/") && path.endsWith("/items") -> json(200, """{"added":1,"duplicated":false,"duplicates":0,"rejected":[]}""")
                path.startsWith("/api/playlists/") && path.endsWith("/move") -> json(200, """{"success":true,"rank":"a5"}""")
                method == "DELETE" && path.contains("/items/") -> json(200, """{"success":true,"removed":1}""")
                method == "PUT" && path.startsWith("/api/playlists/") -> json(200, """{"id":"$last","name":"Renamed","isPublic":false}""")
                method == "DELETE" && path.startsWith("/api/playlists/") -> json(200, """{"message":"Playlist deleted"}""")
                else -> null
            }
        }
    }


    private val shows = listOf("Het Nachtcafé" to "Radio Noord", "The Long Way Round" to "Marta Solís", "Unterwegs mit Musik" to "Studio Süd")
    private val episodeTitles = listOf("De laatste trein", "What the Night Shift Knows", "Lighthouses", "Een bakker om vier uur", "Field Recordings", "Snow on the Line", "Late Callers", "The Harbour at Dawn")

    /** How many episodes the first show has: more than one page, so that "Show more" has something to show. */
    const val EPISODES = 60

    private fun day(index: Int) = "2026-%02d-%02dT08:00:00.000Z".format(12 - index / 28 % 12, 28 - index % 28)

    private fun episode(show: Int, index: Int): String {
        val progress = when (index) {
            0 -> """{"currentTime":1260,"progress":58.3,"isFinished":false,"lastPlayedAt":"2026-12-08T21:00:00.000Z"}"""
            2 -> """{"currentTime":2400,"progress":100,"isFinished":true,"lastPlayedAt":"2026-12-01T21:00:00.000Z"}"""
            else -> "null"
        }
        return """{"id":"pod$show-e$index","title":"${episodeTitles[index % episodeTitles.size]}${if (index >= episodeTitles.size) " (${index / episodeTitles.size + 1})" else ""}",""" +
            """"description":"<p>Stories told after midnight.</p>","duration":${1800 + index * 60 + (if (index == 0) 360 else 0)},"publishedAt":"${day(index)}",""" +
            """"episodeNumber":${EPISODES - index},"season":1,"imageUrl":null,"isDownloaded":false,"progress":$progress}"""
    }

    private fun episodeCount(show: Int) = if (show == 0) EPISODES else 4 + show

    private fun show(index: Int, withEpisodes: Boolean): String {
        val (title, author) = shows[index]
        val episodes = (0 until minOf(3, episodeCount(index))).joinToString(",") { episode(index, it) }
        return """{"id":"pod$index","title":"$title","author":"$author","description":"<p>Gesprekken na middernacht, met <b>muziek</b>.</p>",""" +
            """"coverUrl":"/podcasts/pod$index/cover","episodeCount":${episodeCount(index)}""" + (if (withEpisodes) ""","episodes":[$episodes]""" else "") + "}"
    }

    private fun showPage(request: mockwebserver3.RecordedRequest, index: Int, detail: Boolean): MockResponse {
        val total = episodeCount(index)
        val limit = request.url.queryParameter("limit")?.toInt() ?: 50
        val offset = request.url.queryParameter("offset")?.toInt() ?: 0
        val oldest = request.url.queryParameter("order") == "oldest"
        val order = (0 until total).let { if (oldest) it.reversed() else it.toList() }
        val episodes = order.drop(offset).take(limit).joinToString(",") { episode(index, it) }
        return if (detail) {
            json(200, show(index, withEpisodes = false).dropLast(1) + ""","feedUrl":"https://feeds.example.org/pod$index.xml","episodes":[$episodes],"episodeTotal":$total,"episodeOffset":$offset,"episodeLimit":$limit,"isSubscribed":true}""")
        } else {
            json(200, """{"episodes":[$episodes],"total":$total,"offset":$offset,"limit":$limit}""")
        }
    }

    private val books = listOf(
        Triple("De lange winter", "Ingrid Solheim", "Northern Tales" to "1"),
        Triple("A Short Summer", "Ingrid Solheim", "Northern Tales" to "2"),
        Triple("The Thaw", "Ingrid Solheim", "Northern Tales" to "3"),
        Triple("Het huis aan de haven", "Marta Solís", null),
        Triple("Unterwegs", "Søren Juul", null),
    )

    private fun book(index: Int, detail: Boolean = false): String {
        val (title, author, series) = books[index]
        val progress = when (index) {
            0 -> """{"currentTime":11500,"progress":40.0,"isFinished":false,"lastPlayedAt":"2026-12-08T22:00:00.000Z"}"""
            3 -> """{"currentTime":3000,"progress":15.0,"isFinished":false,"lastPlayedAt":"2026-12-02T22:00:00.000Z"}"""
            4 -> """{"currentTime":20000,"progress":100,"isFinished":true,"lastPlayedAt":"2026-11-02T22:00:00.000Z"}"""
            else -> "null"
        }
        val seriesJson = series?.let { (name, number) -> """{"name":"$name","sortName":"${name.lowercase()}","sequence":"$number"}""" } ?: "null"
        val chapters = if (detail) {
            val names = listOf("De eerste sneeuw", "The Frozen Road", "Lanterns", "A Letter", "Het ijs", "Thaw", "Homeward", "Spring")
            ""","tracks":[{"index":1,"startOffset":0,"duration":14400},{"index":2,"startOffset":14400,"duration":14400}],""" +
                """"sections":[${names.mapIndexed { i, name -> """{"index":${i + 1},"title":"$name","start":${i * 3600}}""" }.joinToString(",")}],"trackCount":2"""
        } else {
            ""","trackCount":2"""
        }
        return """{"id":"bk$index","title":"$title","author":"$author","narrator":${if (index % 2 == 0) "\"Tomas Berg\"" else "null"},""" +
            """"description":"<p>A village waits for the thaw, and listens.</p>","coverUrl":"/audiobooks/bk$index/cover","duration":28800,"progress":$progress,""" +
            """"series":$seriesJson,"genres":["Fiction"]$chapters}"""
    }

    private val notices = listOf(
        """{"id":"n1","type":"download_complete","title":"Download Complete","message":"Aurora Fields - First Light has been downloaded and added to your library","read":false,"createdAt":"2026-12-08T12:00:00.000Z","metadata":{"albumId":"al0","artistId":"ar0"}}""",
        """{"id":"n2","type":"playlist_ready","title":"Playlist Ready","message":"Onderweg is ready","read":false,"createdAt":"2026-12-07T12:00:00.000Z","metadata":{"playlistId":"long"}}""",
        """{"id":"n3","type":"system","title":"New episodes of Het Nachtcafé","message":null,"read":true,"createdAt":"2026-12-01T12:00:00.000Z","metadata":null}""",
    )

    /** A track as the sound search and the song path give it. */
    private fun sounding(index: Int, albumIndex: Int, nested: Boolean): String = if (nested) {
        """{"id":"t$albumIndex-$index","title":"${titles[index % titles.size]}","duration":${171 + index * 23},"trackNo":${index + 1},"similarity":${0.98 - index * 0.03},""" +
            """"artist":{"id":"ar$albumIndex","name":"${artists[albumIndex % artists.size]}"},"album":{"id":"al$albumIndex","title":"${albums[albumIndex]}","coverUrl":"native:albums/al$albumIndex.png"}}"""
    } else {
        """{"id":"t$albumIndex-$index","title":"${titles[index % titles.size]}","duration":${171 + index * 23},"albumId":"al$albumIndex","albumTitle":"${albums[albumIndex]}",""" +
            """"albumCoverUrl":"native:albums/al$albumIndex.png","artistId":"ar$albumIndex","artistName":"${artists[albumIndex % artists.size]}"}"""
    }

    /** Podcasts, audiobooks, notifications, the sound search, Discover Weekly and Release Radar. */
    private fun fillMore(server: FakeServer) {
        val ack = { name: String -> json(200, io.github.oxygengs.kimahub.core.contract.Fixtures.body(name)) }
        server.on("GET", "/api/podcasts") { json(200, "[${shows.indices.joinToString(",") { show(it, withEpisodes = true) }}]") }
        server.on("GET", "/api/podcasts/discover/top") {
            val names = listOf("Night Shift" to "Lena Vos", "Het Archief" to "Omroep West", "Slow Radio" to "Field Studio", "Klangwelten" to "Studio Süd", "The Quiet Hours" to "Mara Lind")
            json(200, "[" + names.mapIndexed { i, (title, author) ->
                """{"id":"10000000$i","title":"$title","author":"$author","coverUrl":"/podcasts/top$i/cover","feedUrl":"https://feeds.example.org/top$i.xml","genres":["Society & Culture"],"episodeCount":${10 + i},"itunesId":"10000000$i","isExternal":true}"""
            }.joinToString(",") + "]")
        }
        server.on("POST", "/api/podcasts/subscribe") { json(200, """{"success":true,"podcast":{"id":"pod1","title":"The Long Way Round"},"message":"Subscribed successfully"}""") }
        server.on("GET", "/api/audiobooks") { json(200, "[${books.indices.joinToString(",") { book(it) }}]") }
        server.on("GET", "/api/notifications") { json(200, "[${notices.joinToString(",")}]") }
        server.on("GET", "/api/notifications/unread-count") { json(200, """{"count":2}""") }
        server.on("POST", "/api/notifications/read-all") { ack("notifications.read-all") }
        server.on("POST", "/api/notifications/clear-all") { ack("notifications.clear-all") }
        server.on("POST", "/api/vibe/search") { json(200, """{"query":"slow","tracks":[${(0 until 8).joinToString(",") { sounding(it, it % 5, nested = true) }}]}""") }
        server.on("POST", "/api/vibe/path") {
            json(200, """{"startTrack":${sounding(0, 3, false)},"endTrack":${sounding(5, 1, false)},"path":[${(1 until 6).joinToString(",") { sounding(it, (it + 3) % 9, false) }}]}""")
        }
        server.on("GET", "/api/discover/current") {
            val tracks = (0 until 10).joinToString(",") { i ->
                val a = (i * 2 + 1) % albums.size
                """{"id":"t$a-$i","title":"${titles[i % titles.size]}","artist":"${artists[a % artists.size]}","album":"${albums[a]}","albumId":"al$a","similarity":0.8,"tier":"high",""" +
                    """"isLiked":false,"likedAt":null,"coverUrl":"native:albums/al$a.png","available":true,"duration":${180 + i * 11}}"""
            }
            json(200, """{"weekStart":"2026-12-07T00:00:00.000Z","weekEnd":"2026-12-13T00:00:00.000Z","stale":false,"tracks":[$tracks,""" +
                """{"id":"pending-1","title":"Salt and Wire","artist":"Harbour Lights","album":"Salt and Wire","albumId":"x","similarity":0.7,"tier":"medium","isLiked":false,"likedAt":null,"coverUrl":null,"available":false,"isPending":true,"duration":0}],""" +
                """"unavailable":[],"totalCount":11,"unavailableCount":0}""")
        }
        server.on("GET", "/api/releases/radar") {
            fun release(id: Int, title: String, artist: Int, date: String, status: String, inLibrary: Boolean, canDownload: Boolean) =
                """{"id":$id,"title":"$title","artistName":"${artists[artist]}","albumMbid":"44444444-4444-4444-8444-44444444444$id","artistMbid":null,"releaseDate":"$date",""" +
                    """"coverUrl":"native:albums/al${(id + 4) % albums.size}.png","source":"lidarr","status":"$status","inLibrary":$inLibrary,"canDownload":$canDownload}"""
            json(200, """{"upcoming":[${release(1, "Second Light", 0, "2027-01-15T00:00:00.000Z", "upcoming", false, false)},${release(2, "Wintergasten II", 2, "2027-02-02T00:00:00.000Z", "upcoming", false, false)}],""" +
                """"recent":[${release(3, "Tidewater", 0, "2026-11-28T00:00:00.000Z", "released", false, true)},${release(4, "Lanterns", 3, "2026-11-20T00:00:00.000Z", "available", true, false)},""" +
                """${release(5, "Im Regen (Live)", 5, "2026-11-14T00:00:00.000Z", "released", false, true)}],"monitoredArtistCount":4,"similarArtistCount":0}""")
        }
        server.otherwise { request ->
            val path = request.url.encodedPath
            val method = request.method
            val parts = path.split('/')
            when {
                method == "GET" && (path.startsWith("/api/podcasts/") || path.startsWith("/api/audiobooks/")) && path.endsWith("/cover") -> {
                    val picture = cover(path.hashCode().and(0xffff))
                    MockResponse.Builder().code(200).addHeader("Content-Type", "image/png").body(Buffer().write(picture)).build()
                }
                method == "GET" && path.startsWith("/api/podcasts/preview/") -> {
                    val id = parts.last()
                    val followed = id == "100000000"
                    json(200, """{"itunesId":"$id","title":"Night Shift","author":"Lena Vos","description":"<p>Gesprekken met mensen die 's nachts werken.</p>","coverUrl":"/podcasts/top0/cover",""" +
                        """"feedUrl":"https://feeds.example.org/top0.xml","genres":["Society & Culture","Documentary"],"episodeCount":10,""" +
                        """"previewEpisodes":[${(0 until 3).joinToString(",") { """{"title":"${episodeTitles[it]}","publishedAt":"${day(it)}","duration":${1800 + it * 300}}""" }}],""" +
                        """"isSubscribed":$followed,"subscribedPodcastId":${if (followed) "\"pod0\"" else "null"}}""")
                }
                method == "GET" && path.matches(Regex("/api/podcasts/pod\\d+/episodes")) -> showPage(request, parts[3].removePrefix("pod").toInt(), detail = false)
                method == "GET" && path.matches(Regex("/api/podcasts/pod\\d+/refresh")) -> json(200, """{"success":true,"newEpisodesCount":2,"totalEpisodes":62,"message":"Found 2 new episodes"}""")
                method == "GET" && path.matches(Regex("/api/podcasts/pod\\d+")) -> showPage(request, parts[3].removePrefix("pod").toInt(), detail = true)
                method == "DELETE" && path.endsWith("/unsubscribe") -> ack("podcasts.unsubscribe")
                method == "DELETE" && path.startsWith("/api/podcasts/") && path.endsWith("/progress") -> ack("podcasts.progress.clear")
                method == "POST" && path.startsWith("/api/podcasts/") && path.endsWith("/progress") -> json(200, """{"success":true}""")
                method == "DELETE" && path.startsWith("/api/audiobooks/") && path.endsWith("/progress") -> ack("audiobooks.progress.clear")
                method == "POST" && path.startsWith("/api/audiobooks/") && path.endsWith("/progress") -> json(200, """{"success":true}""")
                method == "GET" && path.matches(Regex("/api/audiobooks/bk\\d+")) -> json(200, book(parts[3].removePrefix("bk").toInt(), detail = true))
                method == "POST" && path.startsWith("/api/notifications/") && path.endsWith("/read") -> ack("notifications.read")
                method == "POST" && path.startsWith("/api/notifications/") && path.endsWith("/clear") -> ack("notifications.clear")
                method == "POST" && path.startsWith("/api/releases/download/") -> ack("releases.download")
                else -> null
            }
        }
    }

    /**
     * [everything] is a server with all it can have: analysed tracks included, which the contract's
     * example account does not have.
     */
    fun fill(server: FakeServer, everything: Boolean = false) {
        fillListening(server, everything)
        fillMore(server)
        server.fixture("GET", "/api/client/info", "client.info")
        if (!everything) server.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
        server.on("GET", "/api/library/albums") { page(it, "albums", albums.size, ::album) }
        server.on("GET", "/api/library/artists") { request ->
            page(request, "artists", artists.size) { """{"id":"ar$it","mbid":null,"name":"${artists[it]}","coverArt":${if (it % 3 == 1) "null" else "\"native:artists/ar$it.png\""},"albumCount":${1 + it % 4},"trackCount":${9 + it * 7}}""" }
        }
        server.on("GET", "/api/library/tracks") { request -> page(request, "tracks", 48) { track(it % 12, it / 12, nested = true, available = it != 3) } }
        server.on("GET", "/api/library/albums/al3") {
            val tracks = (0 until 6).map { track(it, 3, nested = false, disc = 1, available = it != 4) } + (6 until 10).map { track(it, 3, nested = false, disc = 2, number = it - 5) }
            json(200, album(3).dropLast(1) + ""","owned":true,"tracks":[${tracks.joinToString(",")}]}""")
        }
        server.fixture("GET", "/api/library/artists/contract-artist-1/overview", "library.artist-overview")
        // Enough of a file to download: the bytes are never played in these tests.
        server.otherwise { request ->
            if (!request.url.encodedPath.endsWith("/stream")) return@otherwise null
            MockResponse.Builder().code(200).addHeader("Content-Type", "audio/flac").addHeader("ETag", "\"demo\"").body(Buffer().write(ByteArray(STREAM_BYTES))).build()
        }
        server.fixture("GET", "/api/library/revision", "library.revision")
        server.fixture("GET", "/api/playlists", "playlists.list")
        server.fixture("GET", "/api/playlists/contract-playlist-1", "playlists.detail")
        server.on("GET", "/api/library/cover-art") { request ->
            val picture = cover(request.url.queryParameter("url").hashCode().and(0xffff))
            MockResponse.Builder().code(200).addHeader("Content-Type", "image/png").body(Buffer().write(picture)).build()
        }
    }
}
