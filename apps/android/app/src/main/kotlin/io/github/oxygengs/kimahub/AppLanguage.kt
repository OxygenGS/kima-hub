package io.github.oxygengs.kimahub

import android.app.Activity
import android.app.LocaleManager
import android.content.Context
import android.content.ContextWrapper
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import androidx.core.content.edit
import java.util.Locale

/**
 * The language of the app, when it is not the device's. Android 13 and later keep that per app
 * themselves (and show it in the system's settings too); on older versions the app remembers it.
 *
 * The account has a language as well, chosen in Kima on the web or on another device. The app takes
 * that over when it changes, and a choice made here is saved to the account by whoever calls [choose].
 */
object AppLanguage {
    /** The languages of the web app, each under its own name. */
    val NAMES = listOf("en" to "English", "nl" to "Nederlands", "de" to "Deutsch", "fr" to "Français", "es" to "Español")
    private val SUPPORTED = NAMES.map { it.first }

    private const val PREFERENCES = "language"
    private const val CHOSEN = "chosen"
    private const val FROM_ACCOUNT = "fromAccount"

    private fun preferences(context: Context) = context.applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

    /** The language chosen for the app, or null when it follows the device. */
    fun chosen(context: Context): String? {
        val language = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.getSystemService(LocaleManager::class.java)?.applicationLocales?.takeIf { !it.isEmpty }?.get(0)?.language
        } else {
            preferences(context).getString(CHOSEN, null)
        }
        return language?.takeIf { it in SUPPORTED }
    }

    /**
     * Sets the app's language; null follows the device again. [accountLanguage] is what the account has
     * now: it is remembered, so that it is not taken over again over this choice.
     */
    fun choose(context: Context, language: String?, accountLanguage: String?) {
        preferences(context).edit { putString(FROM_ACCOUNT, accountLanguage) }
        apply(context, language?.takeIf { it in SUPPORTED })
    }

    /** Takes over the account's language, once each time it has changed. An account without one changes nothing. */
    fun followAccount(context: Context, accountLanguage: String?) {
        val wanted = accountLanguage?.takeIf { it in SUPPORTED } ?: return
        val stored = preferences(context)
        if (stored.getString(FROM_ACCOUNT, null) == wanted) return
        stored.edit { putString(FROM_ACCOUNT, wanted) }
        if (chosen(context) != wanted) apply(context, wanted)
    }

    /** The device was unlinked: the next account's language is followed afresh. The choice for this device stays. */
    fun forgetAccount(context: Context) = preferences(context).edit { remove(FROM_ACCOUNT) }

    private fun apply(context: Context, language: String?) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // The system redraws the app in the new language by itself.
            context.getSystemService(LocaleManager::class.java)?.applicationLocales =
                if (language == null) LocaleList.getEmptyLocaleList() else LocaleList.forLanguageTags(language)
        } else {
            preferences(context).edit(commit = true) { if (language == null) remove(CHOSEN) else putString(CHOSEN, language) }
            activity(context)?.recreate()
        }
    }

    /** Before Android 13: the activity's texts in the chosen language. Called before the activity is created. */
    fun wrap(base: Context): Context {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) return base
        val language = preferences(base).getString(CHOSEN, null)?.takeIf { it in SUPPORTED } ?: return base
        val configuration = Configuration(base.resources.configuration).apply { setLocale(Locale.forLanguageTag(language)) }
        return base.createConfigurationContext(configuration)
    }

    private tailrec fun activity(context: Context): Activity? = when (context) {
        is Activity -> context
        is ContextWrapper -> activity(context.baseContext)
        else -> null
    }
}
