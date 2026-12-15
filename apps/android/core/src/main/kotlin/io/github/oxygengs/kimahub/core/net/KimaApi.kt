package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.AddTracksRequest
import io.github.oxygengs.kimahub.core.contract.AlbumPageWire
import io.github.oxygengs.kimahub.core.contract.AlbumWire
import io.github.oxygengs.kimahub.core.contract.ApiKeyCreatedWire
import io.github.oxygengs.kimahub.core.contract.ArtistPageWire
import io.github.oxygengs.kimahub.core.contract.ArtistWire
import io.github.oxygengs.kimahub.core.contract.AudiobookListWire
import io.github.oxygengs.kimahub.core.contract.AudiobookWire
import io.github.oxygengs.kimahub.core.contract.BootstrapWire
import io.github.oxygengs.kimahub.core.contract.CastControlRequest
import io.github.oxygengs.kimahub.core.contract.CastDevicesWire
import io.github.oxygengs.kimahub.core.contract.CastPlayRequest
import io.github.oxygengs.kimahub.core.contract.CastQueueRequest
import io.github.oxygengs.kimahub.core.contract.CastStatusWire
import io.github.oxygengs.kimahub.core.contract.CreateKeyRequest
import io.github.oxygengs.kimahub.core.contract.CreatePlaylistRequest
import io.github.oxygengs.kimahub.core.contract.DecadesWire
import io.github.oxygengs.kimahub.core.contract.DeviceLinkedWire
import io.github.oxygengs.kimahub.core.contract.DiscoverWire
import io.github.oxygengs.kimahub.core.contract.EpisodePageWire
import io.github.oxygengs.kimahub.core.contract.EventTicketWire
import io.github.oxygengs.kimahub.core.contract.FlowFeedbackRequest
import io.github.oxygengs.kimahub.core.contract.FlowFeedbackWire
import io.github.oxygengs.kimahub.core.contract.FlowRequest
import io.github.oxygengs.kimahub.core.contract.FlowWire
import io.github.oxygengs.kimahub.core.contract.GenresWire
import io.github.oxygengs.kimahub.core.contract.ItemMovedWire
import io.github.oxygengs.kimahub.core.contract.LanguageWire
import io.github.oxygengs.kimahub.core.contract.LibraryRevisionWire
import io.github.oxygengs.kimahub.core.contract.LikeWire
import io.github.oxygengs.kimahub.core.contract.LikedIdsWire
import io.github.oxygengs.kimahub.core.contract.LinkRequest
import io.github.oxygengs.kimahub.core.contract.LoginRequest
import io.github.oxygengs.kimahub.core.contract.LoginWire
import io.github.oxygengs.kimahub.core.contract.LoudnessWire
import io.github.oxygengs.kimahub.core.contract.LyricsWire
import io.github.oxygengs.kimahub.core.contract.MessageWire
import io.github.oxygengs.kimahub.core.contract.MixWire
import io.github.oxygengs.kimahub.core.contract.MoodWire
import io.github.oxygengs.kimahub.core.contract.NotificationWire
import io.github.oxygengs.kimahub.core.contract.PlayReportWire
import io.github.oxygengs.kimahub.core.contract.PlayRequest
import io.github.oxygengs.kimahub.core.contract.PlaybackStateWire
import io.github.oxygengs.kimahub.core.contract.PlaylistSavedWire
import io.github.oxygengs.kimahub.core.contract.PlaylistWire
import io.github.oxygengs.kimahub.core.contract.PodcastPreviewWire
import io.github.oxygengs.kimahub.core.contract.PodcastRefreshedWire
import io.github.oxygengs.kimahub.core.contract.PodcastSubscribedWire
import io.github.oxygengs.kimahub.core.contract.PodcastTopWire
import io.github.oxygengs.kimahub.core.contract.PodcastWire
import io.github.oxygengs.kimahub.core.contract.PrewarmWire
import io.github.oxygengs.kimahub.core.contract.ProgressRequest
import io.github.oxygengs.kimahub.core.contract.ProgressSavedWire
import io.github.oxygengs.kimahub.core.contract.RadioWire
import io.github.oxygengs.kimahub.core.contract.RecentlyAddedWire
import io.github.oxygengs.kimahub.core.contract.RecentlyListenedWire
import io.github.oxygengs.kimahub.core.contract.ReleaseRadarWire
import io.github.oxygengs.kimahub.core.contract.ReleaseRequest
import io.github.oxygengs.kimahub.core.contract.ReleaseStartedWire
import io.github.oxygengs.kimahub.core.contract.RemovedWire
import io.github.oxygengs.kimahub.core.contract.SavePlaybackStateRequest
import io.github.oxygengs.kimahub.core.contract.SearchWire
import io.github.oxygengs.kimahub.core.contract.SimilarWire
import io.github.oxygengs.kimahub.core.contract.SubscribeRequest
import io.github.oxygengs.kimahub.core.contract.SuccessWire
import io.github.oxygengs.kimahub.core.contract.TrackPageWire
import io.github.oxygengs.kimahub.core.contract.TrackRemovedWire
import io.github.oxygengs.kimahub.core.contract.TracksAddedWire
import io.github.oxygengs.kimahub.core.contract.UnreadCountWire
import io.github.oxygengs.kimahub.core.contract.UpdatePlaylistRequest
import io.github.oxygengs.kimahub.core.contract.VibePathRequest
import io.github.oxygengs.kimahub.core.contract.VibePathWire
import io.github.oxygengs.kimahub.core.contract.VibeSearchRequest
import io.github.oxygengs.kimahub.core.contract.VibeSearchWire
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.Headers
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query

