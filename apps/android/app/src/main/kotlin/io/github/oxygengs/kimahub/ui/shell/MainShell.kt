package io.github.oxygengs.kimahub.ui.shell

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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsBottomHeight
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
import io.github.oxygengs.kimahub.ui.settings.LicensesScreen
import io.github.oxygengs.kimahub.ui.settings.SettingsScreen

/** Everything a linked device shows: the pages, the bar of what is playing under them, and the player over them. */
@Composable
fun MainShell(session: Session, player: PlayerViewModel = hiltViewModel(), shell: ShellViewModel = hiltViewModel()) {
    val playerState by player.state.collectAsStateWithLifecycle()
    val notice by shell.notice.collectAsStateWithLifecycle()
    val navController = rememberNavController()
    var playerOpen by rememberSaveable { mutableStateOf(false) }
    val covers = remember(session) { CoverUrls { reference, pixels -> session.connection.coverUrl(reference, pixels).toString() } }
    val snackbars = remember { SnackbarHostState() }
    val resources = LocalResources.current

    // The screens hold on to the playback service only while they are visible; the music does not need them.
    LifecycleStartEffect(session) {
        player.connect()
        shell.check()
        onStopOrDispose { player.disconnect() }
    }
    LaunchedEffect(player, resources) {
        player.notices.collect { message -> snackbars.showSnackbar(resources.getString(message)) }
    }
    AskForNotifications(playing = playerState.isPlaying)

    val hasTrack = playerState.current != null
    BackHandler(enabled = playerOpen && hasTrack) { playerOpen = false }

    BoxWithConstraints(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        val wide = maxWidth >= 600.dp
        CompositionLocalProvider(LocalCoverUrls provides covers, LocalWideLayout provides wide) {
            Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Top))) {
                ShellNoticeBar(notice, address = session.connection.address.display, onTrust = shell::trust)
                Box(Modifier.weight(1f).fillMaxWidth()) {
                    NavHost(navController = navController, startDestination = LibraryRoute, modifier = Modifier.fillMaxSize()) {
                        composable<LibraryRoute> {
                            LibraryScreen(
                                player = player,
                                onAlbum = { navController.navigate(AlbumRoute(it)) },
                                onArtist = { navController.navigate(ArtistRoute(it)) },
                                onPlaylist = { navController.navigate(PlaylistRoute(it)) },
                                onSettings = { navController.navigate(SettingsRoute) },
                            )
                        }
                        composable<AlbumRoute> {
                            AlbumScreen(player = player, onBack = navController::popBackStack, onArtist = { navController.navigate(ArtistRoute(it)) })
                        }
                        composable<ArtistRoute> {
                            ArtistScreen(onBack = navController::popBackStack, onAlbum = { navController.navigate(AlbumRoute(it)) })
                        }
                        composable<PlaylistRoute> {
                            PlaylistScreen(player = player, onBack = navController::popBackStack)
                        }
                        composable<SettingsRoute> {
                            SettingsScreen(onBack = navController::popBackStack, onLicenses = { navController.navigate(LicensesRoute) })
                        }
                        composable<LicensesRoute> {
                            LicensesScreen(onBack = navController::popBackStack)
                        }
                    }
                    SnackbarHost(snackbars, modifier = Modifier.align(Alignment.BottomCenter)) { data ->
                        Snackbar(data, containerColor = MaterialTheme.colorScheme.surfaceContainerHighest, contentColor = MaterialTheme.colorScheme.onSurface)
                    }
                }
                if (hasTrack) {
                    MiniPlayer(playerState, player, onOpen = { playerOpen = true })
                } else {
                    Spacer(Modifier.windowInsetsBottomHeight(WindowInsets.navigationBars))
                }
            }
            AnimatedVisibility(
                visible = playerOpen && hasTrack,
                enter = slideInVertically(tween(KimaTokens.MotionDurationMillis, easing = KimaTokens.MotionEasing)) { it } + fadeIn(),
                exit = slideOutVertically(tween(KimaTokens.MotionDurationMillis, easing = KimaTokens.MotionEasing)) { it } + fadeOut(),
            ) {
                PlayerScreen(
                    state = playerState,
                    player = player,
                    onClose = { playerOpen = false },
                    onAlbum = { id ->
                        playerOpen = false
                        navController.navigate(AlbumRoute(id)) { launchSingleTop = true }
                    },
                )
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
 * Android 13 and later ask before an app may show notifications, the one with the playback controls
 * included. The question comes once, the first time music plays; playback does not depend on the answer.
 */
@Composable
private fun AskForNotifications(playing: Boolean) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    val context = LocalContext.current
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    LaunchedEffect(playing) {
        if (!playing) return@LaunchedEffect
        val preferences = context.getSharedPreferences("asked", Context.MODE_PRIVATE)
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (granted || preferences.getBoolean("notifications", false)) return@LaunchedEffect
        preferences.edit { putBoolean("notifications", true) }
        ask.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}
