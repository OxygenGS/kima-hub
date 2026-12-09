package io.github.oxygengs.kimahub.ui.notifications

import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.NotificationTaps
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.data.Notifications
import io.github.oxygengs.kimahub.core.model.Notice
import io.github.oxygengs.kimahub.core.net.EventStream
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.ServerEvent
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.ui.common.LoadingBox
import io.github.oxygengs.kimahub.ui.common.LocalOffline
import io.github.oxygengs.kimahub.ui.common.MessageBox
import io.github.oxygengs.kimahub.ui.common.Notices
import io.github.oxygengs.kimahub.ui.common.TopBar
import io.github.oxygengs.kimahub.ui.common.joined
import io.github.oxygengs.kimahub.ui.library.failureText
import io.github.oxygengs.kimahub.ui.spoken.dateText
import io.github.oxygengs.kimahub.ui.theme.KimaIcons
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * The server's notifications for this account: the list, the number not read yet, and what can be done
 * with them. [events] opens the server's stream of events, or gives null when no device is linked.
 */
@HiltViewModel
class NotificationsViewModel(
    private val notifications: Notifications,
    private val notices: Notices,
    private val events: () -> Flow<ServerEvent>?,
    private val taps: NotificationTaps = NotificationTaps(),
) : ViewModel() {
    @Inject
    constructor(notifications: Notifications, notices: Notices, sessions: SessionRepository, taps: NotificationTaps) :
        this(notifications, notices, { sessions.current?.connection?.let { EventStream(it).events() } }, taps)

    /** The notification of the system about news was tapped, and the list should open. */
    val tapped: StateFlow<Boolean> = taps.tapped

    /** True once for each tap. */
    fun takeTap(): Boolean = taps.take()

    /** Null until the list was read once. */
    val list: StateFlow<List<Notice>?> = notifications.list
    val unread: StateFlow<Int> = notifications.unread

    private val mutableFailure = MutableStateFlow<Failure?>(null)

    /** Why the list could not be read the last time; null when it could. */
    val failure: StateFlow<Failure?> = mutableFailure.asStateFlow()

    private val mutableLoading = MutableStateFlow(false)
    val loading: StateFlow<Boolean> = mutableLoading.asStateFlow()

    fun load() {
        mutableLoading.value = true
        viewModelScope.launch {
            val answer = notifications.refresh()
            mutableFailure.value = (answer as? Outcome.Failed)?.failure
            mutableLoading.value = false
        }
    }

    /**
     * Keeps the list and the number in step with the server while the returned job runs: the app is in
     * view. Cancel it when the app is not.
     */
    fun follow(): Job = viewModelScope.launch {
        val stream = events()
        if (stream == null) notifications.refreshUnread() else notifications.follow(stream)
    }

    fun markRead(notice: Notice) = act { notifications.markRead(notice.id) }

    fun markAllRead() = act { notifications.markAllRead() }

    fun clear(notice: Notice) = act { notifications.clear(notice.id) }

    fun clearAll() = act { notifications.clearAll() }

    /** The list shows the change at once; when the server refuses it, the list is put back and that is said. */
    private fun act(change: suspend () -> Outcome<Unit>) {
        viewModelScope.launch {
            val answer = change()
            if (answer is Outcome.Failed) notices.failed(answer.failure)
        }
    }
}

/** The bell at the top of a page, with the number of notifications not read yet. */
@Composable
fun NotificationBell(unread: Int, onClick: () -> Unit) {
    val label = if (unread > 0) pluralStringResource(R.plurals.notifications_unread, unread, unread) else stringResource(R.string.notifications_title)
    IconButton(onClick = onClick, modifier = Modifier.semantics { contentDescription = label }) {
        BadgedBox(
            badge = {
                if (unread > 0) {
                    Badge(Modifier.clearAndSetSemantics {}) { Text(if (unread > 99) "99+" else unread.toString()) }
                }
            },
        ) {
            Icon(KimaIcons.Bell, contentDescription = null)
        }
    }
}

/**
 * Where an album, artist or playlist a notification is about is opened from. Null for a notification
 * that is about nothing that has a page.
 */
