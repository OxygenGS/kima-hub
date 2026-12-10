package io.github.oxygengs.kimahub.core.updates

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Which version is newer, and which of the repository's releases the app tells about. */
class ReleasesTest {
    private fun version(text: String) = AppVersion.parse(text) ?: throw AssertionError("\"$text\" was not read as a version")

    private fun release(tag: String, prerelease: Boolean = false, draft: Boolean = false) =
        """{"tag_name":"$tag","prerelease":$prerelease,"draft":$draft,"html_url":"https://elsewhere.example/$tag","assets":[]}"""

    private fun pick(current: String, vararg releases: String) = pickUpdate(Json.parseToJsonElement(releases.joinToString(",", "[", "]")), current)?.version

    @Test
    fun `what is and is not a version`() {
        listOf("0.0.0", "0.6.0", "1.2.3", "10.20.30", "0.6.0-beta.1", "1.0.0-rc.1", "1.0.0-alpha", "1.0.0-0.3.7", "1.0.0-x-y-z.1", "1.0.0-beta.01").forEach {
            assertNotNull("\"$it\" is a version", AppVersion.parse(it))
        }
        listOf(
            "", " ", "1", "1.2", "1.2.3.4", "v1.2.3", "android-v1.2.3", "01.2.3", "1.02.3", "1.2.03", "1.2.3-", "1.2.3-beta..1", "1.2.3-beta.",
            "1.2.3+build", "1.2.3-beta+build", " 1.2.3", "1.2.3 ", "1.2.3\n", "1.2.x", "-1.2.3", "1.2.3-bèta", "1.2.3-beta/1", "1.2.3-beta 1",
            "1.2.3/../../x", "1.2.3?x=1", "1.2.3#x", "1.2.3-" + "a".repeat(80),
        ).forEach { assertNull("\"$it\" is not a version", AppVersion.parse(it)) }
    }

    @Test
    fun `versions are ordered as numbers and by the rules for previews, never as text`() {
        // Each is older than the one after it.
        val ordered = listOf(
            "0.5.0-beta.1", "0.5.0", "0.6.0-alpha", "0.6.0-alpha.1", "0.6.0-alpha.beta", "0.6.0-beta", "0.6.0-beta.1", "0.6.0-beta.2", "0.6.0-beta.10",
            "0.6.0-beta.10.1", "0.6.0-rc.1", "0.6.0", "0.6.1", "0.6.9", "0.6.10", "0.10.0", "0.100.0", "1.0.0-0", "1.0.0-9", "1.0.0-10", "1.0.0-a", "1.0.0",
            "2.0.0", "10.0.0", "10.0.1-beta.1", "99999999999999999999.0.0",
        ).map(::version)
        for (i in ordered.indices) {
            for (j in ordered.indices) {
                val order = ordered[i].compareTo(ordered[j])
                assertEquals("entry $i against entry $j", Integer.signum(i.compareTo(j)), Integer.signum(order))
            }
        }
        assertEquals(version("1.2.3"), version("1.2.3"))
        assertEquals(version("1.2.3-beta.1"), version("1.2.3-beta.1"))
        // As text these would be the other way round.
        assertTrue(version("0.10.0") > version("0.9.0"))
        assertTrue(version("0.6.0-beta.10") > version("0.6.0-beta.9"))
        assertTrue(version("0.6.0") > version("0.6.0-rc.1"))
    }

    @Test
    fun `a preview knows it is one`() {
        assertTrue(version("0.6.0-beta.1").isPreview)
        assertTrue(!version("0.6.0").isPreview)
    }

    private class Case(val what: String, val current: String, val releases: List<String>, val expected: String?)

