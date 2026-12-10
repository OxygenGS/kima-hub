package io.github.oxygengs.kimahub.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.model.Artist
import io.github.oxygengs.kimahub.core.model.Home
import io.github.oxygengs.kimahub.core.updates.AvailableUpdate
import io.github.oxygengs.kimahub.ui.common.AlbumTile
import io.github.oxygengs.kimahub.ui.common.ArtistTile
import io.github.oxygengs.kimahub.ui.common.Chip
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.NoticeBar
import io.github.oxygengs.kimahub.ui.common.SectionTitle
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.library.failureText
import io.github.oxygengs.kimahub.ui.listen.moodName
import io.github.oxygengs.kimahub.ui.notifications.NotificationBell
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.settings.UpdateNotice
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import javax.inject.Inject

@HiltViewModel
class HomeViewModel @Inject constructor(listening: Listening) : ViewModel() {
    val home = LoadedSource<Home>(viewModelScope) { force -> listening.home(force) }.also { it.load() }
}

/** The first page: ways to start listening without choosing, and what was played and added lately. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun HomeScreen(
    player: PlayerViewModel,
    onArtist: (String) -> Unit,
    onMix: (id: String, mood: Boolean) -> Unit,
    onLiked: () -> Unit,
    onRadio: () -> Unit,
    onSettings: () -> Unit,
    onDiscover: () -> Unit = {},
    onRadar: () -> Unit = {},
    unread: Int = 0,
    onNotifications: () -> Unit = {},
    update: AvailableUpdate? = null,
    onViewUpdate: (AvailableUpdate) -> Unit = {},
    onDismissUpdate: (AvailableUpdate) -> Unit = {},
    viewModel: HomeViewModel = hiltViewModel(),
) {
    val loaded by viewModel.home.state.collectAsStateWithLifecycle()
    val capabilities = LocalCapabilities.current
    val offline = LocalOffline.current
    var pulled by remember { mutableStateOf(false) }
    LaunchedEffect(loaded.refreshing) { if (!loaded.refreshing) pulled = false }

    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.app_name), onBack = null) {
            if (capabilities.notifications) NotificationBell(unread, onNotifications)
            IconButton(onClick = onSettings) { Icon(KimaIcons.Settings, contentDescription = stringResource(R.string.nav_settings)) }
        }
        PullToRefreshBox(
            isRefreshing = pulled && loaded.refreshing,
            onRefresh = {
                pulled = true
                viewModel.home.load(force = true)
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            val home = loaded.value
            LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
                if (home != null && loaded.failure != null && !offline) item { NoticeBar(stringResource(R.string.library_offline)) }
                // A newer version of the app: said here, and nowhere over the other pages.
                if (update != null) item { UpdateNotice(update, onView = { onViewUpdate(update) }, onDismiss = { onDismissUpdate(update) }) }
                item {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (capabilities.vibe) Shortcut(KimaIcons.Flow, stringResource(R.string.flow_title), onClick = { player.startFlow() }, modifier = Modifier.weight(1f))
                        if (capabilities.likes) Shortcut(KimaIcons.Heart, stringResource(R.string.liked_title), onClick = onLiked, modifier = Modifier.weight(1f))
                        Shortcut(KimaIcons.Radio, stringResource(R.string.radio_title), onClick = onRadio, modifier = Modifier.weight(1f))
                    }
                }
                // What the server finds for the account, as under "Discover" on the web; each only where the server has it.
                if (capabilities.discover || capabilities.releaseRadar) {
                    item {
                        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            if (capabilities.discover) Shortcut(KimaIcons.Explore, stringResource(R.string.discover_title), onClick = onDiscover, modifier = Modifier.weight(1f))
                            if (capabilities.releaseRadar) Shortcut(KimaIcons.NewReleases, stringResource(R.string.radar_title), onClick = onRadar, modifier = Modifier.weight(1f))
                        }
                    }
                }
                when {
                    home == null && loaded.failure != null -> item {
                        MessageBox(failureText(loaded.failure), Modifier.fillParentMaxHeight(0.6f), onRetry = { viewModel.home.load(force = true) })
                    }
                    home == null -> item { LoadingBox(Modifier.fillParentMaxHeight(0.6f)) }
                    else -> {
                        val moods = home.moods.filter { it.available }
                        if (home.mixes.isNotEmpty()) {
                            item { SectionTitle(stringResource(R.string.home_made_for_you)) }
                            item {
                                LazyRow(contentPadding = PaddingValues(horizontal = 10.dp)) {
                                    items(home.mixes, key = { it.id }) { mix ->
                                        AlbumTile(
                                            title = mix.name,
                                            subtitle = mix.description.ifBlank { pluralStringResource(R.plurals.track_count, mix.trackCount, mix.trackCount) },
                                            cover = mix.covers.firstOrNull(),
                                            onClick = { onMix(mix.id, false) },
                                            modifier = Modifier.width(156.dp),
                                            fallback = KimaIcons.Playlist,
                                        )
                                    }
                                }
                            }
                        }
                        if (moods.isNotEmpty()) {
                            item { SectionTitle(stringResource(R.string.home_moods)) }
                            item {
                                FlowRow(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    moods.forEach { mood -> Chip(moodName(mood.id, mood.name), onClick = { onMix(mood.id, true) }) }
                                }
                            }
                        }
                        artistRow(R.string.home_recently_played, home.recentArtists, onArtist)
                        artistRow(R.string.home_recently_added, home.newArtists, onArtist)
                        if (home.mixes.isEmpty() && moods.isEmpty() && home.recentArtists.isEmpty() && home.newArtists.isEmpty()) {
                            item { MessageBox(stringResource(R.string.home_empty), Modifier.fillParentMaxHeight(0.5f)) }
                        }
                    }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.artistRow(title: Int, artists: List<Artist>, onArtist: (String) -> Unit) {
    if (artists.isEmpty()) return
    item { SectionTitle(stringResource(title)) }
    item {
        LazyRow(contentPadding = PaddingValues(horizontal = 10.dp)) {
            items(artists, key = { it.id }) { artist ->
                ArtistTile(artist.name, "", artist.coverArt, onClick = { onArtist(artist.id) }, modifier = Modifier.width(132.dp))
            }
        }
    }
}

/** One of the big buttons at the top: something to listen to with one tap. */
@Composable
private fun Shortcut(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(MaterialTheme.shapes.medium)
            .background(MaterialTheme.colorScheme.surfaceContainer)
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 76.dp)
            .padding(horizontal = 8.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(26.dp))
        Spacer(Modifier.size(6.dp))
        Text(label, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
