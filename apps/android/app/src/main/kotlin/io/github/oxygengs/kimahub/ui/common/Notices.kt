package io.github.oxygengs.kimahub.ui.common

import androidx.annotation.StringRes
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.ui.connect.Message
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/**
 * Short messages about something that was just done or could not be done ("Added to queue"). Whatever
 * screen is open shows them at the bottom for a moment. Only the newest counts.
 */
@Singleton
class Notices @Inject constructor() {
    private val mutable = MutableSharedFlow<Message>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val messages: SharedFlow<Message> = mutable.asSharedFlow()

    fun tell(@StringRes text: Int, vararg arguments: String) {
        mutable.tryEmit(Message(text, arguments.toList()))
    }

    /** Something asked of the server did not happen. */
    fun failed(failure: Failure) = tell(if (failure is Failure.Unreachable) R.string.notice_unreachable else R.string.notice_failed)
}
