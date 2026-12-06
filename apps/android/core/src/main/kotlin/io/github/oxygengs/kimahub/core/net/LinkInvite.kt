package io.github.oxygengs.kimahub.core.net

import java.net.URI
import java.net.URLDecoder

/**
 * What the web app's "Link a device" page hands to the app: the server's address and the code.
 * The QR code reads `kima://link?code=…&server=…`; the "Open in the app" button uses
 * `kimahub://link?server=…&code=…`. Both are read here, in either order of parameters.
 */
data class LinkInvite(val server: String, val code: String) {
    companion object {
        fun parse(text: String): LinkInvite? {
            val uri = runCatching { URI(text.trim()) }.getOrNull() ?: return null
            if (uri.scheme?.lowercase() !in setOf("kima", "kimahub")) return null
            if (uri.host?.lowercase() != "link") return null
            val values = uri.rawQuery.orEmpty().split('&').mapNotNull { pair ->
                val name = pair.substringBefore('=', "")
                if (name.isEmpty()) null else name to runCatching { URLDecoder.decode(pair.substringAfter('='), "UTF-8") }.getOrNull()
            }.toMap()
            val server = values["server"]?.takeIf { it.isNotBlank() } ?: return null
            val code = LinkCode.clean(values["code"].orEmpty()) ?: return null
            return LinkInvite(server = server, code = code)
        }
    }
}

object LinkCode {
    const val LENGTH = 6

    /** The server leaves out letters and digits that look alike (I, O, 0, 1). */
    private const val ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

    /** Keeps what can be part of a code while someone types: capitals and digits, no spaces or dashes. */
    fun typed(input: String): String = input.uppercase().filter { it in ALPHABET }.take(LENGTH)

    /** The code when [input] holds a whole one, or null. */
    fun clean(input: String): String? {
        val code = input.trim().uppercase().filterNot { it == ' ' || it == '-' }
        return code.takeIf { it.length == LENGTH && it.all { c -> c in ALPHABET } }
    }
}
