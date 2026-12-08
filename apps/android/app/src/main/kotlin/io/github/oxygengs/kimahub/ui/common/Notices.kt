package io.github.oxygengs.kimahub.ui.common

import androidx.annotation.StringRes
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.ui.connect.Message
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.first

/**
 * Short messages about something that was just done or could not be done ("Added to queue"). Whatever
 * screen is open shows them at the bottom for a moment. Only the newest counts.
 */
@Singleton
class Notices @Inject constructor(private val connectivity: Connectivity) {
    /** For where it does not matter whether there is a connection. */
    constructor() : this(Connectivity())

    private val mutable = MutableSharedFlow<Message>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val messages: SharedFlow<Message> = mutable.asSharedFlow()

    fun tell(@StringRes text: Int, vararg arguments: String) {
        mutable.tryEmit(Message(text, arguments.toList()))
    }

    /** Like [tell], but waits until a screen is there to show it, for news that must not be missed. */
    suspend fun tellWhenShown(@StringRes text: Int) {
        mutable.subscriptionCount.first { it > 0 }
        tell(text)
    }

    /**
     * Something asked of the server did not happen. Without a connection that is no surprise, and the
     * message says what is needed instead of what went wrong.
     */
    fun failed(failure: Failure) = tell(
        when {
            failure !is Failure.Unreachable -> R.string.notice_failed
            connectivity.offline.value -> R.string.offline_needs_connection
            else -> R.string.notice_unreachable
        },
    )
}
