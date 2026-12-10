package io.github.oxygengs.kimahub.core.updates

import java.math.BigInteger
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/**
 * Which release the app tells the person about. The repository's releases are mostly the server's
 * (`v1.2.3`) and the desktop app's (`desktop-v…`); the Android app looks only at its own, `android-v…`.
 * The rules are those of the desktop app (apps/desktop/src/shared/updates.ts).
 */
const val RELEASE_TAG_PREFIX = "android-v"

/** A version as the app and its releases are numbered: `0.6.0`, or `0.6.0-beta.1` for a preview. */
class AppVersion private constructor(
    private val numbers: List<BigInteger>,
    /** Empty for a final version; `beta`, `1` for `-beta.1`. */
    private val pre: List<String>,
) : Comparable<AppVersion> {
    val isPreview: Boolean get() = pre.isNotEmpty()

    /** Below zero when this is older than [other]. The order of semantic versioning. */
    override fun compareTo(other: AppVersion): Int {
        for (i in numbers.indices) numbers[i].compareTo(other.numbers[i]).let { if (it != 0) return it }
        // A final version is newer than every preview of it.
        if (pre.isEmpty() || other.pre.isEmpty()) return (if (pre.isEmpty()) 1 else 0) - (if (other.pre.isEmpty()) 1 else 0)
        for (i in 0 until maxOf(pre.size, other.pre.size)) {
            // Of two previews that begin alike, the one that says less is the older.
            val mine = pre.getOrNull(i) ?: return -1
            val theirs = other.pre.getOrNull(i) ?: return 1
            val order = compareParts(mine, theirs)
            if (order != 0) return order
        }
        return 0
    }

    override fun equals(other: Any?): Boolean = other is AppVersion && compareTo(other) == 0

    override fun hashCode(): Int = numbers.hashCode()

    companion object {
        private val FORM = Regex("""^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$""")

        /** Longer than any version this app will have; what is longer is not read at all. */
        private const val LONGEST = 64

        private fun isNumber(part: String) = part.all { it in '0'..'9' }

        /** One part of a preview's name against another: numbers by their value and before words, words by their letters. */
        private fun compareParts(mine: String, theirs: String): Int {
            val myNumber = mine.takeIf(::isNumber)?.toBigInteger()
            val theirNumber = theirs.takeIf(::isNumber)?.toBigInteger()
            return when {
                myNumber != null && theirNumber != null -> myNumber.compareTo(theirNumber)
                myNumber != null -> -1
                theirNumber != null -> 1
                else -> mine.compareTo(theirs).coerceIn(-1, 1)
            }
        }

        /** Null for anything that is not exactly a version: no `v` in front, no build after a plus, nothing around it. */
        fun parse(text: String): AppVersion? {
            if (text.length > LONGEST) return null
            val found = FORM.matchEntire(text) ?: return null
            val (major, minor, patch, pre) = found.destructured
            return AppVersion(listOf(major, minor, patch).map(String::toBigInteger), if (pre.isEmpty()) emptyList() else pre.split('.'))
        }
    }
}

/** A release of the app that is newer than the app itself. [version] has been read as a version: digits, letters, dots and hyphens only. */
class AvailableUpdate private constructor(val version: String) {
    val tag: String get() = RELEASE_TAG_PREFIX + version

    /**
     * The page of the release, for a browser. Made here from the version, never taken from what GitHub
     * answered: an answer can then not send the person anywhere else.
     */
    val page: String get() = "https://github.com/OxygenGS/kima-hub/releases/tag/$tag"

    override fun equals(other: Any?): Boolean = other is AvailableUpdate && other.version == version

    override fun hashCode(): Int = version.hashCode()

    override fun toString(): String = "AvailableUpdate($version)"

    companion object {
        /** [version] as an update for an app of version [current]; null when it is not a version, or not a newer one. */
        fun of(version: String, current: String): AvailableUpdate? {
            val mine = AppVersion.parse(current) ?: return null
            val theirs = AppVersion.parse(version) ?: return null
            return if (theirs > mine) AvailableUpdate(version) else null
        }
    }
}

/**
 * The newest release of the Android app that is newer than [current], from GitHub's list of releases.
 * A final version moves only to final versions; a preview also moves to newer previews. Drafts never
 * count, and neither does an entry that is not what a release looks like.
 */
fun pickUpdate(releases: JsonElement?, current: String): AvailableUpdate? {
    val mine = AppVersion.parse(current) ?: return null
    if (releases !is JsonArray) return null
    var best: Pair<AppVersion, String>? = null
    for (release in releases) {
        if (release !is JsonObject) continue
        val tag = (release["tag_name"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: continue
        if (!tag.startsWith(RELEASE_TAG_PREFIX) || release.flag("draft")) continue
        val text = tag.removePrefix(RELEASE_TAG_PREFIX)
        val version = AppVersion.parse(text) ?: continue
        val preview = release.flag("prerelease") || version.isPreview
        if (preview && !mine.isPreview) continue
        if (version <= mine) continue
        if (best == null || version > best.first) best = version to text
    }
    return best?.let { AvailableUpdate.of(it.second, current) }
}

/** True only for a real `true`, as in the desktop app: the word in quotes is not it. */
private fun JsonObject.flag(name: String): Boolean = (this[name] as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull == true
