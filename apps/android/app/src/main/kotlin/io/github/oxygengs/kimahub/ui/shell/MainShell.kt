package io.github.oxygengs.kimahub.ui.shell

import android.net.Uri
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.LocalSavedTracks
import io.github.oxygengs.kimahub.ui.offline.DownloadsScreen
import io.github.oxygengs.kimahub.ui.offline.OfflineViewModel
import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.currentBackStackEntryAsState
import io.github.oxygengs.kimahub.AppLanguage
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.ui.common.Capabilities
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.LocalLikedIds
import io.github.oxygengs.kimahub.ui.common.LocalTrackMenu
import io.github.oxygengs.kimahub.ui.common.TrackMenuActions
import io.github.oxygengs.kimahub.ui.common.TrackMenuSheet
import io.github.oxygengs.kimahub.ui.common.TrackMenuState
import io.github.oxygengs.kimahub.ui.home.HomeScreen
import io.github.oxygengs.kimahub.ui.listen.LikedScreen
import io.github.oxygengs.kimahub.ui.listen.MixScreen
import io.github.oxygengs.kimahub.ui.listen.RadioScreen
import io.github.oxygengs.kimahub.ui.listen.SimilarScreen
import io.github.oxygengs.kimahub.ui.playlists.PlaylistActionsViewModel
import io.github.oxygengs.kimahub.ui.playlists.PlaylistNameDialog
import io.github.oxygengs.kimahub.ui.playlists.PlaylistPicker
import io.github.oxygengs.kimahub.ui.search.SearchScreen
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.net.ServerCertificate
import io.github.oxygengs.kimahub.core.session.Session
import io.github.oxygengs.kimahub.core.theme.KimaTokens
import io.github.oxygengs.kimahub.ui.common.CoverUrls
import io.github.oxygengs.kimahub.ui.common.LocalCoverUrls
import io.github.oxygengs.kimahub.ui.common.LocalWideLayout
import io.github.oxygengs.kimahub.ui.common.NoticeBar
import io.github.oxygengs.kimahub.ui.common.text
import io.github.oxygengs.kimahub.ui.connect.CertificateDetails
import io.github.oxygengs.kimahub.ui.detail.AlbumScreen
import io.github.oxygengs.kimahub.ui.detail.ArtistScreen
import io.github.oxygengs.kimahub.ui.detail.PlaylistScreen
import io.github.oxygengs.kimahub.ui.library.LibraryScreen
import io.github.oxygengs.kimahub.ui.player.MiniPlayer
import io.github.oxygengs.kimahub.ui.player.PlayerScreen
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.settings.DiagnosisScreen
import io.github.oxygengs.kimahub.ui.settings.LicensesScreen
import io.github.oxygengs.kimahub.ui.settings.SettingsScreen

private enum class Tab(val label: Int, val icon: ImageVector) {
    Home(R.string.nav_home, KimaIcons.Home),
    Search(R.string.nav_search, KimaIcons.Search),
    Library(R.string.nav_library, KimaIcons.Playlist),
}

private fun Tab.route(): Any = when (this) {
    Tab.Home -> HomeRoute
    Tab.Search -> SearchRoute
    Tab.Library -> LibraryRoute
}

