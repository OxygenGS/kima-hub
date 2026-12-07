package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.model.Album
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.Outcome
import java.io.IOException
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class DocumentStoreTest {
    private class MemoryDocuments : DocumentDao {
        val held = mutableMapOf<String, Document>()
        override suspend fun get(key: String) = held[key]
        override suspend fun put(document: Document) {
            held[document.key] = document
        }
        override suspend fun delete(key: String) {
            held.remove(key)
        }
    }

    private val documents = MemoryDocuments()
    private var clock = 1_000_000L
    private val store = DocumentStore(documents) { clock }
    private val old = Album(id = "a", title = "Old title")
    private val new = Album(id = "a", title = "New title")
    private val offline = Failure.Unreachable(IOException("offline"))
    private var asked = 0

    private fun load(answer: Outcome<Album>, force: Boolean = false) = runBlocking {
        store.load("album/a", Album.serializer(), freshForMillis = 60_000, force = force) { asked++; answer }.toList()
    }

    @Test
    fun `nothing cached, the server answers`() {
        assertEquals(listOf(Loaded(null, refreshing = true), Loaded(new)), load(Outcome.Ok(new)))
        assertEquals(1, asked)
    }

    @Test
    fun `nothing cached and no connection is an empty page with the reason`() {
        assertEquals(listOf(Loaded<Album>(null, refreshing = true), Loaded(null, failure = offline)), load(Outcome.Failed(offline)))
    }

    @Test
    fun `a fresh copy is shown without asking the server`() {
        load(Outcome.Ok(old))
        clock += 59_000
        assertEquals(listOf(Loaded(old)), load(Outcome.Ok(new)))
        assertEquals(1, asked)
    }

    @Test
    fun `an older copy is shown first and then replaced`() {
        load(Outcome.Ok(old))
        clock += 61_000
        assertEquals(listOf(Loaded(old, refreshing = true), Loaded(new)), load(Outcome.Ok(new)))
        clock += 1_000
        assertEquals("The fresh answer is what is cached now", listOf(Loaded(new)), load(Outcome.Ok(old)))
    }

    @Test
    fun `on a failing network the previous state stays on the screen`() {
        load(Outcome.Ok(old))
        clock += 3_600_000
        assertEquals(listOf(Loaded(old, refreshing = true), Loaded(old, failure = offline)), load(Outcome.Failed(offline)))
        assertEquals("A failed attempt does not spoil the cache", listOf(Loaded(old, refreshing = true), Loaded(new)), load(Outcome.Ok(new)))
    }

    @Test
    fun `pull to refresh asks even when the copy is fresh`() {
        load(Outcome.Ok(old))
        assertEquals(listOf(Loaded(old, refreshing = true), Loaded(new)), load(Outcome.Ok(new), force = true))
    }

    @Test
    fun `a copy this version cannot read counts as no copy`() {
        documents.held["album/a"] = Document("album/a", """{"written":"by another version"}""", clock)
        assertEquals(listOf(Loaded(null, refreshing = true), Loaded(new)), load(Outcome.Ok(new)))
    }

    @Test
    fun `a clock that jumped back does not make a copy fresh forever`() {
        load(Outcome.Ok(old))
        clock -= 86_400_000
        assertEquals(listOf(Loaded(old, refreshing = true), Loaded(new)), load(Outcome.Ok(new)))
    }
}
