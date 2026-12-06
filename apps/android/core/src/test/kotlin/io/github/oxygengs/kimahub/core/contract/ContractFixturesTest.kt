package io.github.oxygengs.kimahub.core.contract

import io.github.oxygengs.kimahub.core.model.Quality
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The app's models against the server's own example answers. A change of shape on the server changes a
 * fixture, and a fixture the models cannot read fails here, in the same pull request.
 */
class ContractFixturesTest {
    /** Every fixture with a JSON body, and the class that reads it. */
    private val readers: Map<String, KSerializer<*>> = mapOf(
        "client.info" to ClientInfoWire.serializer(),
        "client.bootstrap" to BootstrapWire.serializer(),
        "auth.login" to LoginWire.serializer(),
        "auth.login.second-factor" to LoginWire.serializer(),
        "device-link.verify" to DeviceLinkedWire.serializer(),
        "api-keys.create" to ApiKeyCreatedWire.serializer(),
        "api-keys.current" to ApiKeyWire.serializer(),
        "api-keys.current.remove" to RemovedWire.serializer(),
        "library.artists" to ArtistPageWire.serializer(),
        "library.artist-overview" to ArtistWire.serializer(),
        "library.albums" to AlbumPageWire.serializer(),
        "library.album" to AlbumWire.serializer(),
        "library.tracks" to TrackPageWire.serializer(),
        "library.tracks.loudness" to LoudnessWire.serializer(),
        "playlists.list" to ListSerializer(PlaylistWire.serializer()),
        "playlists.detail" to PlaylistWire.serializer(),
        "playback.prewarm" to PrewarmWire.serializer(),
        "plays.report" to PlayReportWire.serializer(),
        "plays.report.not-counted" to PlayReportWire.serializer(),
        "error.not-signed-in" to ErrorWire.serializer(),
        "error.not-found" to ErrorWire.serializer(),
        "error.not-an-api-key" to ErrorWire.serializer(),
    )

    /** Answers without a JSON body: the app reads their status and headers. */
    private val headerOnly = setOf("playback.stream", "playback.stream.range", "playback.cover-art")

    @Test
    fun `every fixture is known to the app`() {
        assertEquals(
            "A fixture was added or removed: give it a reader here, or list it as header-only",
            (readers.keys + headerOnly).sorted(),
            Fixtures.names,
        )
    }

    @Test
    fun `every fixture is read by its model`() {
        for ((name, reader) in readers) {
            runCatching { KimaJson.decodeFromString(reader, Fixtures.body(name)) }
                .onFailure { throw AssertionError("$name is not read by ${reader.descriptor.serialName}: ${it.message}", it) }
        }
    }

    /**
     * A newer server may add fields anywhere, and send null where this app has a default. Every fixture
     * is read again with an unknown field in every object and with every optional value set to null.
     */
    @Test
    fun `answers of a newer server are still read`() {
        for ((name, reader) in readers) {
            val grown = grow(Fixtures.bodyElement(name))
            runCatching { KimaJson.decodeFromString(reader, grown.toString()) }
                .onFailure { throw AssertionError("$name with extra fields is not read: ${it.message}", it) }
        }
    }

    private fun grow(element: JsonElement): JsonElement = when (element) {
        is JsonObject -> JsonObject(
            element.mapValues { grow(it.value) } + mapOf(
                "addedByANewerServer" to JsonPrimitive("x"),
                "anotherNewThing" to JsonObject(mapOf("nested" to JsonArray(listOf(JsonPrimitive(1))))),
            ),
        )
        is JsonArray -> JsonArray(element.map(::grow))
        else -> element
    }

    @Test
    fun `server info`() {
        val info = read<ClientInfoWire>("client.info")
        assertEquals("kima-hub", info.product)
        assertEquals(1, info.apiLevel)
        assertEquals(1, info.minClientApiLevel)
        assertEquals("Kima", info.instanceName)
        assertTrue(info.signIn.deviceLink && info.signIn.password)
    }