class NoticeTargets(val onAlbum: (String) -> Unit, val onArtist: (String) -> Unit, val onPlaylist: (String) -> Unit)

/** The list of notifications: each can be read or dismissed, and all at once. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsScreen(onBack: () -> Unit, targets: NoticeTargets, viewModel: NotificationsViewModel = hiltViewModel()) {
    val list by viewModel.list.collectAsStateWithLifecycle()
    val failure by viewModel.failure.collectAsStateWithLifecycle()
    val loading by viewModel.loading.collectAsStateWithLifecycle()
    val offline = LocalOffline.current
    var clearing by rememberSaveable { mutableStateOf(false) }
    var pulled by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) { viewModel.load() }
    LaunchedEffect(loading) { if (!loading) pulled = false }

    Column(Modifier.fillMaxSize()) {
        TopBar(stringResource(R.string.notifications_title), onBack = onBack) {
            val shown = list.orEmpty()
            if (shown.isNotEmpty() && !offline) {
                if (shown.any { !it.read }) {
                    IconButton(onClick = viewModel::markAllRead) { Icon(KimaIcons.Check, contentDescription = stringResource(R.string.notifications_mark_all_read)) }
                }
                IconButton(onClick = { clearing = true }) { Icon(KimaIcons.Delete, contentDescription = stringResource(R.string.notifications_clear_all)) }
            }
        }
        PullToRefreshBox(
            isRefreshing = pulled && loading,
            onRefresh = {
                pulled = true
                viewModel.load()
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            val shown = list
            when {
                shown == null && failure != null -> MessageBox(failureText(failure), onRetry = viewModel::load)
                shown == null -> LoadingBox()
                shown.isEmpty() -> MessageBox(stringResource(R.string.notifications_empty))
                else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.widthIn(max = 720.dp).fillMaxSize()) {
                        items(shown, key = { it.id }) { notice ->
                            NoticeRow(
                                notice,
                                onOpen = {
                                    if (!notice.read) viewModel.markRead(notice)
                                    when {
                                        notice.albumId != null -> targets.onAlbum(notice.albumId!!)
                                        notice.playlistId != null -> targets.onPlaylist(notice.playlistId!!)
                                        notice.artistId != null -> targets.onArtist(notice.artistId!!)
                                    }
                                },
                                onRead = { viewModel.markRead(notice) }.takeIf { !notice.read && !offline },
                                onClear = { viewModel.clear(notice) }.takeIf { !offline },
                            )
                        }
                    }
                }
            }
        }
    }
    if (clearing) {
        AlertDialog(
            onDismissRequest = { clearing = false },
            title = { Text(stringResource(R.string.notifications_clear_all_question)) },
            text = { Text(stringResource(R.string.notifications_clear_all_body)) },
            confirmButton = {
                TextButton(onClick = {
                    clearing = false
                    viewModel.clearAll()
                }) { Text(stringResource(R.string.notifications_clear_all)) }
            },
            dismissButton = { TextButton(onClick = { clearing = false }) { Text(stringResource(R.string.action_cancel)) } },
        )
    }
}

@Composable
private fun NoticeRow(notice: Notice, onOpen: () -> Unit, onRead: (() -> Unit)?, onClear: (() -> Unit)?) {
    val unreadText = stringResource(R.string.notifications_unread_one)
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onOpen)
            .semantics { if (!notice.read) stateDescription = unreadText }
            .heightIn(min = 64.dp)
            .padding(start = 16.dp, end = 4.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // The dot of what is not read yet; the words for it are on the row.
        Box(Modifier.size(8.dp).clip(CircleShape).background(if (notice.read) MaterialTheme.colorScheme.surface.copy(alpha = 0f) else MaterialTheme.colorScheme.primary))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                notice.title,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = if (notice.read) FontWeight.Normal else FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            notice.message?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            val date = joined(dateText(notice.createdAt))
            if (date.isNotEmpty()) Text(date, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (onRead != null) {
            IconButton(onClick = onRead) { Icon(KimaIcons.Check, contentDescription = stringResource(R.string.notifications_mark_read), tint = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        if (onClear != null) {
            IconButton(onClick = onClear) { Icon(KimaIcons.Close, contentDescription = stringResource(R.string.notifications_dismiss), tint = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}
