package io.github.oxygengs.kimahub.ui.audiobooks

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Audiobooks
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.model.Audiobook
import io.github.oxygengs.kimahub.core.model.AudiobookDetail
import io.github.oxygengs.kimahub.core.model.BookShelf
import io.github.oxygengs.kimahub.core.model.Bookshelf
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import io.github.oxygengs.kimahub.ui.common.AlbumTile
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.common.PrimaryButton
import io.github.oxygengs.kimahub.ui.common.SecondaryButton
import io.github.oxygengs.kimahub.ui.common.SectionTitle
import io.github.oxygengs.kimahub.ui.common.duration
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.detail.DetailPage
import io.github.oxygengs.kimahub.ui.detail.PageHeader
import io.github.oxygengs.kimahub.ui.player.ChapterRow
import io.github.oxygengs.kimahub.ui.player.PlayerViewModel
import io.github.oxygengs.kimahub.ui.shell.AudiobookRoute
import io.github.oxygengs.kimahub.ui.spoken.FoldedText
import io.github.oxygengs.kimahub.ui.spoken.ProgressBar
import io.github.oxygengs.kimahub.ui.spoken.plainText
import io.github.oxygengs.kimahub.ui.spoken.progressText
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import javax.inject.Inject
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** Every book, with the places of what plays on this device brought in as they change. */
@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class AudiobooksViewModel @Inject constructor(audiobooks: Audiobooks, private val places: SpokenProgress) : ViewModel() {
    private val source = LoadedSource<Bookshelf>(viewModelScope) { force -> audiobooks.shelf(force) }.also { it.load() }

    val shelf: StateFlow<Loaded<Bookshelf>> = combine(source.state, places.latest) { loaded, _ -> loaded }
        .mapLatest { loaded -> loaded.copy(value = loaded.value?.let { it.copy(books = places.overlayBooks(it.books)) }) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), Loaded(refreshing = true))

    fun load(force: Boolean = false) = source.load(force)
}

/** One book: its chapters, how far it was listened to, and starting over. */
@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class AudiobookViewModel @Inject constructor(
    private val audiobooks: Audiobooks,
    private val places: SpokenProgress,
    private val notices: Notices,
    saved: SavedStateHandle,
) : ViewModel() {
    private val id = saved.toRoute<AudiobookRoute>().id
    private val source = LoadedSource<AudiobookDetail>(viewModelScope) { force -> audiobooks.book(id, force) }.also { it.load() }

    val book: StateFlow<Loaded<AudiobookDetail>> = combine(source.state, places.latest) { loaded, _ -> loaded }
        .mapLatest { loaded -> loaded.copy(value = loaded.value?.let { it.copy(book = places.overlay(it.book)) }) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), Loaded(refreshing = true))

    fun load(force: Boolean = false) = source.load(force)

    /** Forgets how far the book was listened to, here and on the server. */
    fun resetProgress() {
        viewModelScope.launch {
            when (val answer = audiobooks.clearProgress(id)) {
                is Outcome.Ok -> {
                    source.change { it.copy(book = it.book.copy(progress = null)) }
                    source.load(force = true)
                }
                is Outcome.Failed -> notices.failed(answer.failure)
            }
        }
    }
}

/**
 * The books: those being listened to first, then every book, a series together in its order. On a server
 * where audiobooks are not set up, a calm word about that instead.
 */
@Composable
fun AudiobooksScreen(onBack: () -> Unit, onBook: (String) -> Unit, viewModel: AudiobooksViewModel = hiltViewModel()) {
    val loaded by viewModel.shelf.collectAsStateWithLifecycle()
    DetailPage(title = stringResource(R.string.audiobooks_title), loaded = loaded, onBack = onBack, onRefresh = { viewModel.load(force = true) }) { shelf ->
        when {
            !shelf.enabled -> MessageBox(stringResource(R.string.audiobooks_off))
            shelf.books.isEmpty() -> MessageBox(stringResource(R.string.audiobooks_empty))
            else -> LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
                val going = shelf.continueListening
                if (going.isNotEmpty()) {
                    item { SectionTitle(stringResource(R.string.audiobooks_continue)) }
                    item {
                        LazyRow(contentPadding = PaddingValues(horizontal = 10.dp)) {
                            items(going, key = { it.id }) { book ->
                                AlbumTile(
                                    title = book.title,
                                    subtitle = progressText(book.progress, book.durationSeconds) ?: book.author,
                                    cover = book.cover,
                                    onClick = { onBook(book.id) },
                                    modifier = Modifier.width(140.dp),
                                    fallback = KimaIcons.Book,
                                )
                            }
                        }
                    }
                }
                val shelves = shelf.shelves
                val singles = shelves.filterIsInstance<BookShelf.Single>()
                if (singles.isNotEmpty()) {
                    item { SectionTitle(stringResource(R.string.audiobooks_title)) }
                    items(singles, key = { it.book.id }) { single -> BookRow(single.book, inSeries = false, onClick = { onBook(single.book.id) }) }
                }
                shelves.filterIsInstance<BookShelf.Series>().forEach { series ->
                    item(key = "series-${series.name}") { SectionTitle(series.name) }
                    items(series.books, key = { "${series.name}/${it.id}" }) { book -> BookRow(book, inSeries = true, onClick = { onBook(book.id) }) }
                }
            }
        }
    }
}

