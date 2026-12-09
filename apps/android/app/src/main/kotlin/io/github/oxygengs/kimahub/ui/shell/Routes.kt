package io.github.oxygengs.kimahub.ui.shell

import kotlinx.serialization.Serializable

/** The pages of the app. Each is a small value, so the system can bring the pile of pages back after a pause. */
@Serializable
data object HomeRoute

@Serializable
data object SearchRoute

@Serializable
data object LibraryRoute

@Serializable
data object LikedRoute

@Serializable
data object RadioRoute

/** One of the day's mixes, or (with [mood]) a fresh mix for the mood that [id] names. */
@Serializable
data class MixRoute(val id: String, val mood: Boolean = false)

/** The tracks that sound like the track [trackId]; [title] is that track's, for the top of the page. */
@Serializable
data class SimilarRoute(val trackId: String, val title: String = "")

@Serializable
data class AlbumRoute(val id: String)

@Serializable
data class ArtistRoute(val id: String)

@Serializable
data class PlaylistRoute(val id: String)

/** What is kept on the device. */
@Serializable
data object DownloadsRoute

/** The podcasts the account follows. */
@Serializable
data object PodcastsRoute

/** Shows to follow: the popular ones, and one by the address of its feed. */
@Serializable
data object PodcastFindRoute

/** A show before it is followed. [id] is the suggestion's; [title] is for the top of the page while it loads. */
@Serializable
data class PodcastPreviewRoute(val id: String, val title: String = "")

@Serializable
data class PodcastRoute(val id: String)

@Serializable
data object AudiobooksRoute

@Serializable
data class AudiobookRoute(val id: String)

@Serializable
data object NotificationsRoute

@Serializable
data object DiscoverRoute

@Serializable
data object ReleaseRadarRoute

/** A path from the track [trackId] to one that is chosen on the page; [title] is that first track's. */
@Serializable
data class SongPathRoute(val trackId: String, val title: String = "")

@Serializable
data object SettingsRoute

@Serializable
data object LicensesRoute

@Serializable
data object DiagnosisRoute
