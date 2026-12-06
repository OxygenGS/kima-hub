package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.AlbumPageWire
import io.github.oxygengs.kimahub.core.contract.AlbumWire
import io.github.oxygengs.kimahub.core.contract.ApiKeyCreatedWire
import io.github.oxygengs.kimahub.core.contract.ArtistPageWire
import io.github.oxygengs.kimahub.core.contract.ArtistWire
import io.github.oxygengs.kimahub.core.contract.BootstrapWire
import io.github.oxygengs.kimahub.core.contract.CreateKeyRequest
import io.github.oxygengs.kimahub.core.contract.DeviceLinkedWire
import io.github.oxygengs.kimahub.core.contract.LinkRequest
import io.github.oxygengs.kimahub.core.contract.LoginRequest
import io.github.oxygengs.kimahub.core.contract.LoginWire
import io.github.oxygengs.kimahub.core.contract.LoudnessWire
import io.github.oxygengs.kimahub.core.contract.PlayReportWire
import io.github.oxygengs.kimahub.core.contract.PlayRequest
import io.github.oxygengs.kimahub.core.contract.PlaylistWire
import io.github.oxygengs.kimahub.core.contract.PrewarmWire
import io.github.oxygengs.kimahub.core.contract.RemovedWire
import io.github.oxygengs.kimahub.core.contract.TrackPageWire
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.Headers
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** The routes of the client contract that phase 1 uses. Nothing else of the server is called. */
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

    companion object {
        /** Read by the client and removed before the request leaves: seconds to wait for this one answer. */
        const val READ_TIMEOUT_HEADER = "Kima-App-Read-Timeout"
    }
}