/** Everything a linked device shows: the pages, the bar of what is playing under them, and the player over them. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MainShell(
    session: Session,
    player: PlayerViewModel = hiltViewModel(),
    shell: ShellViewModel = hiltViewModel(),
    playlists: PlaylistActionsViewModel = hiltViewModel(),
    offline: OfflineViewModel = hiltViewModel(),
) {
    val playerState by player.state.collectAsStateWithLifecycle()
    val notice by shell.notice.collectAsStateWithLifecycle()
    val account by session.account.collectAsStateWithLifecycle()
    val liked by player.liked.collectAsStateWithLifecycle()
    val starting by player.starting.collectAsStateWithLifecycle()
    val navController = rememberNavController()
    var playerOpen by rememberSaveable { mutableStateOf(false) }
    var tab by rememberSaveable { mutableStateOf(Tab.Home) }
    val savedTracks by offline.saved.collectAsStateWithLifecycle()
    val noConnection by offline.noConnection.collectAsStateWithLifecycle()
    val savedCovers by offline.savedCovers.collectAsStateWithLifecycle()
    val downloading by offline.downloading.collectAsStateWithLifecycle()
    // A picture that is on the device is shown from there, so it is also there without a connection.
    // Made anew when a picture was saved or removed, so that every cover on screen looks again.
    val covers = remember(session, savedCovers) {
        CoverUrls { reference, pixels -> offline.cover(reference)?.let { Uri.fromFile(it).toString() } ?: session.connection.coverUrl(reference, pixels).toString() }
    }
    val capabilities = remember(account.capabilities, account.canKeepOffline) { Capabilities.of(account) }
    val trackMenu = remember { TrackMenuState() }
    var addToPlaylist by remember { mutableStateOf<List<Track>?>(null) }
    var namingPlaylist by rememberSaveable { mutableStateOf(false) }
    val snackbars = remember { SnackbarHostState() }
    val resources = LocalResources.current
    val context = LocalContext.current

    // The screens hold on to the playback service only while they are visible; the music does not need them.
    LifecycleStartEffect(session) {
        player.connect()
        shell.check()
        onStopOrDispose { player.disconnect() }
    }
    LaunchedEffect(shell, resources) {
        shell.messages.collect { message ->
            // The newest message takes the place of one that is still showing.
            snackbars.currentSnackbarData?.dismiss()
            launch { snackbars.showSnackbar(resources.getString(message.text, *message.arguments.toTypedArray())) }
        }
    }
    LaunchedEffect(account.language) { AppLanguage.followAccount(context, account.language) }
    // Also when a download waits: its progress is a notification too.
    AskForNotifications(wanted = playerState.isPlaying || downloading)

    val hasTrack = playerState.current != null
    BackHandler(enabled = playerOpen && hasTrack) { playerOpen = false }

    // From the player and the menu of a track: the page opens under the player, which steps aside.
    fun open(route: Any) {
        playerOpen = false
        navController.navigate(route) { launchSingleTop = true }
    }

    fun select(chosen: Tab) {
        if (chosen == tab) {
            // The tab that is open: back to its first page.
            navController.popBackStack(chosen.route(), inclusive = false)
            return
        }
        tab = chosen
        navController.navigate(chosen.route()) {
            // Each tab keeps its own pile of pages while another is looked at.
            popUpTo(navController.graph.findStartDestination().id) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    val entry by navController.currentBackStackEntryAsState()
    LaunchedEffect(entry) {
        // "Back" from the first page of a tab leads to Home; the bar follows.
        val destination = entry?.destination ?: return@LaunchedEffect
        Tab.entries.firstOrNull { destination.hasRoute(it.route()::class) }?.let { tab = it }
    }

    BoxWithConstraints(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        val wide = maxWidth >= 600.dp
        CompositionLocalProvider(
            LocalCoverUrls provides covers,
            LocalWideLayout provides wide,
            LocalCapabilities provides capabilities,
            LocalLikedIds provides liked,
            LocalTrackMenu provides trackMenu,
            LocalSavedTracks provides savedTracks,
            LocalOffline provides noConnection,
        ) {
            // With the keyboard up, the page gets the room: the bars at the bottom wait under it.
            val typing = WindowInsets.isImeVisible
            Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Top)).imePadding()) {
                ShellNoticeBar(notice, address = session.connection.address.display, onTrust = shell::trust)
                if (noConnection) NoConnectionBar(onShowDownloads = ({ open(DownloadsRoute) }).takeIf { capabilities.keepOffline })
                Box(Modifier.weight(1f).fillMaxWidth()) {
                    NavHost(navController = navController, startDestination = HomeRoute, modifier = Modifier.fillMaxSize()) {
                        composable<HomeRoute> {
                            HomeScreen(
                                player = player,
                                onArtist = { navController.navigate(ArtistRoute(it)) },
                                onMix = { id, mood -> navController.navigate(MixRoute(id, mood)) },
                                onLiked = { navController.navigate(LikedRoute) },
                                onRadio = { navController.navigate(RadioRoute) },
                                onSettings = { navController.navigate(SettingsRoute) },
                            )
                        }
                        composable<SearchRoute> {
                            SearchScreen(
                                player = player,
                                onAlbum = { navController.navigate(AlbumRoute(it)) },
                                onArtist = { navController.navigate(ArtistRoute(it)) },
                            )
                        }
                        composable<LibraryRoute> {
                            LibraryScreen(
                                player = player,
                                onAlbum = { navController.navigate(AlbumRoute(it)) },
                                onArtist = { navController.navigate(ArtistRoute(it)) },
                                onPlaylist = { navController.navigate(PlaylistRoute(it)) },
                                onSettings = { navController.navigate(SettingsRoute) },
                                onLiked = { navController.navigate(LikedRoute) },
                                onNewPlaylist = { namingPlaylist = true },
                                onDownloads = { navController.navigate(DownloadsRoute) },
                            )
                        }
                        composable<DownloadsRoute> {
                            DownloadsScreen(
                                player = player,
                                onBack = navController::popBackStack,
                                onAlbum = { navController.navigate(AlbumRoute(it)) },
                                onPlaylist = { navController.navigate(PlaylistRoute(it)) },
                            )
                        }
                        composable<AlbumRoute> {
                            AlbumScreen(player = player, onBack = navController::popBackStack, onArtist = { navController.navigate(ArtistRoute(it)) })
                        }
                        composable<ArtistRoute> {
                            ArtistScreen(player = player, onBack = navController::popBackStack, onAlbum = { navController.navigate(AlbumRoute(it)) })
                        }
                        composable<PlaylistRoute> {
                            PlaylistScreen(player = player, onBack = navController::popBackStack)
                        }
                        composable<LikedRoute> {
                            LikedScreen(player = player, onBack = navController::popBackStack)
                        }
                        composable<MixRoute> {
                            MixScreen(player = player, onBack = navController::popBackStack)
                        }
                        composable<SimilarRoute> {
                            SimilarScreen(player = player, onBack = navController::popBackStack)
                        }
                        composable<RadioRoute> {
                            RadioScreen(player = player, onBack = navController::popBackStack)
                        }
                        composable<SettingsRoute> {
                            SettingsScreen(
                                onBack = navController::popBackStack,
                                onLicenses = { navController.navigate(LicensesRoute) },
                                onDiagnosis = { navController.navigate(DiagnosisRoute) },
                                onDownloads = { navController.navigate(DownloadsRoute) { launchSingleTop = true } },
                            )
                        }
                        composable<DiagnosisRoute> {
                            DiagnosisScreen(onBack = navController::popBackStack)
                        }
                        composable<LicensesRoute> {
                            LicensesScreen(onBack = navController::popBackStack)
                        }
                    }
                    // A station or Flow was asked for: the server is choosing.
                    if (starting) LinearProgressIndicator(Modifier.align(Alignment.TopCenter).fillMaxWidth().height(2.dp))
                    SnackbarHost(snackbars, modifier = Modifier.align(Alignment.BottomCenter)) { data ->
                        Snackbar(data, containerColor = MaterialTheme.colorScheme.surfaceContainerHighest, contentColor = MaterialTheme.colorScheme.onSurface)
                    }
                }
                if (!typing) {
                    if (hasTrack) MiniPlayer(playerState, player, onOpen = { playerOpen = true }, lowest = false)
                    BottomBar(selected = tab, onSelect = ::select)
                }
            }
            AnimatedVisibility(
                visible = playerOpen && hasTrack,
                enter = slideInVertically(tween(KimaTokens.MotionDurationMillis, easing = KimaTokens.MotionEasing)) { it } + fadeIn(),
                exit = slideOutVertically(tween(KimaTokens.MotionDurationMillis, easing = KimaTokens.MotionEasing)) { it } + fadeOut(),
            ) {
                PlayerScreen(state = playerState, player = player, onClose = { playerOpen = false }, onAlbum = { open(AlbumRoute(it)) })
            }

            TrackMenuSheet(
                trackMenu,
                remember(player, navController, offline, capabilities) {
                    TrackMenuActions(
                        liked = { it.id in player.liked.value },
                        onLike = { player.toggleLike(it.id) },
                        onPlayNext = { player.playNext(listOf(it)) },
                        onAddToQueue = { player.addToQueue(listOf(it)) },
                        onAddToPlaylist = { addToPlaylist = listOf(it) },
                        onAlbum = { open(AlbumRoute(it)) },
                        onArtist = { open(ArtistRoute(it)) },
                        onSimilar = { open(SimilarRoute(it.id, it.title)) },
                        onFlow = { player.startFlow(it) },
                        download = { offline.download(it, capabilities.keepOffline) },
                        onDownload = offline::save,
                        onRemoveDownload = offline::remove,
                    )
                },
            )
            addToPlaylist?.let { tracks -> PlaylistPicker(tracks, playlists, onDone = { addToPlaylist = null }) }
            if (namingPlaylist) {
                PlaylistNameDialog(
                    title = stringResource(R.string.playlist_new),
                    confirm = stringResource(R.string.action_create),
                    onConfirm = { name ->
                        namingPlaylist = false
                        playlists.create(name) { id -> navController.navigate(PlaylistRoute(id)) }
                    },
                    onDismiss = { namingPlaylist = false },
                )
            }
        }
    }
}

/** The three places of the app, always within reach of a thumb. */
@Composable
private fun BottomBar(selected: Tab, onSelect: (Tab) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceContainer)
            .windowInsetsPadding(WindowInsets.navigationBars)
            .selectableGroup(),
    ) {
        Tab.entries.forEach { tab ->
            val isSelected = tab == selected
            val tint = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
            Column(
                modifier = Modifier
                    .weight(1f)
                    .selectable(selected = isSelected, role = Role.Tab, onClick = { onSelect(tab) })
                    .heightIn(min = 56.dp)
                    .padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Icon(tab.icon, contentDescription = null, tint = tint)
                Text(stringResource(tab.label), style = MaterialTheme.typography.labelSmall, color = tint, maxLines = 1)
            }
        }
    }
}