@Composable
private fun BookRow(book: Audiobook, inSeries: Boolean, onClick: () -> Unit) {
    val progress = progressText(book.progress, book.durationSeconds)
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { if (progress != null) stateDescription = progress }
            .heightIn(min = 76.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(book.cover, size = 60.dp, modifier = Modifier.size(60.dp), fallback = KimaIcons.Book)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(book.title, style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val number = book.series?.sequence?.takeIf { inSeries && it.isNotBlank() }?.let { stringResource(R.string.audiobook_number, it) }
            val line = joined(number, book.author, book.durationSeconds.takeIf { it > 0 }?.let { duration(it.toInt()) })
            if (line.isNotEmpty()) Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (progress != null) Text(progress, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            ProgressBar(book.progress, book.durationSeconds, Modifier.padding(top = 2.dp))
        }
    }
}

/** One book: what it is, how far along, its description and its chapters. A chapter plays from its start when tapped. */
@Composable
fun AudiobookScreen(player: PlayerViewModel, onBack: () -> Unit, viewModel: AudiobookViewModel = hiltViewModel()) {
    val loaded by viewModel.book.collectAsStateWithLifecycle()
    val playerState by player.state.collectAsStateWithLifecycle()
    val offline = LocalOffline.current
    var resetting by rememberSaveable { mutableStateOf(false) }
    DetailPage(title = loaded.value?.book?.title.orEmpty(), loaded = loaded, onBack = onBack, onRefresh = { viewModel.load(force = true) }) { detail ->
        val book = detail.book
        val progress = book.progress
        val playing = playerState.current?.bookId == book.id
        val progressLine = progressText(progress, book.durationSeconds)
        val narrated = book.narrator?.takeIf { it.isNotBlank() }?.let { stringResource(R.string.audiobook_narrated_by, it) }.orEmpty()
        val number = book.series?.sequence?.takeIf { it.isNotBlank() }?.let { stringResource(R.string.audiobook_number, it) }
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
            item {
                PageHeader(
                    picture = { Cover(book.cover, size = 200.dp, modifier = Modifier.size(200.dp), shape = MaterialTheme.shapes.medium, fallback = KimaIcons.Book) },
                    title = book.title,
                    lines = listOf(
                        book.author,
                        narrated,
                        joined(
                            book.series?.let { series -> joined(series.name, number) },
                            book.durationSeconds.takeIf { it > 0 }?.let { duration(it.toInt()) },
                        ),
                    ),
                )
            }
            progressLine?.let { text ->
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(text, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary, textAlign = TextAlign.Center)
                        ProgressBar(progress, book.durationSeconds, Modifier.padding(top = 6.dp, start = 24.dp, end = 24.dp))
                    }
                }
            }
            item {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    val label = when {
                        playing && (playerState.isPlaying || playerState.isLoading) -> R.string.action_pause
                        progress?.finished == true -> R.string.audiobook_listen_again
                        progress?.underway == true -> R.string.spoken_resume
                        else -> R.string.action_play
                    }
                    PrimaryButton(
                        stringResource(label),
                        onClick = { if (progress?.finished == true && !playing) player.playBook(detail, startAtSeconds = 0.0) else player.playBook(detail) },
                        enabled = !offline,
                        icon = if (label == R.string.action_pause) KimaIcons.Pause else KimaIcons.Play,
                        modifier = Modifier.weight(1f),
                    )
                    if (progress != null && (progress.underway || progress.finished) && !offline) {
                        SecondaryButton(stringResource(R.string.audiobook_reset), onClick = { resetting = true }, modifier = Modifier.weight(1f))
                    }
                }
            }
            plainText(book.description).takeIf { it.isNotEmpty() }?.let { about ->
                item { SectionTitle(stringResource(R.string.podcast_about)) }
                item { FoldedText(about) }
            }
            if (detail.chapters.isNotEmpty()) {
                item { SectionTitle(stringResource(R.string.spoken_chapters)) }
                // The chapter it is at: where it plays now, or where it was left.
                val at = if (playing) player.wholePositionMillis() / 1000.0 else progress?.takeIf { it.underway }?.seconds
                val current = at?.let { seconds -> detail.chapters.lastOrNull { it.startSeconds <= seconds }?.index }
                items(detail.chapters, key = { it.index }) { chapter ->
                    ChapterRow(chapter.title, chapter.startSeconds, current = chapter.index == current, onClick = { player.playBook(detail, startAtSeconds = chapter.startSeconds) })
                }
            }
        }
    }
    if (resetting) {
        AlertDialog(
            onDismissRequest = { resetting = false },
            title = { Text(stringResource(R.string.audiobook_reset_question), modifier = Modifier.semantics { heading() }) },
            text = { Text(stringResource(R.string.audiobook_reset_body)) },
            confirmButton = {
                TextButton(onClick = {
                    resetting = false
                    viewModel.resetProgress()
                }) { Text(stringResource(R.string.audiobook_reset)) }
            },
            dismissButton = { TextButton(onClick = { resetting = false }) { Text(stringResource(R.string.action_cancel)) } },
        )
    }
}
