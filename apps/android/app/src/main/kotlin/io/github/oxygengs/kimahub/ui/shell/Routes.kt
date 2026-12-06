package io.github.oxygengs.kimahub.ui.shell

import kotlinx.serialization.Serializable

/** The pages of the app. Each is a small value, so the system can bring the pile of pages back after a pause. */
@Serializable
data object LibraryRoute

@Serializable
data class AlbumRoute(val id: String)

@Serializable
data class ArtistRoute(val id: String)

@Serializable
data class PlaylistRoute(val id: String)

@Serializable
data object SettingsRoute

@Serializable
data object LicensesRoute
