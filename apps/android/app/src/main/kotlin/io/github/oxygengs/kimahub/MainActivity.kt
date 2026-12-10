package io.github.oxygengs.kimahub

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import dagger.hilt.android.AndroidEntryPoint
import io.github.oxygengs.kimahub.core.net.LinkInvite
import io.github.oxygengs.kimahub.ui.KimaRoot
import io.github.oxygengs.kimahub.ui.theme.KimaTheme
import io.github.oxygengs.kimahub.work.NotificationWorker
import io.github.oxygengs.kimahub.work.UpdateCheck
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    @Inject lateinit var invites: InviteInbox
    @Inject lateinit var notificationTaps: NotificationTaps
    @Inject lateinit var shortcuts: ShortcutInbox
    @Inject lateinit var updates: UpdateCheck

    override fun attachBaseContext(newBase: Context) = super.attachBaseContext(AppLanguage.wrap(newBase))

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        // A link that opened the app is read once, not again when the screen is rebuilt (a fold, a rotation).
        if (savedInstanceState == null) read(intent)
        setContent { KimaTheme { KimaRoot() } }
    }

    override fun onStart() {
        super.onStart()
        // Whether a newer version of the app exists is looked up at most once a day, and only when the app is looked at.
        updates.appShown()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        read(intent)
    }

    private fun read(intent: Intent?) {
        if (intent?.action == NotificationWorker.ACTION_OPEN) notificationTaps.offer()
        AppShortcut.of(intent?.action)?.let(shortcuts::offer)
        if (intent?.action != Intent.ACTION_VIEW) return
        intent.dataString?.let(LinkInvite::parse)?.let(invites::offer)
    }
}
