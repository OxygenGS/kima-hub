package io.github.oxygengs.kimahub.core.contract

import io.github.oxygengs.kimahub.core.model.CastRefusal
import io.github.oxygengs.kimahub.core.model.CastState
import io.github.oxygengs.kimahub.core.model.CastStatus
import io.github.oxygengs.kimahub.core.model.CastTrack
import io.github.oxygengs.kimahub.core.model.Decade
import io.github.oxygengs.kimahub.core.model.Genre
import io.github.oxygengs.kimahub.core.model.LyricLine
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.AppContract
import io.github.oxygengs.kimahub.core.net.CoverReferences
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
        // A desktop app with administrator rights (S27). Never this app; the answer has the same shape.
        "client.bootstrap.administrator" to BootstrapWire.serializer(),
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
        "podcasts.list" to ListSerializer(PodcastWire.serializer()),
        "podcasts.detail" to PodcastWire.serializer(),
        "podcasts.episodes" to EpisodePageWire.serializer(),
        "podcasts.subscribe" to PodcastSubscribedWire.serializer(),
        "podcasts.unsubscribe" to SuccessWire.serializer(),
        "podcasts.refresh" to PodcastRefreshedWire.serializer(),
        "podcasts.top" to ListSerializer(PodcastTopWire.serializer()),
        "podcasts.preview" to PodcastPreviewWire.serializer(),
        "podcasts.progress.save" to ProgressSavedWire.serializer(),
        "podcasts.progress.clear" to SuccessWire.serializer(),
        "audiobooks.list" to AudiobookListWire.serializer(),
        "audiobooks.off" to AudiobookListWire.serializer(),
        "audiobooks.detail" to AudiobookWire.serializer(),
        "audiobooks.series" to ListSerializer(AudiobookWire.serializer()),
        "audiobooks.progress.save" to ProgressSavedWire.serializer(),
        "audiobooks.progress.clear" to SuccessWire.serializer(),
        "notifications.list" to ListSerializer(NotificationWire.serializer()),
        "notifications.unread-count" to UnreadCountWire.serializer(),
        "notifications.read" to SuccessWire.serializer(),
        "notifications.read-all" to SuccessWire.serializer(),
        "notifications.clear" to SuccessWire.serializer(),
        "notifications.clear-all" to SuccessWire.serializer(),
        "vibe.search" to VibeSearchWire.serializer(),
        "vibe.search.unavailable" to ErrorWire.serializer(),
        "vibe.path" to VibePathWire.serializer(),
        "vibe.path.not-analysed" to ErrorWire.serializer(),
        "discover.current" to DiscoverWire.serializer(),
        "releases.radar" to ReleaseRadarWire.serializer(),
        "releases.download" to ReleaseStartedWire.serializer(),
        "releases.download.refused" to ErrorWire.serializer(),
        "cast.devices" to CastDevicesWire.serializer(),
        "cast.devices.none" to CastDevicesWire.serializer(),
        "cast.status" to CastStatusWire.serializer(),
        "cast.status.idle" to CastStatusWire.serializer(),
        "cast.status.ended" to CastStatusWire.serializer(),
        "cast.play" to CastStatusWire.serializer(),
        "cast.play.invalid" to CastRefusalWire.serializer(),
        "cast.play.device-gone" to CastRefusalWire.serializer(),
        "cast.play.nothing-castable" to CastRefusalWire.serializer(),
        "cast.play.unreachable" to CastRefusalWire.serializer(),
        "cast.control" to CastStatusWire.serializer(),
        "cast.control.invalid" to CastRefusalWire.serializer(),
        "cast.control.not-casting" to CastRefusalWire.serializer(),
        // Level 6, which the app does not ask for yet: read here so that it can.
        "cast.queue" to CastStatusWire.serializer(),
        "cast.queue.not-casting" to CastRefusalWire.serializer(),
        "cast.stop" to CastStatusWire.serializer(),
        "error.not-signed-in" to ErrorWire.serializer(),
        "error.not-found" to ErrorWire.serializer(),
        "error.not-an-api-key" to ErrorWire.serializer(),
    )

    /** Answers without a JSON body: the app reads their status and headers. */
    private val headerOnly = setOf(
        "playback.stream", "playback.stream.range", "playback.cover-art",
        "podcasts.cover", "podcasts.episode-cover", "podcasts.stream", "podcasts.stream.range",
        "audiobooks.cover", "audiobooks.stream", "audiobooks.stream.range",
    )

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
        assertEquals(6, info.apiLevel)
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
        assertEquals(setOf("cast", "discover", "likes", "lyrics", "notifications", "playbackPosition", "podcasts"), account.capabilities)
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

    @Test
    fun `what a server of level 4 offers is asked of the account, and a flag alone is not enough`() {
        val account = read<BootstrapWire>("client.bootstrap").toAccount()
        assertEquals(6, account.apiLevel)
        assertTrue(account.supportsPodcasts && account.supportsSpoken && account.supportsNotifications && account.supportsDiscover)
        assertFalse(account.supportsAudiobooks || account.supportsVibeSearch || account.supportsReleaseRadar)
        assertTrue("Episodes may be kept: podcasts and the permission", account.canKeepEpisodes)
        assertFalse("This account may not request albums", account.canRequestReleases)

        // The same flags on a server below level 4: nothing of it is there. `podcasts` was a flag before.
        val older = account.copy(apiLevel = 3)
        assertFalse(older.supportsPodcasts || older.supportsSpoken || older.supportsNotifications || older.supportsDiscover || older.canKeepEpisodes)

        val everything = account.copy(capabilities = account.capabilities + setOf("audiobooks", "vibe", "releaseRadar"), canRequestAlbums = true)
        assertTrue(everything.supportsAudiobooks && everything.supportsVibeSearch && everything.supportsReleaseRadar && everything.canRequestReleases)
        assertFalse("Not without the radar itself", everything.copy(capabilities = setOf("podcasts")).canRequestReleases)
        assertFalse("Not without the permission to keep music", account.copy(canKeepOffline = false).canKeepEpisodes)
    }

    @Test
    fun `podcasts carry their episodes, the place in them and a cover that can be fetched`() {
        val shows = read<List<PodcastWire>>("podcasts.list").map { it.toPodcast() }
        assertEquals(listOf("The Quiet Hours", "Field Notes"), shows.map { it.title })
        assertTrue("A show without episodes yet", shows[1].latest.isEmpty())
        val show = shows.first()
        assertEquals("The Quiet Hours", show.title)
        assertEquals(3, show.episodeCount)
        assertEquals("/podcasts/contract-podcast-1/cover", show.cover)
        val first = show.latest.first()
        assertEquals("contract-podcast-1", first.podcastId)
        assertEquals("The Quiet Hours", first.podcastTitle)
        assertEquals(600.0, first.progress!!.seconds, 0.0)
        assertEquals(600.0, first.progress!!.resumeSeconds, 0.0)
        assertTrue(first.progress!!.underway)
        assertEquals("An episode without a picture shows the show's", show.cover, show.latest[1].cover)
        assertNull(show.latest[1].progress)
        assertEquals("A feed that does not say how long", 0, show.latest[2].durationSeconds)

        val detail = read<PodcastWire>("podcasts.detail").toPodcastDetail()
        assertEquals(3, detail.episodeTotal)
        assertEquals("https://feeds.example.org/quiet-hours.xml", detail.feedUrl)
        // A full address outside the server: marked, so that it is fetched without the key.
        assertEquals(CoverReferences.outside("https://img.example.org/quiet-hours.jpg"), detail.podcast.cover)
        assertEquals(CoverReferences.outside("https://img.example.org/quiet-hours-3.jpg"), detail.episodes.first().cover)
        assertTrue(detail.episodes.first().heldByServer)
        assertEquals(3, detail.episodes.first().episodeNumber)
        assertNull(detail.episodes[2].episodeNumber)

        val page = read<EpisodePageWire>("podcasts.episodes").toEpisodePage(detail.podcast)
        assertEquals(3, page.total)
        assertEquals(1, page.offset)
        assertEquals(listOf("contract-episode-2", "contract-episode-1"), page.episodes.map { it.id })
        assertEquals("The Quiet Hours", page.episodes.first().podcastTitle)
    }

    @Test
    fun `suggested shows and previews are read with what is missing in them`() {
        val top = read<List<PodcastTopWire>>("podcasts.top").map { it.toSuggestion() }
        assertEquals(listOf("1000000001", "deezer:2002"), top.map { it.id })
        assertEquals("https://feeds.example.org/quiet-hours.xml", top[0].feedUrl)
        assertNull(top[1].feedUrl)
        assertNull(top[1].itunesId)
        assertEquals("", top[1].author)

        val preview = read<PodcastPreviewWire>("podcasts.preview").toPreview()
        assertTrue(preview.isSubscribed)
        assertEquals("contract-podcast-1", preview.subscribedPodcastId)
        assertFalse("Already followed", preview.canSubscribe)
        assertEquals(3, preview.episodes.size)
        assertEquals(1800, preview.episodes.first().durationSeconds)

        // Everything a catalogue may leave out, left out or null.
        val bare = KimaJson.decodeFromString(PodcastPreviewWire.serializer(), """{"title":"Bare","author":null,"description":null,"coverUrl":null,"feedUrl":null,"itunesId":null,"previewEpisodes":[{"title":"One","publishedAt":null,"duration":null}]}""").toPreview()
        assertEquals("", bare.author)
        assertFalse(bare.canSubscribe)
        assertEquals(0, bare.episodes.single().durationSeconds)
        val sparse = KimaJson.decodeFromString(ListSerializer(PodcastTopWire.serializer()), """[{"id":"7","title":"T","author":null,"coverUrl":null,"genres":null,"episodeCount":null}]""").single().toSuggestion()
        assertEquals(emptyList<String>(), sparse.genres)
        assertEquals(0, sparse.episodeCount)
    }

    @Test
    fun `the list of audiobooks is read as an array and as the object of a server without them`() {
        val on = read<AudiobookListWire>("audiobooks.list").toBookshelf()
        assertTrue(on.enabled)
        assertEquals(listOf("contract-book-1", "contract-book-2"), on.books.map { it.id })
        val off = read<AudiobookListWire>("audiobooks.off").toBookshelf()
        assertFalse(off.enabled)
        assertTrue(off.books.isEmpty())

        val book = on.books.first()
        assertEquals("/audiobooks/contract-book-1/cover", book.cover)
        assertEquals(7200.5, book.durationSeconds, 0.0)
        assertEquals(1830.0, book.progress!!.seconds, 0.0)
        assertEquals("Northern Tales", book.series!!.name)
        assertEquals(1.0, book.series!!.sequenceNumber!!, 0.0)
        assertNull(on.books[1].cover)
        assertNull(on.books[1].narrator)

        val shelf = on.shelves.single() as io.github.oxygengs.kimahub.core.model.BookShelf.Series
        assertEquals("Northern Tales", shelf.name)
        assertEquals(listOf("The Long Winter", "A Short Summer"), shelf.books.map { it.title })
        assertEquals("What goes on is told from the list itself", listOf("contract-book-1"), on.continueListening.map { it.id })
    }

    @Test
    fun `a book comes with its files and its chapters, counted over the whole book`() {
        val detail = read<AudiobookWire>("audiobooks.detail").toAudiobookDetail()
        assertEquals(listOf(1, 2), detail.files.map { it.index })
        assertEquals(listOf(0.0, 3600.0), detail.files.map { it.startOffsetSeconds })
        assertEquals(3600.5, detail.files[1].durationSeconds, 0.0)
        assertEquals(listOf("The First Snow", "The Frozen Road", "Thaw"), detail.chapters.map { it.title })
        assertEquals(listOf(0.0, 1800.0, 3600.0), detail.chapters.map { it.startSeconds })

        val series = read<List<AudiobookWire>>("audiobooks.series").map { it.toAudiobook() }
        assertEquals(listOf("1", "2"), series.map { it.series!!.sequence })
    }

    @Test
    fun `saving a place sends what the server's example sends, and an answer that saved nothing says so`() {
        for (name in listOf("podcasts.progress.save", "audiobooks.progress.save")) {
            val example = Fixtures.file(name).getValue("request").jsonObject.getValue("body").jsonObject
            val sent = KimaJson.encodeToJsonElement(
                ProgressRequest.serializer(),
                ProgressRequest(example.getValue("currentTime").toString().toDouble(), example["duration"]?.toString()?.toDouble(), example.getValue("isFinished").toString().toBoolean()),
            ).jsonObject
            assertEquals(name, example.keys, sent.keys)
            assertEquals(name, example.getValue("currentTime").toString().toDouble(), sent.getValue("currentTime").toString().toDouble(), 0.0)
            assertTrue(read<ProgressSavedWire>(name).success)
        }
        val notSaved = KimaJson.decodeFromString(ProgressSavedWire.serializer(), """{"success":false,"message":"Audiobookshelf is not enabled"}""")
        assertFalse(notSaved.success)
        assertNull(notSaved.progress)
    }

    @Test
    fun `notifications keep their kind as the server names it, also one this app does not know`() {
        val notices = read<List<NotificationWire>>("notifications.list").map { it.toNotice() }
        assertEquals(listOf("download_complete", "playlist_ready", "error"), notices.map { it.type })
        assertEquals(listOf(false, true, false), notices.map { it.read })
        assertNull(notices[2].message)
        assertEquals(2, read<UnreadCountWire>("notifications.unread-count").count)
        val unknown = KimaJson.decodeFromString(NotificationWire.serializer(), """{"id":"n","type":"something_new","title":"T","metadata":[1,2]}""").toNotice()
        assertEquals("something_new", unknown.type)
        assertFalse(unknown.read)
    }

    @Test
    fun `vibe answers become plain lists of tracks`() {
        val found = read<VibeSearchWire>("vibe.search").tracks.map { it.toTrack() }
        assertEquals("Hour 3", found.first().title)
        assertEquals("Meridian", found.first().artistName)
        assertEquals(243, found.first().durationSeconds)

        val journey = read<VibePathWire>("vibe.path").toTracks()
        assertEquals("The journey starts with the first track and ends with the last", "Hour 1" to "Hour 8", journey.first().title to journey.last().title)
        assertEquals(journey.size, journey.distinctBy { it.id }.size)
        assertEquals(504, Fixtures.status("vibe.search.unavailable"))
        assertEquals(400, Fixtures.status("vibe.path.not-analysed"))
    }

    @Test
    fun `discover weekly and the release radar say what can be played and what can be asked for`() {
        val week = read<DiscoverWire>("discover.current").toDiscoverWeek()
        assertFalse(week.stale)
        assertEquals(listOf("Fields"), week.tracks.map { it.title })
        assertEquals("What is still being fetched is not offered to play", 1, week.pending.size)
        assertEquals(listOf("Pale Signal"), week.unavailable.map { it.title })

        val radar = read<ReleaseRadarWire>("releases.radar").toReleaseRadar()
        assertEquals(listOf("Second Light"), radar.upcoming.map { it.title })
        assertEquals(listOf(true, false), radar.recent.map { it.canRequest })
        assertTrue(radar.recent[1].inLibrary)
        assertEquals(CoverReferences.outside("https://img.example.org/second-light.jpg"), radar.upcoming.single().cover)
        assertEquals(3, (radar.upcoming + radar.recent).map { it.key }.distinct().size)
        assertEquals(403, Fixtures.status("releases.download.refused"))
        assertEquals("canRequestAlbums", Fixtures.bodyElement("releases.download.refused").jsonObject.getValue("permission").toString().trim('"'))
    }

    @Test
    fun `episodes and books stream like tracks do, and their covers are pictures`() {
        for (name in listOf("podcasts.stream.range", "audiobooks.stream.range")) {
            assertEquals(name, 206, Fixtures.status(name))
            assertTrue(name, Fixtures.headers(name).getValue("content-range").startsWith("bytes "))
        }
        for (name in listOf("podcasts.stream", "audiobooks.stream")) assertEquals(name, "bytes", Fixtures.headers(name)["accept-ranges"])
        for (name in listOf("podcasts.cover", "podcasts.episode-cover", "audiobooks.cover")) assertTrue(name, Fixtures.headers(name).getValue("content-type").startsWith("image/"))
    }

    private inline fun <reified T> read(name: String): T = KimaJson.decodeFromString(Fixtures.body(name))

    @Test
    fun `casting is offered by a server of level 5 that names it, and not by a flag alone`() {
        val account = read<BootstrapWire>("client.bootstrap").toAccount()
        assertEquals(5, AppContract.API_LEVEL)
        assertEquals(2, AppContract.MIN_SERVER_API_LEVEL)
        assertTrue(account.supportsCast)
        assertFalse("A server of level 4 had the flag before its routes were under contract", account.copy(apiLevel = 4).supportsCast)
        assertFalse(account.copy(capabilities = account.capabilities - "cast").supportsCast)
        // What level 4 brought stays as it was.
        assertTrue(account.copy(apiLevel = 4).supportsPodcasts)
    }

    @Test
    fun `the speakers are read with where they come from, and none found is an empty list`() {
        val speakers = read<CastDevicesWire>("cast.devices").devices.map { it.toSpeaker() }
        assertEquals(listOf("Kitchen", "Living Room TV", "Soundbar", "Speaker 192.168.1.21"), speakers.map { it.name })
        assertEquals(listOf(true, false, false, false), speakers.map { it.added })
        assertEquals("Chromecast", speakers[1].model)
        assertNull(speakers[0].model)
        assertEquals(emptyList<CastDeviceWire>(), read<CastDevicesWire>("cast.devices.none").devices)
        assertEquals(200, Fixtures.status("cast.devices.none"))
        // A kind of speaker this app does not know is one that was found.
        assertFalse(KimaJson.decodeFromString(CastDeviceWire.serializer(), """{"id":"x","name":"N","source":"paired","model":null}""").toSpeaker().added)
    }

    @Test
    fun `what is being cast says where the speaker is, in seconds`() {
        val playing = read<CastStatusWire>("cast.status").toStatus()
        assertTrue(playing.active)
        assertEquals("Kitchen", playing.speakerName)
        assertEquals("contract-speaker-1", playing.speakerId)
        assertEquals(CastState.Playing, playing.state)
        assertEquals("contract-track-1", playing.track?.id)
        assertEquals("Daybreak", playing.track?.title)
        assertEquals("Aurora Fields", playing.track?.artist)
        assertEquals("native:albums/contract-album-1.png", playing.track?.cover)
        assertEquals(2, playing.queueLength)
        assertTrue(playing.hasNext && playing.sounding && !playing.finished)
        assertNotNull(playing.volume)

        val started = read<CastStatusWire>("cast.play").toStatus()
        assertEquals(CastState.Buffering, started.state)
        assertEquals(0.5, started.positionSeconds, 0.0)
        assertTrue("A speaker that is loading shows a pause button", started.sounding)

        val paused = read<CastStatusWire>("cast.control").toStatus()
        assertEquals(CastState.Paused, paused.state)
        assertEquals(12.0, paused.positionSeconds, 0.0)
        assertEquals(0.4, paused.volume!!, 0.0)
        assertFalse(paused.sounding)
    }

    @Test
    fun `nothing being cast is told apart from a cast the speaker ended`() {
        for (name in listOf("cast.status.idle", "cast.stop")) {
            val nothing = read<CastStatusWire>(name).toStatus()
            assertFalse(nothing.active)
            assertEquals(CastState.Ended, nothing.state)
            assertNull(nothing.track)
            assertNull(nothing.speakerName)
            assertNull(nothing.volume)
            assertFalse(nothing.endedBySpeaker)
            assertFalse(nothing.sounding || nothing.hasNext || nothing.finished)
        }
        val ended = read<CastStatusWire>("cast.status.ended").toStatus()
        assertFalse(ended.active)
        assertTrue("The server's sentence is English; the app says it in its own words", ended.endedBySpeaker)
    }

    @Test
    fun `a speaker that plays moves on by the clock, and never past the end of the track`() {
        val playing = CastStatus(active = true, state = CastState.Playing, positionSeconds = 10.0, track = CastTrack("t", "T", durationSeconds = 15.0))
        assertEquals(10.0, playing.positionAfter(0), 0.0)
        assertEquals(12.5, playing.positionAfter(2_500), 0.0)
        assertEquals(15.0, playing.positionAfter(60_000), 0.0)
        assertEquals(10.0, playing.positionAfter(-5), 0.0)
        assertEquals("A paused speaker stays where it is", 10.0, playing.copy(state = CastState.Paused).positionAfter(9_000), 0.0)
        assertEquals("So does one that is loading", 10.0, playing.copy(state = CastState.Buffering).positionAfter(9_000), 0.0)
        assertEquals("A track of unknown length is not held back", 70.0, playing.copy(track = null).positionAfter(60_000), 0.0)
    }

    @Test
    fun `a state or a refusal this app does not know does not break it`() {
        val odd = KimaJson.decodeFromString(CastStatusWire.serializer(), """{"active":true,"device":{"id":"d","name":"Den"},"state":"WARMING_UP","volume":null,"track":null}""").toStatus()
        assertTrue(odd.active)
        assertEquals(CastState.Buffering, odd.state)
        assertNull(odd.track)
        // Active without a speaker is nothing to steer.
        assertFalse(KimaJson.decodeFromString(CastStatusWire.serializer(), """{"active":true,"device":null,"state":"PLAYING"}""").toStatus().active)
        assertEquals(CastRefusal.Other, CastRefusal.fromCode("CAST_SOMETHING_NEW"))
        assertEquals(CastRefusal.Other, CastRefusal.fromCode(null))
    }

    @Test
    fun `refusals about casting are told apart by their code, not by their status or their words`() {
        fun why(name: String) = CastRefusal.fromCode(read<CastRefusalWire>(name).code)
        assertEquals(CastRefusal.SpeakerGone, why("cast.play.device-gone"))
        assertEquals(CastRefusal.NothingCastable, why("cast.play.nothing-castable"))
        assertEquals(CastRefusal.SpeakerUnreachable, why("cast.play.unreachable"))
        assertEquals(Fixtures.status("cast.play.nothing-castable"), Fixtures.status("cast.play.unreachable"))
        assertEquals(CastRefusal.Other, why("cast.play.invalid"))
        assertEquals(CastRefusal.Other, why("cast.control.invalid"))
        assertEquals(CastRefusal.NotCasting, why("cast.control.not-casting"))
        assertEquals(CastRefusal.SpeakerRefused, CastRefusal.fromCode("CAST_SPEAKER_REFUSED"))
        assertEquals(CastRefusal.CommandFailed, CastRefusal.fromCode("CAST_COMMAND_FAILED"))
        // A command that was refused comes with what is being cast now.
        assertEquals(409, Fixtures.status("cast.control.not-casting"))
        assertFalse(read<CastRefusalWire>("cast.control.not-casting").status!!.toStatus().active)
    }

    @Test
    fun `what this app sends to cast is what the server's examples send`() {
        val play = CastPlayRequest("contract-speaker-1", listOf("contract-track-3", "contract-track-1", "contract-track-2"), startIndex = 1, position = 0.5, mediaBase = "http://192.168.1.10:3030")
        assertEquals(Fixtures.file("cast.play").getValue("request").jsonObject.getValue("body"), KimaJson.encodeToJsonElement(CastPlayRequest.serializer(), play))
        // A command without a value sends none: the server takes no empty one.
        assertEquals(Fixtures.file("cast.control").getValue("request").jsonObject.getValue("body"), KimaJson.encodeToJsonElement(CastControlRequest.serializer(), CastControlRequest("pause")))
        assertEquals("""{"action":"seek","value":42.5}""", KimaJson.encodeToString(CastControlRequest.serializer(), CastControlRequest("seek", 42.5)))
    }
}
