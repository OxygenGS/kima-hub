package io.github.oxygengs.kimahub.ui.playlists

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Library
import io.github.oxygengs.kimahub.core.model.Playlist
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.ui.offline.with
import io.github.oxygengs.kimahub.ui.common.Cover
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.library.failureText
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import javax.inject.Inject
import kotlinx.coroutines.launch

/**
 * Making a playlist and putting tracks in one, from wherever a track is shown. Without a connection a
 * track can still be put in a playlist that exists: that is written down and sent later (see [Outbox]).
 */
@HiltViewModel
class PlaylistActionsViewModel @Inject constructor(
    private val library: Library,
    private val notices: Notices,
    private val outbox: Outbox,
    private val connectivity: Connectivity,
) : ViewModel() {
    val playlists = LoadedSource<List<Playlist>>(viewModelScope) { force -> library.playlists(force) }

    fun add(playlist: Playlist, tracks: List<Track>) {
        viewModelScope.launch { addTo(playlist.id, playlist.name, tracks) }
    }

    /** A new playlist with [tracks] in it. */
    fun createWith(name: String, tracks: List<Track>) {
        viewModelScope.launch {
            when (val created = library.createPlaylist(name)) {
                is Outcome.Ok -> addTo(created.value, name.trim(), tracks)
                is Outcome.Failed -> notices.failed(created.failure)
            }
        }
    }

    /** A new, empty playlist; [onCreated] gets its id. */
    fun create(name: String, onCreated: (String) -> Unit) {
        viewModelScope.launch {
            when (val created = library.createPlaylist(name)) {
                is Outcome.Ok -> {
                    playlists.load()
                    onCreated(created.value)
                }
                is Outcome.Failed -> notices.failed(created.failure)
            }
        }
    }

    private suspend fun addTo(id: String, name: String, tracks: List<Track>) {
        // Null: not asked at all, because there is no connection to ask over.
        val answer = if (connectivity.offline.value) null else library.addToPlaylist(id, tracks.map { it.id })
        val failure = (answer as? Outcome.Failed)?.failure
        when {
            answer is Outcome.Ok -> notices.tell(if (answer.value.added > 0) R.string.notice_added_to_playlist else R.string.notice_already_in_playlist, name)
            answer == null || failure is Failure.Unreachable -> {
                outbox.playlistAddLater(id, tracks.map { it.id })
                library.amendPlaylist(id) { it.with(tracks) }
                notices.tell(R.string.offline_pending_changes)
            }
            failure != null -> notices.failed(failure)
        }
        playlists.load()
    }
}

/** Asks which playlist [tracks] go into: one of the account's own, or a new one. */
@Composable
fun PlaylistPicker(tracks: List<Track>, viewModel: PlaylistActionsViewModel, onDone: () -> Unit) {
    val loaded by viewModel.playlists.state.collectAsStateWithLifecycle()
    var naming by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) { viewModel.playlists.load() }

    if (naming) {
        PlaylistNameDialog(
            title = stringResource(R.string.playlist_new),
            confirm = stringResource(R.string.action_create),
            onConfirm = { name ->
                viewModel.createWith(name, tracks)
                onDone()
            },
            onDismiss = onDone,
        )
        return
    }
    // Only playlists the account may add to: its own, and not the ones the server fills by rules.
    val own = loaded.value?.filter { it.isOwner && !it.isSmart }
    AlertDialog(
        onDismissRequest = onDone,
        title = { Text(stringResource(R.string.action_add_to_playlist)) },
        text = {
            Column {
                Row(
                    modifier = Modifier.fillMaxWidth().clickable(role = Role.Button) { naming = true }.heightIn(min = 56.dp).padding(vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) { Icon(KimaIcons.Add, contentDescription = null, tint = MaterialTheme.colorScheme.primary) }
                    Spacer(Modifier.width(12.dp))
                    Text(stringResource(R.string.playlist_new), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.primary)
                }
                when {
                    own == null && loaded.failure != null -> Text(failureText(loaded.failure), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    own == null -> Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.5.dp) }
                    own.isEmpty() -> Text(stringResource(R.string.playlist_none_editable), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    else -> LazyColumn(Modifier.heightIn(max = 360.dp)) {
                        items(own, key = { it.id }) { playlist ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(role = Role.Button) {
                                        viewModel.add(playlist, tracks)
                                        onDone()
                                    }
                                    .heightIn(min = 56.dp)
                                    .padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Cover(playlist.covers.firstOrNull(), size = 44.dp, modifier = Modifier.size(44.dp), fallback = KimaIcons.Playlist)
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(playlist.name, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        pluralStringResource(R.plurals.track_count, playlist.trackCount, playlist.trackCount),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDone) { Text(stringResource(R.string.action_cancel)) } },
    )
}

/** Asks for the name of a playlist: a new one, or another name for one that exists. */
@Composable
fun PlaylistNameDialog(title: String, confirm: String, onConfirm: (String) -> Unit, onDismiss: () -> Unit, initial: String = "") {
    var name by rememberSaveable { mutableStateOf(initial) }
    val focus = remember { FocusRequester() }
    val usable = name.isNotBlank() && name.trim() != initial
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it.take(MAX_NAME) },
                label = { Text(stringResource(R.string.playlist_name)) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { if (usable) onConfirm(name.trim()) }),
                modifier = Modifier.fillMaxWidth().focusRequester(focus),
            )
        },
        confirmButton = { TextButton(onClick = { onConfirm(name.trim()) }, enabled = usable) { Text(confirm) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

/** The server takes names up to this long. */
private const val MAX_NAME = 200