@Composable
private fun ShellNoticeBar(notice: ShellNotice?, address: String, onTrust: (ServerCertificate) -> Unit) {
    var reviewing by remember { mutableStateOf(false) }
    when (notice) {
        null -> Unit
        is ShellNotice.Incompatible -> NoticeBar(notice.message.text())
        ShellNotice.NotTrustedHere -> NoticeBar(stringResource(R.string.cert_not_trusted_here))
        is ShellNotice.CertificateChanged -> {
            Column(Modifier.fillMaxWidth().clickable { reviewing = true }) {
                NoticeBar(stringResource(R.string.cert_review))
            }
            if (reviewing) {
                AlertDialog(
                    onDismissRequest = { reviewing = false },
                    title = { Text(stringResource(R.string.cert_title)) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(stringResource(R.string.cert_changed_body, address), style = MaterialTheme.typography.bodyMedium)
                            CertificateDetails(notice.certificate)
                        }
                    },
                    confirmButton = {
                        TextButton(onClick = {
                            reviewing = false
                            onTrust(notice.certificate)
                        }) { Text(stringResource(R.string.cert_trust)) }
                    },
                    dismissButton = { TextButton(onClick = { reviewing = false }) { Text(stringResource(R.string.action_cancel)) } },
                )
            }
        }
    }
}

