package io.github.oxygengs.kimahub.ui.podcasts

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.EpisodeOrder
import io.github.oxygengs.kimahub.core.model.Podcast
import io.github.oxygengs.kimahub.core.model.PodcastSuggestion
import io.github.oxygengs.kimahub.core.model.SpokenIds
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.ErrorText
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.LocalCapabilities
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.LocalSavedTracks
import io.github.oxygengs.kimahub.ui.common.MenuRow
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.NoticeBar
import io.github.oxygengs.kimahub.ui.common.PrimaryButton
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.SectionTitle
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.detail.DetailPage
import io.github.oxygengs.kimahub.ui.detail.PageHeader
import io.github.oxygengs.kimahub.ui.library.failureText
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.spoken.EpisodeRow
import io.github.oxygengs.kimahub.ui.spoken.FoldedText
import io.github.oxygengs.kimahub.ui.spoken.dateText
import io.github.oxygengs.kimahub.ui.spoken.plainText
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/** Whether [episode] can be played now: with a connection always, without one only from the device. */
@Composable
private fun playsNow(episode: Episode): Boolean = !LocalOffline.current || LocalSavedTracks.current[SpokenIds.episode(episode.id)] == SavedState.DONE

/** The shows the account follows. Without a connection, the episodes that are on the device come first. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PodcastsScreen(
    player: PlayerViewModel,
    onBack: () -> Unit,
    onPodcast: (String) -> Unit,
    onFind: () -> Unit,
    viewModel: PodcastsViewModel = hiltViewModel(),
) {
    val loaded by viewModel.list.state.collectAsStateWithLifecycle()
    val downloaded by viewModel.downloaded.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val offline = LocalOffline.current
    val saved = LocalSavedTracks.current
    var pulled by remember { mutableStateOf(false) }
    var menu by remember { mutableStateOf<Episode?>(null) }
    LaunchedEffect(loaded.refreshing) { if (!loaded.refreshing) pulled = false }

    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.podcasts_title), onBack = onBack) {
            if (!offline) IconButton(onClick = onFind) { Icon(KimaIcons.Add, contentDescription = stringResource(R.string.podcasts_find)) }
        }
        PullToRefreshBox(
            isRefreshing = pulled && loaded.refreshing,
            onRefresh = {
                pulled = true
                viewModel.list.load(force = true)
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            val podcasts = loaded.value
            // Without a connection what is on the device is what plays, so it comes first.
            val onDevice = downloaded.takeIf { offline }.orEmpty()
            LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
                if (podcasts != null && loaded.failure != null && !offline) item { NoticeBar(stringResource(R.string.library_offline)) }
                if (onDevice.isNotEmpty()) {
                    item { SectionTitle(stringResource(R.string.podcasts_downloaded)) }
                    items(onDevice, key = { "saved-${it.id}" }) { episode ->
                        EpisodeRow(
                            episode,
                            onClick = { player.playEpisode(episode) },
                            onMenu = { menu = episode },
                            current = playerState.current?.episodeId == episode.id,
                            saved = saved[SpokenIds.episode(episode.id)],
                            showPodcast = true,
                        )
                    }
                }
                when {
                    podcasts == null && loaded.failure != null -> if (onDevice.isEmpty()) {
                        item { MessageBox(failureText(loaded.failure), Modifier.fillParentMaxHeight(0.7f), onRetry = { viewModel.list.load(force = true) }) }
                    }
                    podcasts == null -> item { LoadingBox(Modifier.fillParentMaxHeight(0.7f)) }
                    podcasts.isEmpty() -> item {
                        Column(Modifier.fillParentMaxHeight(0.7f).fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(stringResource(R.string.podcasts_empty), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.size(16.dp))
                            if (!offline) PrimaryButton(stringResource(R.string.podcasts_find), onFind, icon = KimaIcons.Add)
                        }
                    }
                    else -> {
                        if (onDevice.isNotEmpty()) item { SectionTitle(stringResource(R.string.podcasts_title)) }
                        items(podcasts, key = { it.id }) { podcast -> PodcastRow(podcast, onClick = { onPodcast(podcast.id) }) }
                    }
                }
            }
        }
    }
    menu?.let { episode ->
        EpisodeMenu(
            episode,
            onDismiss = { menu = null },
            onPlay = { player.playEpisode(episode) },
            onFromStart = { player.playEpisode(episode, startAtSeconds = 0.0) },
            onNotListened = null,
            onDownload = null,
            onRemoveDownload = { viewModel.removeDownload(episode) },
            onPodcast = { onPodcast(episode.podcastId) },
        )
    }
}

@Composable
private fun PodcastRow(podcast: Podcast, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 72.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(podcast.cover, size = 56.dp, modifier = Modifier.size(56.dp), fallback = KimaIcons.Podcast)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(podcast.title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val line = joined(podcast.author, pluralStringResource(R.plurals.episode_count, podcast.episodeCount, podcast.episodeCount).takeIf { podcast.episodeCount > 0 })
            if (line.isNotEmpty()) Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            podcast.latest.firstOrNull()?.let { latest ->
                Text(
                    joined(dateText(latest.publishedAt), latest.title),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Shows to follow: by the address of a feed, or one of the popular ones. */
