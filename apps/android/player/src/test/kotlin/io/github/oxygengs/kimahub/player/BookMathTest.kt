package io.github.oxygengs.kimahub.player

import io.github.oxygengs.kimahub.core.model.Audiobook
import io.github.oxygengs.kimahub.core.model.AudiobookDetail
import io.github.oxygengs.kimahub.core.model.BookFile
import io.github.oxygengs.kimahub.core.model.Chapter
import io.github.oxygengs.kimahub.core.model.Episode
import io.github.oxygengs.kimahub.core.model.SpokenIds
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The arithmetic of a book in several files and of its chapters, without a player. */
class BookMathTest {
    /** Three files of an hour, half an hour and two hours. */
    private val starts = listOf(0.0, 3600.0, 5400.0)

    private val chapters = listOf(Chapter(1, "One", 0.0), Chapter(2, "Two", 1800.0), Chapter(3, "Three", 3600.0), Chapter(4, "Four", 9000.0))

    private val book = AudiobookDetail(
        book = Audiobook(id = "b1", title = "The Long Winter", author = "Ingrid Solheim", cover = "/audiobooks/b1/cover", durationSeconds = 12_600.0),
        files = listOf(BookFile(1, 0.0, 3600.0), BookFile(2, 3600.0, 1800.0), BookFile(3, 5400.0, 7200.0)),
        chapters = chapters,
    )

    @Test
    fun `a place in the whole book is a file and a place in it`() {
        assertEquals(BookMath.FilePlace(0, 0), BookMath.locate(starts, 0.0))
        assertEquals(BookMath.FilePlace(0, 1_830_000), BookMath.locate(starts, 1830.0))
        assertEquals(BookMath.FilePlace(0, 3_599_500), BookMath.locate(starts, 3599.5))
        assertEquals("The first second of the next file", BookMath.FilePlace(1, 0), BookMath.locate(starts, 3600.0))
        assertEquals(BookMath.FilePlace(1, 1_799_000), BookMath.locate(starts, 5399.0))
        assertEquals(BookMath.FilePlace(2, 600_250), BookMath.locate(starts, 6000.25))
        assertEquals("Before the book is its start", BookMath.FilePlace(0, 0), BookMath.locate(starts, -5.0))
        assertEquals("Past the last file's start is in the last file", BookMath.FilePlace(2, 94_600_000), BookMath.locate(starts, 100_000.0))
        assertEquals("A book in one file", BookMath.FilePlace(0, 42_000), BookMath.locate(listOf(0.0), 42.0))
        assertEquals(BookMath.FilePlace(0, 0), BookMath.locate(emptyList(), 42.0))
    }

    @Test
    fun `and back again, for every place`() {
        for (seconds in listOf(0.0, 1.5, 3599.999, 3600.0, 5399.0, 5400.0, 9000.0, 12_599.0)) {
            val place = BookMath.locate(starts, seconds)
            assertEquals(seconds, BookMath.wholeSeconds(starts[place.file], place.positionMillis), 0.001)
        }
        assertEquals(3600.0, BookMath.wholeSeconds(3600.0, -20), 0.0)
    }

    @Test
    fun `the chapter that sounds, the next one and the one before`() {
        assertEquals("One", BookMath.chapterAt(chapters, 0.0)?.title)
        assertEquals("One", BookMath.chapterAt(chapters, 1799.9)?.title)
        assertEquals("Two", BookMath.chapterAt(chapters, 1800.0)?.title)
        assertEquals("Four", BookMath.chapterAt(chapters, 12_000.0)?.title)
        assertNull(BookMath.chapterAt(emptyList(), 10.0))
        assertNull("Before the first chapter starts", BookMath.chapterAt(chapters.drop(1), 10.0))

        assertEquals(1800.0, BookMath.nextChapterStart(chapters, 0.0)!!, 0.0)
        assertEquals(9000.0, BookMath.nextChapterStart(chapters, 3600.0)!!, 0.0)
        assertNull("The last chapter has none after it", BookMath.nextChapterStart(chapters, 9000.0))

        assertEquals("Well into a chapter: back to its start", 1800.0, BookMath.previousChapterStart(chapters, 2500.0), 0.0)
        assertEquals("Just begun: the one before", 0.0, BookMath.previousChapterStart(chapters, 1801.0), 0.0)
        assertEquals("The first chapter has none before it", 0.0, BookMath.previousChapterStart(chapters, 1.0), 0.0)
        assertEquals(3600.0, BookMath.previousChapterStart(chapters, 9002.0), 0.0)
        assertEquals(0.0, BookMath.previousChapterStart(emptyList(), 500.0), 0.0)

        assertEquals(1800.0, BookMath.chapterEnd(chapters, 100.0)!!, 0.0)
        assertNull("The last chapter ends with the book", BookMath.chapterEnd(chapters, 9500.0))
        assertNull(BookMath.chapterEnd(emptyList(), 100.0))
    }