/**
 * No connection: said once, at the top, for every page under it, with the way to what does play. The
 * bar leaves by itself when the server answers again. [onShowDownloads] is null for an account that
 * may not keep music, which has no downloads to show.
 */
@Composable
fun NoConnectionBar(onShowDownloads: (() -> Unit)?, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .semantics { liveRegion = LiveRegionMode.Polite }
            .padding(start = 16.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(KimaIcons.CloudOff, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(
            stringResource(R.string.offline_no_connection),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.weight(1f).padding(vertical = 10.dp),
        )
        if (onShowDownloads != null) {
            TextButton(onClick = onShowDownloads, contentPadding = PaddingValues(horizontal = 12.dp)) {
                Text(stringResource(R.string.offline_show_downloads), style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.End)
            }
        }
    }
}

/**
 * Android 13 and later ask before an app may show notifications, the one with the playback controls
 * and the one of a running download included. The question comes once, the first time one of them is
 * [wanted]; neither playback nor downloading depends on the answer.
 */
@Composable
private fun AskForNotifications(wanted: Boolean) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    val context = LocalContext.current
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    LaunchedEffect(wanted) {
        if (!wanted) return@LaunchedEffect
        val preferences = context.getSharedPreferences("asked", Context.MODE_PRIVATE)
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (granted || preferences.getBoolean("notifications", false)) return@LaunchedEffect
        preferences.edit { putBoolean("notifications", true) }
        ask.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}
