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

    fun fill(server: FakeServer) {
        server.fixture("GET", "/api/client/info", "client.info")
        server.fixture("GET", "/api/client/bootstrap", "client.bootstrap")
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
        server.fixture("GET", "/api/playlists", "playlists.list")
        server.fixture("GET", "/api/playlists/contract-playlist-1", "playlists.detail")
        server.on("GET", "/api/library/cover-art") { request ->
            val picture = cover(request.url.queryParameter("url").hashCode().and(0xffff))
            MockResponse.Builder().code(200).addHeader("Content-Type", "image/png").body(Buffer().write(picture)).build()
        }
    }
}