@Composable
fun PodcastFindScreen(
    onBack: () -> Unit,
    onPreview: (PodcastSuggestion) -> Unit,
    onSubscribed: (String) -> Unit,
    viewModel: PodcastFindViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var address by rememberSaveable { mutableStateOf("") }
    val keyboard = LocalSoftwareKeyboardController.current
    val submit = {
        keyboard?.hide()
        viewModel.subscribe(address, onSubscribed)
    }
    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.podcasts_find), onBack = onBack)
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.widthIn(max = 720.dp).fillMaxSize()) {
                item { SectionTitle(stringResource(R.string.podcasts_add_feed)) }
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = address,
                            onValueChange = {
                                address = it
                                viewModel.typed()
                            },
                            label = { Text(stringResource(R.string.podcasts_feed_url)) },
                            singleLine = true,
                            isError = state.problem != null,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Done, autoCorrectEnabled = false),
                            keyboardActions = KeyboardActions(onDone = { submit() }),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        state.problem?.let { ErrorText(stringResource(it)) }
                        PrimaryButton(
                            stringResource(R.string.podcasts_subscribe),
                            onClick = submit,
                            enabled = address.isNotBlank(),
                            busy = state.subscribing,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                item { SectionTitle(stringResource(R.string.podcasts_top)) }
                val top = state.top.value
                when {
                    top == null && state.top.failure != null -> item { MessageBox(failureText(state.top.failure), Modifier.heightIn(min = 240.dp), onRetry = viewModel::loadTop) }
                    top == null -> item { LoadingBox(Modifier.heightIn(min = 240.dp)) }
                    top.isEmpty() -> item { MessageBox(stringResource(R.string.podcasts_none_found), Modifier.heightIn(min = 160.dp)) }
                    else -> items(top, key = { it.id }) { suggestion -> SuggestionRow(suggestion, onClick = { onPreview(suggestion) }) }
                }
            }
        }
    }
}

