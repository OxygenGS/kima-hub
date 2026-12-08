package io.github.oxygengs.kimahub.core.contract

import io.github.oxygengs.kimahub.core.model.Decade
import io.github.oxygengs.kimahub.core.model.Genre
import io.github.oxygengs.kimahub.core.model.LyricLine
import io.github.oxygengs.kimahub.core.model.Quality
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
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
        "library.revision" to LibraryRevisionWire.serializer(),
        "playlists.list" to ListSerializer(PlaylistWire.serializer()),
        "playlists.detail" to PlaylistWire.serializer(),
        "playback.prewarm" to PrewarmWire.serializer(),
        "plays.report" to PlayReportWire.serializer(),
        "plays.report.not-counted" to PlayReportWire.serializer(),
        "plays.report.later" to PlayReportWire.serializer(),
        "search" to SearchWire.serializer(),
        "likes.set" to LikeWire.serializer(),
        "likes.remove" to LikeWire.serializer(),
        "likes.list" to TrackPageWire.serializer(),
        "likes.ids" to LikedIdsWire.serializer(),
        "playback-state.read" to PlaybackStateWire.serializer(),
        "playback-state.save" to PlaybackStateWire.serializer(),
        "playback-state.conflict" to ErrorWire.serializer(),
        "events.ticket" to EventTicketWire.serializer(),
        "playlists.create" to PlaylistSavedWire.serializer(),
        "playlists.update" to PlaylistSavedWire.serializer(),
        "playlists.add-tracks" to TracksAddedWire.serializer(),
        "playlists.move-item" to ItemMovedWire.serializer(),
        "playlists.remove-track" to TrackRemovedWire.serializer(),
        "playlists.delete" to MessageWire.serializer(),
        "playlists.read-only" to ErrorWire.serializer(),
        "home.recently-listened" to RecentlyListenedWire.serializer(),
        "home.recently-added" to RecentlyAddedWire.serializer(),
        "radio.tracks" to RadioWire.serializer(),
        "radio.genres" to GenresWire.serializer(),
        "radio.decades" to DecadesWire.serializer(),
        "mixes.list" to ListSerializer(MixWire.serializer()),
        "mixes.detail" to MixWire.serializer(),
        "mixes.moods" to ListSerializer(MoodWire.serializer()),
        "mixes.mood" to MixWire.serializer(),
        "flow.tracks" to FlowWire.serializer(),
        "flow.feedback" to FlowFeedbackWire.serializer(),
        "flow.feedback.remove" to FlowFeedbackWire.serializer(),
        "similar.tracks" to SimilarWire.serializer(),
        "similar.not-analysed" to ErrorWire.serializer(),
        "lyrics" to LyricsWire.serializer(),
        "lyrics.none" to LyricsWire.serializer(),
        "settings.language" to LanguageWire.serializer(),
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
        assertEquals(3, info.apiLevel)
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
        assertEquals(setOf("cast", "likes", "lyrics", "playbackPosition", "podcasts"), account.capabilities)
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
    fun `one playlist names its entries, for moving them`() {
        val detail = read<PlaylistWire>("playlists.detail").toPlaylistDetail()
        assertEquals(detail.tracks.size, detail.itemIds.size)
        assertTrue(detail.itemIds.all { it.isNotEmpty() })
        assertTrue(detail.editable)
    }

    @Test
    fun `changing a playlist`() {
        assertEquals("contract-playlist-new", read<PlaylistSavedWire>("playlists.create").id)
        assertEquals("Late evening", read<PlaylistSavedWire>("playlists.update").name)
        val added = read<TracksAddedWire>("playlists.add-tracks")
        assertEquals(2, added.added)
        assertEquals(1, added.duplicates)
        assertEquals(listOf("no-such-track"), added.rejected)
        assertEquals(1, read<TrackRemovedWire>("playlists.remove-track").removed)
        assertTrue(read<ItemMovedWire>("playlists.move-item").success)
        assertEquals(409, Fixtures.status("playlists.read-only"))
        assertEquals("SMART_PLAYLIST_READ_ONLY", read<ErrorWire>("playlists.read-only").code)
        // "First" is said with a null that has to be on the wire.
        assertEquals("""{"afterItemId":null}""", Bodies.moveItem(null).toString())
        assertEquals(Fixtures.file("playlists.move-item").getValue("request").jsonObject.getValue("body"), Bodies.moveItem(null))
    }

    @Test
    fun `search results become artists, albums and tracks`() {
        val found = read<SearchWire>("search").toSearchResults()
        assertEquals(listOf("Aurora Fields"), found.artists.map { it.name })
        assertEquals(listOf("First Light", "Low Tide"), found.albums.map { it.title })
        assertTrue(found.albums.all { it.artistName == "Aurora Fields" })
        val track = found.tracks.first()
        assertEquals("Fields (Morning Version)", track.title)
        assertEquals("First Light", track.albumTitle)
        assertEquals("Aurora Fields", track.artistName)
        assertEquals("native:albums/contract-album-1.png", track.coverArt)
        assertFalse(found.isEmpty)
    }

    @Test
    fun likes() {
        assertTrue(read<LikeWire>("likes.set").liked)
        val removed = read<LikeWire>("likes.remove")
        assertFalse(removed.liked)
        assertNull(removed.likedAt)
        assertEquals(listOf("contract-track-2"), read<LikedIdsWire>("likes.ids").ids)
        val liked = read<TrackPageWire>("likes.list")
        assertEquals(1, liked.total)
        assertEquals("Fields (Morning Version)", liked.tracks.single().toTrack().title)
    }

    @Test
    fun `the queue an account shares between its devices`() {
        val state = read<PlaybackStateWire>("playback-state.read")
        assertEquals("track", state.playbackType)
        assertEquals("contract-track-2", state.trackId)
        assertEquals(1, state.currentIndex)
        assertEquals(83_000L, state.position)
        assertEquals("Contract phone", state.changedBy)
        assertEquals(listOf("contract-track-1", "contract-track-2"), state.queue!!.map { it.id })
        assertEquals("native:albums/contract-album-1.png", state.queue!![0].album?.coverArt)
        assertFalse(state.unchanged)

        val saved = read<PlaybackStateWire>("playback-state.save")
        assertNull(saved.queue)
        assertEquals(state.updatedAt, saved.updatedAt)
        assertEquals(409, Fixtures.status("playback-state.conflict"))
        assertTrue(read<EventTicketWire>("events.ticket").ticket.isNotEmpty())

        val unchanged = KimaJson.decodeFromString(PlaybackStateWire.serializer(), """{"unchanged":true,"updatedAt":"2026-01-01T12:00:00.000Z"}""")
        assertTrue(unchanged.unchanged)

        // The queue is written by every kind of client: a length with a fraction, or none, is still read.
        val odd = KimaJson.decodeFromString(PlaybackStateWire.serializer(), """{"queue":[{"id":"a","duration":211.6},{"id":"b","duration":null,"artist":null}]}""")
        assertEquals(listOf(212, 0), odd.queue!!.map { it.duration })
    }

    @Test
    fun `what this app sends when it saves the queue is what the server's example sends`() {
        val example = Fixtures.file("playback-state.save").getValue("request").jsonObject.getValue("body")
        val request = KimaJson.decodeFromJsonElement(SavePlaybackStateRequest.serializer(), example)
        assertEquals(example, KimaJson.encodeToJsonElement(SavePlaybackStateRequest.serializer(), request))
        // A small update leaves out the queue instead of sending a null that would empty it.
        val small = KimaJson.encodeToString(SavePlaybackStateRequest.serializer(), SavePlaybackStateRequest(playbackType = "track", trackId = "t", currentIndex = 2, position = 5))
        assertEquals("""{"playbackType":"track","trackId":"t","currentIndex":2,"position":5}""", small)
    }

    @Test
    fun `radio, Flow and similar tracks carry their artist, album and cover`() {
        val radio = read<RadioWire>("radio.tracks").tracks.map { it.toTrack() }
        val daybreak = radio.single { it.id == "contract-track-1" }
        assertEquals("Aurora Fields", daybreak.artistName)
        assertEquals("First Light", daybreak.albumTitle)
        assertEquals("native:albums/contract-album-1.png", daybreak.coverArt)
        assertTrue(daybreak.playable)

        val flow = read<FlowWire>("flow.tracks").toFlowBatch()
        assertEquals("contract-track-2", flow.seedTrackId)
        assertEquals("contract-track-2", flow.tracks.first().id)
        assertTrue(flow.feedback.isEmpty())
        assertEquals("less", read<FlowFeedbackWire>("flow.feedback").feedback)
        assertNull(read<FlowFeedbackWire>("flow.feedback.remove").feedback)

        val similar = read<SimilarWire>("similar.tracks").tracks.map { it.toTrack() }
        assertEquals("contract-track-2", similar.first().id)
        // Here the cover is called coverUrl.
        assertEquals("native:albums/contract-album-1.png", similar.first().coverArt)
        assertEquals(404, Fixtures.status("similar.not-analysed"))
    }

    @Test
    fun `stations, mixes and moods`() {
        assertEquals(listOf(Genre("ambient", 19)), read<GenresWire>("radio.genres").toGenres())
        assertEquals(listOf(Decade(1990, 15)), read<DecadesWire>("radio.decades").toDecades())

        val mixes = KimaJson.decodeFromString(ListSerializer(MixWire.serializer()), Fixtures.body("mixes.list")).map { it.toMix() }
        assertEquals("Your 1990s Mix", mixes.single().name)
        assertEquals(15, mixes.single().trackCount)

        val detail = read<MixWire>("mixes.detail").toMixDetail()
        assertEquals(listOf("contract-mood-01", "contract-mood-02"), detail.tracks.map { it.id })
        assertEquals("The Slow Hours", detail.tracks[0].artistName)
        assertEquals("Evenings", detail.tracks[0].albumTitle)

        val moods = KimaJson.decodeFromString(ListSerializer(MoodWire.serializer()), Fixtures.body("mixes.moods")).map { it.toMood() }
        assertEquals(listOf("chill"), moods.filter { it.available }.map { it.id })
        assertEquals("Calm Mix", read<MixWire>("mixes.mood").toMixDetail().mix.name)
    }

    @Test
    fun `the home screen lists artists and leaves out what is not music`() {
        assertEquals(listOf("Aurora Fields"), read<RecentlyListenedWire>("home.recently-listened").toArtists().map { it.name })
        val mixed = KimaJson.decodeFromString(
            RecentlyListenedWire.serializer(),
            """{"items":[{"id":"b","type":"audiobook","name":"A book"},{"id":"a","type":"artist","name":"A band"},{"id":"x","type":"hologram","name":"?"}]}""",
        )
        assertEquals(listOf("A band"), mixed.toArtists().map { it.name })
        val added = read<RecentlyAddedWire>("home.recently-added").artists.map { it.toArtist() }
        assertEquals(3, added.size)
        assertEquals(2, added.first().albumCount)
    }

    @Test
    fun `lyrics with times become lines, and no lyrics is empty`() {
        val lyrics = read<LyricsWire>("lyrics").toLyrics()
        assertTrue(lyrics.synced)
        assertEquals(listOf(LyricLine(200, "Light comes over the fields"), LyricLine(700, "And the day begins")), lyrics.lines)
        assertEquals("Light comes over the fields\nAnd the day begins", lyrics.plain)
        assertTrue(read<LyricsWire>("lyrics.none").toLyrics().isEmpty)
        assertEquals("nl", read<LanguageWire>("settings.language").language)
        assertEquals("""{"language":null}""", Bodies.language(null).toString())
    }

    @Test
    fun `lyric times in every form files carry them`() {
        val lines = Lrc.parse(
            """
            [ar: Somebody]
            [00:12.5] half a second
            [00:01] no fraction
            [01:02.345] thousandths
            [00:20.10][00:40.10] sung twice
            [00:05:50] colon before the fraction
            not a lyric line
            [00:30.00]
            """.trimIndent(),
        )
        assertEquals(
            listOf(1_000L to "no fraction", 5_500L to "colon before the fraction", 12_500L to "half a second", 20_100L to "sung twice", 30_000L to "", 40_100L to "sung twice", 62_345L to "thousandths"),
            lines.map { it.atMillis to it.text },
        )
        assertEquals(-1, Lrc.lineAt(lines, 999))
        assertEquals(0, Lrc.lineAt(lines, 1_000))
        assertEquals(2, Lrc.lineAt(lines, 19_000))
        assertEquals(6, Lrc.lineAt(lines, 600_000))
        assertTrue(Lrc.parse(null).isEmpty())
        assertTrue(Lrc.parse("just words\nwithout times").isEmpty())
    }

    @Test
    fun `play reports`() {
        assertTrue(read<PlayReportWire>("plays.report").recorded)
        val refused = read<PlayReportWire>("plays.report.not-counted")
        assertFalse(refused.recorded)
        assertEquals("not-enough-listened", refused.reason)
    }

    @Test
    fun `a play reported later says when it happened, and one reported at once does not`() {
        assertEquals("""{"trackId":"t","secondsListened":240}""", KimaJson.encodeToString(PlayRequest.serializer(), PlayRequest("t", 240)))
        // What the server's own example of a late report sends is what this app sends.
        val example = Fixtures.file("plays.report.later").getValue("request").jsonObject.getValue("body")
        val sent = KimaJson.encodeToJsonElement(PlayRequest.serializer(), PlayRequest("contract-track-2", 240, "2026-01-01T12:00:00.000Z"))
        assertEquals(example, sent)
        assertTrue(read<PlayReportWire>("plays.report.later").recorded)
    }

    @Test
    fun `the library revision is a token, and a server that says nothing gives none`() {
        assertEquals("4f1c2a9d0b7e6358", read<LibraryRevisionWire>("library.revision").revision)
        assertEquals("", KimaJson.decodeFromString(LibraryRevisionWire.serializer(), "{}").revision)
    }

    @Test
    fun `keeping music offline is allowed unless the server says otherwise`() {
        assertTrue(read<BootstrapWire>("client.bootstrap").toAccount().canKeepOffline)
        val older = """{"user":{"id":"u"},"permissions":{"admin":false}}"""
        assertTrue(KimaJson.decodeFromString(BootstrapWire.serializer(), older).toAccount().canKeepOffline)
        val refused = """{"user":{"id":"u"},"permissions":{"keepOffline":false}}"""
        assertFalse(KimaJson.decodeFromString(BootstrapWire.serializer(), refused).toAccount().canKeepOffline)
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