    @Test
    fun `bootstrap becomes the account`() {
        val account = read<BootstrapWire>("client.bootstrap").toAccount()
        assertEquals("contract-user", account.userId)
        assertEquals("contract-listener", account.username)
        assertFalse(account.isAdmin)
        assertFalse(account.canRequestAlbums)
        assertTrue(account.canDownloadTracks)
        assertNull(account.language)
        assertEquals(Quality.Original, Quality.fromWire(account.serverQuality))
        assertEquals(setOf("cast", "lyrics", "podcasts"), account.capabilities)
        assertEquals(10_000, account.maxQueueLength)
        assertEquals("Contract phone", account.keyName)
    }

    @Test
    fun `sign-in answers`() {
        val signedIn = read<LoginWire>("auth.login")
        assertNotNull(signedIn.token)
        assertFalse(signedIn.requires2FA)
        assertEquals("contract-user", signedIn.user?.id)

        val needsCode = read<LoginWire>("auth.login.second-factor")
        assertNull(needsCode.token)
        assertTrue(needsCode.requires2FA)

        val linked = read<DeviceLinkedWire>("device-link.verify")
        assertEquals("contract-key-1", linked.apiKeyId)
        assertEquals("contract-listener", linked.username)
        assertTrue(linked.apiKey.isNotEmpty())

        val created = read<ApiKeyCreatedWire>("api-keys.create")
        assertEquals("contract-key-2", created.id)
        assertTrue(created.apiKey.isNotEmpty())
    }

    @Test
    fun `artists list`() {
        val page = read<ArtistPageWire>("library.artists")
        assertEquals(2, page.total)
        val artists = page.artists.map { it.toArtist() }
        assertEquals(listOf("Aurora Fields", "Émile & the Quiet"), artists.map { it.name })
        assertEquals(2, artists[0].albumCount)
        assertEquals(4, artists[0].trackCount)
    }

    @Test
    fun `artist page lists its albums under the artist's name`() {
        val detail = read<ArtistWire>("library.artist-overview").toArtistDetail()
        assertEquals("Aurora Fields", detail.artist.name)
        assertEquals("A band that exists only in the contract tests.", detail.bio)
        assertEquals(listOf("ambient", "post-rock"), detail.genres)
        assertEquals(listOf("First Light", "Low Tide (EP)"), detail.albums.map { it.title })
        assertTrue(detail.albums.all { it.artistName == "Aurora Fields" && it.artistId == "contract-artist-1" })
        assertEquals(2, detail.artist.albumCount)
    }

    @Test
    fun `albums list uses the corrected title and keeps unknown years empty`() {
        val albums = read<AlbumPageWire>("library.albums").albums.map { it.toAlbum() }
        assertEquals(listOf("First Light", "Low Tide (EP)", "Stille Nacht"), albums.map { it.title })
        assertEquals(listOf(2019, null, 2024), albums.map { it.year })
        assertEquals(listOf("Album", "EP", "Single"), albums.map { it.type })
        assertEquals("native:albums/contract-album-1.png", albums[0].coverArt)
        assertNull(albums[1].coverArt)
        assertEquals("Émile & the Quiet", albums[2].artistName)
    }

    @Test
    fun `album page gives every track its album, artist and cover`() {
        val detail = read<AlbumWire>("library.album").toAlbumDetail()
        assertEquals("First Light", detail.album.title)
        assertEquals("Aurora Fields", detail.album.artistName)
        assertEquals(listOf("Daybreak", "Fields (Morning Version)", "Afterglow"), detail.tracks.map { it.title })
        assertTrue(detail.tracks.all { it.albumTitle == "First Light" && it.artistName == "Aurora Fields" })
        assertTrue(detail.tracks.all { it.coverArt == "native:albums/contract-album-1.png" })
        assertEquals(listOf(1, 1, 2), detail.tracks.map { it.discNumber })
        assertEquals("Live", detail.tracks[2].discSubtitle)
        assertEquals(-14.2, detail.tracks[0].loudness!!, 0.0001)
        assertNull(detail.tracks[1].loudness)
        // A track whose file is gone is listed but cannot be played.
        assertEquals(listOf(true, true, false), detail.tracks.map { it.playable })
    }