    @Test
    fun `which release counts`() {
        val cases = listOf(
            Case("nothing published", "0.6.0-beta.1", emptyList(), null),
            Case("only the same version", "0.6.0-beta.1", listOf(release("android-v0.6.0-beta.1", prerelease = true)), null),
            Case("only older ones", "0.6.0-beta.1", listOf(release("android-v0.5.0-beta.1", prerelease = true), release("android-v0.5.0")), null),
            Case("a newer preview for a preview", "0.6.0-beta.1", listOf(release("android-v0.6.0-beta.2", prerelease = true)), "0.6.0-beta.2"),
            Case("the final version for its preview", "0.6.0-beta.1", listOf(release("android-v0.6.0")), "0.6.0"),
            Case("a newer final version for a preview", "0.6.0-beta.1", listOf(release("android-v0.7.0")), "0.7.0"),
            Case("a newer preview is not for a final version", "0.6.0", listOf(release("android-v0.7.0-beta.1", prerelease = true)), null),
            Case("a preview by its name alone is not for a final version", "0.6.0", listOf(release("android-v0.7.0-beta.1", prerelease = false)), null),
            Case("a preview by GitHub's mark alone is not for a final version", "0.6.0", listOf(release("android-v0.7.0", prerelease = true)), null),
            Case("a preview by GitHub's mark alone is for a preview", "0.6.0-beta.1", listOf(release("android-v0.7.0", prerelease = true)), "0.7.0"),
            Case("a newer final version for a final version", "0.6.0", listOf(release("android-v0.6.1")), "0.6.1"),
            Case(
                "a final version passes over the previews to the newest final one", "0.6.0",
                listOf(release("android-v0.8.0-beta.1", prerelease = true), release("android-v0.7.0"), release("android-v0.6.1")), "0.7.0",
            ),
            Case(
                "the newest of several, in whatever order they come", "0.5.0-beta.1",
                listOf(release("android-v0.6.0-beta.2", prerelease = true), release("android-v0.10.0-beta.1", prerelease = true), release("android-v0.9.0")), "0.10.0-beta.1",
            ),
            Case("the server's releases are not the app's", "0.6.0-beta.1", listOf(release("v1.48.0"), release("v99.0.0"), release("1.48.0")), null),
            Case("the desktop app's releases are not the app's", "0.6.0-beta.1", listOf(release("desktop-v0.9.0"), release("desktop-v9.0.0-beta.1", prerelease = true)), null),
            Case(
                "the app's among the others", "0.6.0-beta.1",
                listOf(release("v1.48.0"), release("desktop-v0.3.0-beta.1", prerelease = true), release("android-v0.6.0-beta.2", prerelease = true), release("v1.47.0")), "0.6.0-beta.2",
            ),
            Case("a draft does not count", "0.6.0-beta.1", listOf(release("android-v0.7.0", draft = true)), null),
            Case("a draft does not hide a published one", "0.6.0-beta.1", listOf(release("android-v0.8.0", draft = true), release("android-v0.7.0")), "0.7.0"),
            Case(
                "a tag that only looks like the app's", "0.6.0-beta.1",
                listOf(release("android-v"), release("android-v1"), release("android-v1.2"), release("android-vv1.2.3"), release("android-v1.2.3+build"), release("Android-v9.0.0"), release("xandroid-v9.0.0"), release("android-v9.0.0 "), release("android-9.0.0")),
                null,
            ),
            Case(
                "a tag with something to lead a browser astray", "0.6.0-beta.1",
                listOf(release("android-v9.0.0/../../../evil"), release("android-v9.0.0?x=1"), release("android-v9.0.0#x"), release("android-v9.0.0%2F"), release("android-v9.0.0@evil.example")),
                null,
            ),
            Case(
                "entries that are not releases", "0.6.0-beta.1",
                listOf("null", "7", "\"android-v9.0.0\"", "[]", "{}", """{"tag_name":null}""", """{"tag_name":9}""", """{"tag_name":["android-v9.0.0"]}""", """{"name":"android-v9.0.0"}"""),
                null,
            ),
            Case(
                "entries that are not releases, around one that is", "0.6.0-beta.1",
                listOf("null", """{"tag_name":7}""", """{"tag_name":"android-v0.6.1"}""", "[]"), "0.6.1",
            ),
            Case(
                "marks that are not a real yes or no", "0.6.0",
                listOf("""{"tag_name":"android-v0.7.0","draft":"true","prerelease":"true"}""", """{"tag_name":"android-v0.6.5","draft":null,"prerelease":0}"""), "0.7.0",
            ),
            Case("an app whose own version cannot be read finds nothing", "local", listOf(release("android-v9.0.0")), null),
        )
        for (case in cases) assertEquals(case.what, case.expected, pick(case.current, *case.releases.toTypedArray()))
    }

    @Test
    fun `what is not a list is nothing`() {
        listOf("null", "{}", "7", "\"android-v9.0.0\"", """{"tag_name":"android-v9.0.0"}""", """{"message":"API rate limit exceeded"}""").forEach {
            assertNull(it, pickUpdate(Json.parseToJsonElement(it), "0.6.0-beta.1"))
        }
        assertNull(pickUpdate(null, "0.6.0-beta.1"))
    }

    @Test
    fun `the page of a release is made from its version, not taken from the answer`() {
        val update = pickUpdate(Json.parseToJsonElement("[${release("android-v0.7.0-beta.2", prerelease = true)}]"), "0.6.0-beta.1")!!
        assertEquals("0.7.0-beta.2", update.version)
        assertEquals("android-v0.7.0-beta.2", update.tag)
        assertEquals("https://github.com/OxygenGS/kima-hub/releases/tag/android-v0.7.0-beta.2", update.page)
    }

    @Test
    fun `a version that was remembered is an update only while it is newer than the app`() {
        assertEquals("0.7.0", AvailableUpdate.of("0.7.0", "0.6.0-beta.1")?.version)
        // The app was updated since.
        assertNull(AvailableUpdate.of("0.7.0", "0.7.0"))
        assertNull(AvailableUpdate.of("0.7.0", "0.8.0-beta.1"))
        // What was written down is not believed blindly.
        assertNull(AvailableUpdate.of("9.0.0/../x", "0.6.0"))
        assertNull(AvailableUpdate.of("", "0.6.0"))
        assertNull(AvailableUpdate.of("9.0.0", "local"))
        assertEquals(AvailableUpdate.of("0.7.0", "0.6.0"), AvailableUpdate.of("0.7.0", "0.5.0"))
    }
}