/** The routes of the client contract that the app uses. Nothing else of the server is called. */
interface KimaApi {
    @GET("api/client/bootstrap")
    suspend fun bootstrap(): BootstrapWire

    @POST("api/auth/login")
    suspend fun login(@Body body: LoginRequest): LoginWire

    /** Answers only when the owner approved or denied, or after about 45 seconds. */
    @Headers("$READ_TIMEOUT_HEADER: 75")
    @POST("api/device-link/verify")
    suspend fun verifyLink(@Body body: LinkRequest): DeviceLinkedWire

    /** [bearer] is the short-lived token of a password sign-in, used once for this call. */
    @POST("api/api-keys")
    suspend fun createKey(@Header("Authorization") bearer: String, @Body body: CreateKeyRequest): ApiKeyCreatedWire

    @DELETE("api/api-keys/current")
    suspend fun removeCurrentKey(): RemovedWire

    @GET("api/library/artists")
    suspend fun artists(@Query("limit") limit: Int, @Query("offset") offset: Int, @Query("sortBy") sortBy: String = "name"): ArtistPageWire

    @GET("api/library/artists/{id}/overview")
    suspend fun artistOverview(@Path("id") id: String): ArtistWire

    @GET("api/library/albums")
    suspend fun albums(@Query("limit") limit: Int, @Query("offset") offset: Int, @Query("sortBy") sortBy: String = "name"): AlbumPageWire

    @GET("api/library/albums/{id}")
    suspend fun album(@Path("id") id: String): AlbumWire

    @GET("api/library/tracks")
    suspend fun tracks(@Query("limit") limit: Int, @Query("offset") offset: Int, @Query("sortBy") sortBy: String = "name"): TrackPageWire

    /** [ids]: one to fifty track ids, separated by commas. */
    @GET("api/library/tracks/loudness")
    suspend fun loudness(@Query("ids") ids: String): LoudnessWire

    @GET("api/playlists")
    suspend fun playlists(): List<PlaylistWire>

    @GET("api/playlists/{id}")
    suspend fun playlist(@Path("id") id: String): PlaylistWire

    @POST("api/plays")
    suspend fun reportPlay(@Body body: PlayRequest): PlayReportWire

    @POST("api/library/tracks/{id}/prewarm")
    suspend fun prewarm(@Path("id") id: String, @Query("quality") quality: String): PrewarmWire

    // ---- Contract level 2 ----

    @GET("api/search")
    suspend fun search(@Query("q") query: String, @Query("type") type: String = "all", @Query("limit") limit: Int = 20): SearchWire

    @PUT("api/library/tracks/{id}/like")
    suspend fun like(@Path("id") trackId: String): LikeWire

    @DELETE("api/library/tracks/{id}/like")
    suspend fun unlike(@Path("id") trackId: String): LikeWire

    @GET("api/library/liked")
    suspend fun liked(@Query("limit") limit: Int, @Query("offset") offset: Int): TrackPageWire

    @GET("api/library/liked/ids")
    suspend fun likedIds(): LikedIdsWire

    @POST("api/playlists")
    suspend fun createPlaylist(@Body body: CreatePlaylistRequest): PlaylistSavedWire

    @PUT("api/playlists/{id}")
    suspend fun updatePlaylist(@Path("id") id: String, @Body body: UpdatePlaylistRequest): PlaylistSavedWire

    @DELETE("api/playlists/{id}")
    suspend fun deletePlaylist(@Path("id") id: String): MessageWire

    @POST("api/playlists/{id}/items")
    suspend fun addToPlaylist(@Path("id") id: String, @Body body: AddTracksRequest): TracksAddedWire

    /** By the track's id, not the entry's. */
    @DELETE("api/playlists/{id}/items/{trackId}")
    suspend fun removeFromPlaylist(@Path("id") id: String, @Path("trackId") trackId: String): TrackRemovedWire