    @Test
    fun `a book becomes one queue entry per file, each with its place in the whole and the chapters that sound in it`() {
        val queue = book.toQueue()

        assertEquals(listOf(SpokenIds.bookFile("b1", 1), SpokenIds.bookFile("b1", 2), SpokenIds.bookFile("b1", 3)), queue.map { it.id })
        assertEquals(listOf(1, 2, 3), queue.map { it.fileIndex })
        assertEquals(starts, queue.map { it.startOffsetSeconds })
        assertEquals(listOf(3600, 1800, 7200), queue.map { it.durationSeconds })
        assertTrue(queue.all { it.kind == MediaKind.BookFile && it.bookId == "b1" && it.wholeDurationSeconds == 12_600.0 && it.isSpoken })
        assertTrue(queue.all { it.title == "The Long Winter" && it.artistName == "Ingrid Solheim" && it.coverArt == "/audiobooks/b1/cover" })
        // Chapter three runs from the second file on into the third.
        assertEquals(listOf(listOf("One", "Two"), listOf("Three"), listOf("Three", "Four")), queue.map { entry -> entry.chapters.map { it.title } })
        assertEquals(chapters, BookMath.chapters(queue))
    }

    @Test
    fun `a book whose files the server does not list is one entry for the whole of it`() {
        val entry = book.copy(files = emptyList()).toQueue().single()

        assertEquals(SpokenIds.bookFile("b1", null), entry.id)
        assertNull(entry.fileIndex)
        assertEquals(12_600, entry.durationSeconds)
        assertEquals(chapters, entry.chapters)
        assertEquals("Without a length of its own, the files are added up", 12_600.0, book.copy(book = book.book.copy(durationSeconds = 0.0)).toQueue().first().wholeDurationSeconds, 0.0)
    }

    @Test
    fun `an episode is a queue of one, and nothing it is named by can be taken for a track`() {
        val entry = Episode(id = "e1", podcastId = "p1", title = "What the Night Shift Knows", podcastTitle = "The Quiet Hours", durationSeconds = 1800, cover = "/podcasts/p1/cover").toQueueTrack()

        assertEquals(MediaKind.Episode, entry.kind)
        assertEquals(listOf("p1", "e1"), listOf(entry.podcastId, entry.episodeId))
        assertEquals("The Quiet Hours", entry.artistName)
        assertEquals(1800.0, entry.wholeDurationSeconds, 0.0)
        // A track with the very same id as an episode or a book is still another entry.
        assertEquals(3, setOf("e1", SpokenIds.episode("e1"), SpokenIds.bookFile("e1", null)).size)
        assertEquals(2, setOf(SpokenIds.bookFile("b1", 1), SpokenIds.bookFile("b1", 11)).size)
        assertTrue(SpokenIds.isSpoken(entry.id) && SpokenIds.isEpisode(entry.id))
        assertFalse(SpokenIds.isSpoken("cmb1xtrack0000000000001"))
        assertFalse(QueueTrack(id = "t1", title = "Music").isSpoken)
    }

    @Test
    fun `speeds stay between half and three times, and the steps go round`() {
        assertEquals(1f, PlaybackSpeed.usable(null), 0f)
        assertEquals(1f, PlaybackSpeed.usable(Float.NaN), 0f)
        assertEquals(0.5f, PlaybackSpeed.usable(0.1f), 0f)
        assertEquals(3f, PlaybackSpeed.usable(8f), 0f)
        assertEquals(1.3f, PlaybackSpeed.usable(1.3f), 0f)
        assertEquals(1.25f, PlaybackSpeed.next(1f), 0f)
        assertEquals("A speed between two steps goes to the next step", 1.5f, PlaybackSpeed.next(1.3f), 0f)
        assertEquals(0.5f, PlaybackSpeed.next(3f), 0f)
        assertEquals(PlaybackSpeed.steps, PlaybackSpeed.steps.sorted())
        assertTrue(PlaybackSpeed.steps.first() == PlaybackSpeed.MIN && PlaybackSpeed.steps.last() == PlaybackSpeed.MAX)
    }
}