@Composable
private fun SuggestionRow(suggestion: PodcastSuggestion, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 72.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(suggestion.cover, size = 56.dp, modifier = Modifier.size(56.dp), fallback = KimaIcons.Podcast)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(suggestion.title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val line = joined(suggestion.author, suggestion.genres.firstOrNull())
            if (line.isNotEmpty()) Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** A show before it is followed. [onOpen] goes to the page of a show the account follows, by its id. */
@Composable
fun PodcastPreviewScreen(
    title: String,
    onBack: () -> Unit,
    onOpen: (String) -> Unit,
    viewModel: PodcastPreviewViewModel = hiltViewModel(),
) {
    val loaded by viewModel.preview.collectAsStateWithLifecycle()
    val subscribing by viewModel.subscribing.collectAsStateWithLifecycle()
    DetailPage(title = loaded.value?.title ?: title, loaded = loaded, onBack = onBack, onRefresh = viewModel::load) { preview ->
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            item {
                PageHeader(
                    picture = { Cover(preview.cover, size = 200.dp, modifier = Modifier.size(200.dp), shape = MaterialTheme.shapes.medium, fallback = KimaIcons.Podcast) },
                    title = preview.title,
                    lines = listOf(
                        preview.author,
                        joined(
                            preview.genres.take(3).joinToString(", ").ifBlank { null },
                            pluralStringResource(R.plurals.episode_count, preview.episodeCount, preview.episodeCount).takeIf { preview.episodeCount > 0 },
                        ),
                    ),
                )
            }
            item {
                Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                    val followed = preview.subscribedPodcastId
                    when {
                        preview.isSubscribed && followed != null -> PrimaryButton(stringResource(R.string.podcasts_open), onClick = { onOpen(followed) }, icon = KimaIcons.Podcast, modifier = Modifier.fillMaxWidth())
                        preview.canSubscribe -> PrimaryButton(
                            stringResource(R.string.podcasts_subscribe),
                            onClick = { viewModel.subscribe(onOpen) },
                            busy = subscribing,
                            icon = KimaIcons.Add,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
            plainText(preview.description).takeIf { it.isNotEmpty() }?.let { about ->
                item { SectionTitle(stringResource(R.string.podcast_about)) }
                item { FoldedText(about) }
            }
            item { SectionTitle(stringResource(R.string.podcasts_latest)) }
            if (preview.episodes.isEmpty()) {
                item { Text(stringResource(R.string.podcasts_no_preview), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 16.dp)) }
            }
            items(preview.episodes) { episode ->
                Column(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp)) {
                    Text(episode.title, style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    val line = joined(dateText(episode.publishedAt), episode.durationSeconds.takeIf { it > 0 }?.let { duration(it) })
                    if (line.isNotEmpty()) Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

/**
 * One followed show: what it is, its episodes newest or oldest first with how far each was listened to,
 * and in its menu checking for new episodes and leaving the show.
 */
@Composable
fun PodcastScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: PodcastViewModel = hiltViewModel()) {
    val loaded by viewModel.page.collectAsStateWithLifecycle()
    val busy by viewModel.busy.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val saved = LocalSavedTracks.current
    val offline = LocalOffline.current
    val keepEpisodes = LocalCapabilities.current.keepEpisodes
    var menuOpen by remember { mutableStateOf(false) }
    var leaving by rememberSaveable { mutableStateOf(false) }
    var episodeMenu by remember { mutableStateOf<Episode?>(null) }

    DetailPage(
        title = loaded.value?.detail?.podcast?.title.orEmpty(),
        loaded = loaded,
        onBack = onBack,
        onRefresh = viewModel::reload,
        actions = {
            if (loaded.value != null && !offline) {
                Box {
                    IconButton(onClick = { menuOpen = true }, enabled = !busy) { Icon(KimaIcons.More, contentDescription = stringResource(R.string.action_menu)) }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                        DropdownMenuItem(
                            text = { Text(stringResource(R.string.podcast_check_new)) },
                            leadingIcon = { Icon(KimaIcons.Refresh, contentDescription = null) },
                            onClick = {
                                menuOpen = false
                                viewModel.checkForNew()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text(stringResource(R.string.podcast_remove)) },
                            leadingIcon = { Icon(KimaIcons.Delete, contentDescription = null) },
                            onClick = {
                                menuOpen = false
                                leaving = true
                            },
                        )
                    }
                }
            }
        },
    ) { page ->
        val podcast = page.detail.podcast
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            item {
                PageHeader(
                    picture = { Cover(podcast.cover, size = 200.dp, modifier = Modifier.size(200.dp), shape = MaterialTheme.shapes.medium, fallback = KimaIcons.Podcast) },
                    title = podcast.title,
                    lines = listOf(podcast.author, pluralStringResource(R.plurals.episode_count, page.detail.episodeTotal, page.detail.episodeTotal)),
                )
            }
            val first = page.toResume ?: page.episodes.firstOrNull()
            if (first != null) {
                item {
                    val resuming = first.progress?.underway == true
                    PrimaryButton(
                        stringResource(if (resuming) R.string.spoken_resume else R.string.action_play),
                        onClick = { player.playEpisode(first) },
                        icon = KimaIcons.Play,
                        enabled = playsNow(first),
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
            }
            plainText(podcast.description).takeIf { it.isNotEmpty() }?.let { about ->
                item { SectionTitle(stringResource(R.string.podcast_about)) }
                item { FoldedText(about, lines = 3) }
            }
            item {
                Row(Modifier.fillMaxWidth().padding(end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle(stringResource(R.string.podcast_episodes), Modifier.weight(1f))
                    OrderChoice(page.order, viewModel::setOrder)
                }
            }
            items(page.episodes, key = { it.id }) { episode ->
                EpisodeRow(
                    episode,
                    onClick = { player.playEpisode(episode) },
                    onMenu = { episodeMenu = episode },
                    current = playerState.current?.episodeId == episode.id,
                    saved = saved[SpokenIds.episode(episode.id)],
                    playable = playsNow(episode),
                )
            }
            if (page.hasMore && !offline) {
                item {
                    SecondaryButton(
                        stringResource(R.string.action_show_more),
                        onClick = viewModel::loadMore,
                        enabled = !page.loadingMore,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
            }
        }
    }

    episodeMenu?.let { episode ->
        val state = saved[SpokenIds.episode(episode.id)]
        EpisodeMenu(
            episode,
            onDismiss = { episodeMenu = null },
            onPlay = { player.playEpisode(episode) },
            onFromStart = { player.playEpisode(episode, startAtSeconds = 0.0) },
            onNotListened = { viewModel.markNotListened(episode) }.takeIf { !offline },
            onDownload = { viewModel.download(episode) }.takeIf { keepEpisodes && (state == null || state == SavedState.FAILED || state == SavedState.GONE) },
            onRemoveDownload = { viewModel.removeDownload(episode) }.takeIf { state != null },
            onPodcast = null,
        )
    }
    if (leaving) {
        val name = loaded.value?.detail?.podcast?.title.orEmpty()
        AlertDialog(
            onDismissRequest = { leaving = false },
            title = { Text(stringResource(R.string.podcast_remove_question)) },
            text = { Text(stringResource(R.string.podcast_remove_body, name)) },
            confirmButton = {
                TextButton(onClick = {
                    leaving = false
                    viewModel.unsubscribe(onBack)
                }) { Text(stringResource(R.string.podcast_remove), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { leaving = false }) { Text(stringResource(R.string.action_cancel)) } },
        )
    }
}

/** Newest or oldest first, side by side. */
@Composable
private fun OrderChoice(order: EpisodeOrder, onChoose: (EpisodeOrder) -> Unit) {
    Row(Modifier.selectableGroup().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        EpisodeOrder.entries.forEach { choice ->
            val chosen = choice == order
            Box(
                Modifier
                    .clip(CircleShape)
                    .selectable(selected = chosen, role = Role.RadioButton, onClick = { onChoose(choice) })
                    .heightIn(min = 48.dp)
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    stringResource(if (choice == EpisodeOrder.Newest) R.string.podcast_newest else R.string.podcast_oldest),
                    color = if (chosen) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.labelLarge,
                )
            }
        }
    }
}

/**
 * What can be done with one episode. Each choice that does not apply is null and left out: an account
 * that may not keep episodes sees nothing about downloading, and without a connection nothing that
 * needs the server is offered.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EpisodeMenu(
    episode: Episode,
    onDismiss: () -> Unit,
    onPlay: () -> Unit,
    onFromStart: () -> Unit,
    onNotListened: (() -> Unit)?,
    onDownload: (() -> Unit)?,
    onRemoveDownload: (() -> Unit)?,
    onPodcast: (() -> Unit)?,
) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    fun then(action: () -> Unit): () -> Unit = {
        onDismiss()
        action()
    }
    val progress = episode.progress
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheet,
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
            Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                Text(episode.title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (episode.podcastTitle.isNotBlank()) {
                    Text(episode.podcastTitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            HorizontalDivider(Modifier.padding(vertical = 8.dp), color = MaterialTheme.colorScheme.outlineVariant)
            MenuRow(KimaIcons.Play, stringResource(if (progress?.underway == true) R.string.spoken_resume else R.string.action_play), then(onPlay))
            if (progress?.underway == true || progress?.finished == true) {
                MenuRow(KimaIcons.Refresh, stringResource(R.string.spoken_from_start), then(onFromStart))
                onNotListened?.let { MenuRow(KimaIcons.Close, stringResource(R.string.episode_not_listened), then(it)) }
            }
            onDownload?.let { MenuRow(KimaIcons.Download, stringResource(R.string.offline_download), then(it)) }
            onRemoveDownload?.let { MenuRow(KimaIcons.Delete, stringResource(R.string.offline_remove_download), then(it)) }
            onPodcast?.let { MenuRow(KimaIcons.Podcast, stringResource(R.string.episode_go_to_podcast), then(it)) }
        }
    }
}