    /** [body] comes from [io.github.oxygengs.kimahub.core.contract.Bodies.moveItem]. */
    @PATCH("api/playlists/{id}/items/{itemId}/move")
    suspend fun movePlaylistItem(@Path("id") id: String, @Path("itemId") itemId: String, @Body body: JsonObject): ItemMovedWire

    @GET("api/library/recently-listened")
    suspend fun recentlyListened(@Query("limit") limit: Int): RecentlyListenedWire

    @GET("api/library/recently-added")
    suspend fun recentlyAdded(@Query("limit") limit: Int): RecentlyAddedWire

    @GET("api/library/radio")
    suspend fun radio(@Query("type") type: String, @Query("value") value: String?, @Query("limit") limit: Int): RadioWire

    @GET("api/library/genres")
    suspend fun genres(): GenresWire

    @GET("api/library/decades")
    suspend fun decades(): DecadesWire

    @GET("api/mixes")
    suspend fun mixes(): List<MixWire>

    @GET("api/mixes/{id}")
    suspend fun mix(@Path("id") id: String): MixWire

    @GET("api/mixes/mood/buckets/presets")
    suspend fun moods(): List<MoodWire>

    @GET("api/mixes/mood/buckets/{mood}")
    suspend fun moodMix(@Path("mood") mood: String): MixWire

    @POST("api/vibe/flow")
    suspend fun flow(@Body body: FlowRequest): FlowWire

    @PUT("api/vibe/flow/feedback")
    suspend fun flowFeedback(@Body body: FlowFeedbackRequest): FlowFeedbackWire

    @DELETE("api/vibe/flow/feedback/{trackId}")
    suspend fun removeFlowFeedback(@Path("trackId") trackId: String): FlowFeedbackWire

    @GET("api/vibe/similar/{trackId}")
    suspend fun similar(@Path("trackId") trackId: String, @Query("limit") limit: Int): SimilarWire

    /** The first request for a track can take a while: the server may look the lyrics up elsewhere. */
    @Headers("$READ_TIMEOUT_HEADER: 45")
    @GET("api/library/tracks/{id}/lyrics")
    suspend fun lyrics(@Path("id") trackId: String): LyricsWire

    /** [body] comes from [io.github.oxygengs.kimahub.core.contract.Bodies.language]. */
    @PUT("api/settings/language")
    suspend fun setLanguage(@Body body: JsonObject): LanguageWire

    /**
     * The answer is `null` when nothing is saved, so it is read as plain JSON first. With [since], an
     * unchanged state answers with `unchanged` only.
     */
    @GET("api/playback-state")
    suspend fun playbackState(@Query("since") since: String? = null): JsonElement

    @POST("api/playback-state?compact=1")
    suspend fun savePlaybackState(@Body body: SavePlaybackStateRequest): PlaybackStateWire

    @POST("api/events/ticket")
    suspend fun eventTicket(): EventTicketWire

    // ---- Contract level 3 ----

    /** A server below level 3 answers `404`: the library is then taken as changed. */
    @GET("api/library/revision")
    suspend fun libraryRevision(): LibraryRevisionWire

    // ---- Contract level 4 ----

    /** The followed shows, each with its five newest episodes. Not paged. */
    @GET("api/podcasts")
    suspend fun podcasts(): List<PodcastWire>

    /** One followed show with a page of its episodes. [order] is "newest" or "oldest". */
    @GET("api/podcasts/{id}")
    suspend fun podcast(@Path("id") id: String, @Query("limit") limit: Int, @Query("offset") offset: Int, @Query("order") order: String): PodcastWire

    @GET("api/podcasts/{id}/episodes")
    suspend fun podcastEpisodes(@Path("id") id: String, @Query("limit") limit: Int, @Query("offset") offset: Int, @Query("order") order: String): EpisodePageWire

    /** The server reads the feed before it answers, which takes as long as the publisher takes. */
    @Headers("$READ_TIMEOUT_HEADER: 90")
    @POST("api/podcasts/subscribe")
    suspend fun subscribePodcast(@Body body: SubscribeRequest): PodcastSubscribedWire

    @DELETE("api/podcasts/{id}/unsubscribe")
    suspend fun unsubscribePodcast(@Path("id") id: String): SuccessWire

    /** A GET that changes something: it reads the feed now. Never repeated automatically. */
    @Headers("$READ_TIMEOUT_HEADER: 90")
    @GET("api/podcasts/{id}/refresh")
    suspend fun refreshPodcast(@Path("id") id: String): PodcastRefreshedWire

    @GET("api/podcasts/discover/top")
    suspend fun topPodcasts(@Query("limit") limit: Int): List<PodcastTopWire>

    /** [id] is a suggestion's id: an iTunes number or `deezer:<number>`. */
    @GET("api/podcasts/preview/{id}")
    suspend fun previewPodcast(@Path("id") id: String): PodcastPreviewWire