    @Test
    fun `tracks list`() {
        val page = read<TrackPageWire>("library.tracks")
        assertEquals(page.tracks.size, page.total)
        val tracks = page.tracks.map { it.toTrack() }
        val lowTide = tracks.single { it.id == "contract-track-4" }
        assertEquals("Low Tide (EP)", lowTide.albumTitle)
        assertEquals("Aurora Fields", lowTide.artistName)
        assertEquals(198, lowTide.durationSeconds)
        assertFalse(tracks.single { it.id == "contract-track-3" }.playable)
    }

    @Test
    fun `loudness values`() {
        val loudness = read<LoudnessWire>("library.tracks.loudness").tracks.associate { it.id to it.loudness }
        assertEquals(-14.2, loudness.getValue("contract-track-1")!!, 0.0001)
        assertNull(loudness.getValue("contract-track-2"))
    }

    @Test
    fun `playlists list carries covers for the tile`() {
        val playlists = KimaJson.decodeFromString(ListSerializer(PlaylistWire.serializer()), Fixtures.body("playlists.list")).map { it.toPlaylist() }
        val morning = playlists.single()
        assertEquals("Morning", morning.name)
        assertEquals(2, morning.trackCount)
        assertTrue(morning.isOwner)
        assertEquals("contract-listener", morning.ownerName)
        assertEquals(listOf("native:albums/contract-album-1.png"), morning.covers)
    }

    @Test
    fun `one playlist lists its tracks in order`() {
        val detail = read<PlaylistWire>("playlists.detail").toPlaylistDetail()
        assertEquals(listOf("contract-track-1", "contract-track-4"), detail.tracks.map { it.id })
        assertEquals("Aurora Fields", detail.tracks[0].artistName)
        assertEquals("First Light", detail.tracks[0].albumTitle)
        assertEquals("native:albums/contract-album-1.png", detail.tracks[0].coverArt)
        assertFalse(detail.playlist.isSmart)
    }

    @Test
    fun `play reports`() {
        assertTrue(read<PlayReportWire>("plays.report").recorded)
        val refused = read<PlayReportWire>("plays.report.not-counted")
        assertFalse(refused.recorded)
        assertEquals("not-enough-listened", refused.reason)
    }

    @Test
    fun `errors carry the server's message and, when it has one, a code`() {
        assertEquals("Not authenticated", read<ErrorWire>("error.not-signed-in").error)
        assertEquals(401, Fixtures.status("error.not-signed-in"))
        assertEquals("NOT_AN_API_KEY", read<ErrorWire>("error.not-an-api-key").code)
        assertNull(read<ErrorWire>("error.not-found").code)
    }

    @Test
    fun `streams answer with what the player needs to seek`() {
        val whole = Fixtures.headers("playback.stream")
        assertEquals("bytes", whole["accept-ranges"])
        assertNotNull(whole["content-length"])
        val part = Fixtures.headers("playback.stream.range")
        assertEquals(206, Fixtures.status("playback.stream.range"))
        assertTrue(part.getValue("content-range").startsWith("bytes 100-199/"))
        assertTrue(Fixtures.headers("playback.cover-art").getValue("content-type").startsWith("image/"))
    }

    @Test
    fun `values this app does not know do not break it`() {
        val album = KimaJson.decodeFromString(AlbumWire.serializer(), """{"id":"a","title":"T","primaryType":"Holophonic Opera","year":null}""").toAlbum()
        assertEquals("Holophonic Opera", album.type)
        assertEquals(Quality.Original, Quality.fromWire("lossless-plus"))
        val track = KimaJson.decodeFromString(TrackWire.serializer(), """{"id":"t","title":null,"duration":null,"loudness":null}""").toTrack()
        assertEquals("", track.title)
        assertEquals(0, track.durationSeconds)
        assertTrue(track.playable)
    }

    private inline fun <reified T> read(name: String): T = KimaJson.decodeFromString(Fixtures.body(name))
}