    @POST("api/podcasts/{podcastId}/episodes/{episodeId}/progress")
    suspend fun saveEpisodeProgress(@Path("podcastId") podcastId: String, @Path("episodeId") episodeId: String, @Body body: ProgressRequest): ProgressSavedWire

    @DELETE("api/podcasts/{podcastId}/episodes/{episodeId}/progress")
    suspend fun clearEpisodeProgress(@Path("podcastId") podcastId: String, @Path("episodeId") episodeId: String): SuccessWire

    /** A bare array, or an object when the server has no Audiobookshelf: [AudiobookListWire] reads both. */
    @GET("api/audiobooks")
    suspend fun audiobooks(): AudiobookListWire

    @GET("api/audiobooks/{id}")
    suspend fun audiobook(@Path("id") id: String): AudiobookWire

    @GET("api/audiobooks/series/{name}")
    suspend fun audiobookSeries(@Path("name") name: String): List<AudiobookWire>

    /** Status 200 also when nothing was saved: see [ProgressSavedWire]. */
    @POST("api/audiobooks/{id}/progress")
    suspend fun saveBookProgress(@Path("id") id: String, @Body body: ProgressRequest): ProgressSavedWire

    @DELETE("api/audiobooks/{id}/progress")
    suspend fun clearBookProgress(@Path("id") id: String): SuccessWire

    /** Not dismissed, newest first, at most a hundred. */
    @GET("api/notifications")
    suspend fun notifications(): List<NotificationWire>

    @GET("api/notifications/unread-count")
    suspend fun unreadNotifications(): UnreadCountWire

    @POST("api/notifications/{id}/read")
    suspend fun readNotification(@Path("id") id: String): SuccessWire

    @POST("api/notifications/read-all")
    suspend fun readAllNotifications(): SuccessWire

    @POST("api/notifications/{id}/clear")
    suspend fun clearNotification(@Path("id") id: String): SuccessWire

    @POST("api/notifications/clear-all")
    suspend fun clearAllNotifications(): SuccessWire

    /** The words are turned into a sound by the analyser, which may take seconds; `504` when it does not answer. */
    @Headers("$READ_TIMEOUT_HEADER: 60")
    @POST("api/vibe/search")
    suspend fun vibeSearch(@Body body: VibeSearchRequest): VibeSearchWire

    /** `400` when the two tracks are the same, too alike, or one has not been analysed. */
    @Headers("$READ_TIMEOUT_HEADER: 60")
    @POST("api/vibe/path")
    suspend fun vibePath(@Body body: VibePathRequest): VibePathWire

    @GET("api/discover/current")
    suspend fun discoverWeek(): DiscoverWire

    @GET("api/releases/radar")
    suspend fun releaseRadar(): ReleaseRadarWire

    /** `403` for an account that may not request albums. */
    @POST("api/releases/download/{albumMbid}")
    suspend fun requestRelease(@Path("albumMbid") albumMbid: String, @Body body: ReleaseRequest): ReleaseStartedWire

    /**
     * The speakers and TVs the server can play on. It looks on the network while it answers, which can
     * take a good part of a minute; [refresh] `1` looks again, and [near] is this device's own address on
     * the Wi-Fi, which tells the server which network to look at. An empty list is not an error.
     */
    @Headers("$READ_TIMEOUT_HEADER: 40")
    @GET("api/cast/devices")
    suspend fun castDevices(@Query("refresh") refresh: String? = null, @Query("near") near: String? = null): CastDevicesWire

    @GET("api/cast/status")
    suspend fun castStatus(): CastStatusWire

    /** Replaces whatever is being cast for the account. The speaker is reached while the server answers. */
    @Headers("$READ_TIMEOUT_HEADER: 50")
    @POST("api/cast/play")
    suspend fun castPlay(@Body body: CastPlayRequest): CastStatusWire

    /** `409` with the status as it is when the speaker did not carry the command out, or nothing is cast. */
    @Headers("$READ_TIMEOUT_HEADER: 20")
    @POST("api/cast/control")
    suspend fun castControl(@Body body: CastControlRequest): CastStatusWire

    /**
     * Contract level 6. Changes what follows the playing track, which plays on, and how the queue
     * repeats. `409` with the status as it is when nothing is cast or the speaker did not take it.
     */
    @Headers("$READ_TIMEOUT_HEADER: 20")
    @POST("api/cast/queue")
    suspend fun castQueue(@Body body: CastQueueRequest): CastStatusWire

    /** Also answers when nothing was being cast. */
    @Headers("$READ_TIMEOUT_HEADER: 20")
    @POST("api/cast/stop")
    suspend fun castStop(): CastStatusWire

    companion object {
        /** Read by the client and removed before the request leaves: seconds to wait for this one answer. */
        const val READ_TIMEOUT_HEADER = "Kima-App-Read-Timeout"
    }
}
