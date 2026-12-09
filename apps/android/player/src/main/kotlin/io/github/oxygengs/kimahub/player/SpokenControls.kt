package io.github.oxygengs.kimahub.player

import androidx.media3.common.C
import androidx.media3.common.Player
import io.github.oxygengs.kimahub.core.model.Chapter

/**
 * The arithmetic of a book that is made of several audio files. Places in a book are counted in seconds
 * from the start of the whole book, which is how the server saves them and how chapters are given; the
 * player counts inside one file. Nothing here touches a player.
 */
object BookMath {
    /** A place in the player's terms: which of the book's files, and how far into it. */
    data class FilePlace(val file: Int, val positionMillis: Long)

    /**
     * The file that sounds at [wholeSeconds] and the place in it. [starts] are the starts of the book's
     * files in the whole book, in order. A place before the book is its start; a place after its last
     * file's start is in that file, however far (the player ends the book when it is past the end).
     */
    fun locate(starts: List<Double>, wholeSeconds: Double): FilePlace {
        if (starts.isEmpty()) return FilePlace(0, 0)
        val seconds = wholeSeconds.coerceAtLeast(0.0)
        val file = starts.indexOfLast { it <= seconds }.coerceAtLeast(0)
        return FilePlace(file, ((seconds - starts[file]) * 1000).toLong().coerceAtLeast(0))
    }

    /** The other way round: the place in the whole book of [positionMillis] in the file that starts at [fileStartSeconds]. */
    fun wholeSeconds(fileStartSeconds: Double, positionMillis: Long): Double = fileStartSeconds + positionMillis.coerceAtLeast(0) / 1000.0

    /** The chapters of a queue's entries as one list: each once, in the order of the book. */
    fun chapters(queue: List<QueueTrack>): List<Chapter> = queue.flatMap { it.chapters }.distinctBy { it.index }.sortedBy { it.startSeconds }

    /** The chapter that sounds at [wholeSeconds]: the last one that has started. Null before the first, or without chapters. */
    fun chapterAt(chapters: List<Chapter>, wholeSeconds: Double): Chapter? = chapters.lastOrNull { it.startSeconds <= wholeSeconds }

    /** Where the chapter after the one at [wholeSeconds] starts, or null when that is the last. */
    fun nextChapterStart(chapters: List<Chapter>, wholeSeconds: Double): Double? = chapters.firstOrNull { it.startSeconds > wholeSeconds }?.startSeconds

    /**
     * Where "previous chapter" goes: to the start of the chapter that sounds, and to the start of the
     * one before when that start was only just passed, as "previous" does with tracks.
     */
    fun previousChapterStart(chapters: List<Chapter>, wholeSeconds: Double): Double {
        val current = chapterAt(chapters, wholeSeconds) ?: return 0.0
        if (wholeSeconds - current.startSeconds > RESTART_AFTER_SECONDS) return current.startSeconds
        return chapters.lastOrNull { it.startSeconds < current.startSeconds }?.startSeconds ?: current.startSeconds
    }

    /** Where the chapter at [wholeSeconds] ends: where the next one starts. Null for the last chapter, which ends with the book. */
    fun chapterEnd(chapters: List<Chapter>, wholeSeconds: Double): Double? = if (chapters.isEmpty()) null else nextChapterStart(chapters, wholeSeconds)

    const val RESTART_AFTER_SECONDS = 3.0
}

/** How far the skip buttons go in an episode or a book. */
object Skip {
    const val BACK_MILLIS = 10_000L
    const val FORWARD_MILLIS = 30_000L
}

/** The entries of the queue that are files of the book (or the episode) that is current: first and last index. */
private fun Player.work(): IntRange? {
    val current = currentMediaItemIndex
    if (current !in 0 until mediaItemCount) return null
    val key = getMediaItemAt(current).workKey ?: return null
    var first = current
    var last = current
    while (first > 0 && getMediaItemAt(first - 1).workKey == key) first--
    while (last < mediaItemCount - 1 && getMediaItemAt(last + 1).workKey == key) last++
    return first..last
}

/** Whether what is current is an episode or a book. */
val Player.onSpoken: Boolean get() = currentMediaItem?.isSpoken == true

/** Where playback is, counted over the whole book. For music and episodes that is the place in the track. */
fun Player.wholePositionMillis(): Long {
    val item = currentMediaItem ?: return 0
    return (item.startOffsetSeconds * 1000).toLong() + currentPosition.coerceAtLeast(0)
}

/** The length of the whole book or episode, or of the track; 0 when not known. */
fun Player.wholeDurationMillis(): Long {
    val whole = currentMediaItem?.wholeDurationSeconds ?: 0.0
    if (whole > 0) return (whole * 1000).toLong()
    return duration.takeIf { it != C.TIME_UNSET && it > 0 } ?: 0
}

/**
 * Goes to [wholeMillis] of the whole book, in whichever file that is. For an episode or a track it is
 * a plain seek.
 */
fun Player.seekWhole(wholeMillis: Long) {
    val files = work() ?: return seekTo(wholeMillis.coerceAtLeast(0))
    val place = BookMath.locate(files.map { getMediaItemAt(it).startOffsetSeconds }, wholeMillis / 1000.0)
    val index = files.first + place.file
    if (index == currentMediaItemIndex) seekTo(place.positionMillis) else seekTo(index, place.positionMillis)
}

/** [deltaMillis] back (negative) or forward in an episode or a book, across its files. Past the end is the end. */
fun Player.skipBy(deltaMillis: Long) {
    val target = (wholePositionMillis() + deltaMillis).coerceAtLeast(0)
    val length = wholeDurationMillis()
    seekWhole(if (length > 0) target.coerceAtMost(length) else target)
}

/**
 * The player as the media session shows it to the notification, the lock screen, headsets and cars.
 * For music it is the player itself. While an episode or a book is current, "previous" and "next" mean
 * ten seconds back and thirty seconds forward, which is what those two buttons are wanted for when
 * listening to speech; they are on offer also when the queue has no other entry. Shuffle stays off: the
 * files of a book have one order.
 *
 * Nothing else changes: the book still runs from one file into the next by itself.
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class SpokenSessionPlayer(player: Player) : androidx.media3.common.ForwardingPlayer(player) {
    private val spoken: Boolean get() = wrappedPlayer.onSpoken

    override fun getAvailableCommands(): Player.Commands {
        val commands = super.getAvailableCommands()
        if (!spoken || !commands.contains(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)) return commands
        return commands.buildUpon().addAll(*SKIPS).build()
    }

    override fun isCommandAvailable(command: Int): Boolean =
        if (spoken && command in SKIPS) super.isCommandAvailable(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM) else super.isCommandAvailable(command)

    override fun seekToNext() = if (spoken) wrappedPlayer.skipBy(Skip.FORWARD_MILLIS) else super.seekToNext()

    override fun seekToNextMediaItem() = if (spoken) wrappedPlayer.skipBy(Skip.FORWARD_MILLIS) else super.seekToNextMediaItem()

    override fun seekToPrevious() = if (spoken) wrappedPlayer.skipBy(-Skip.BACK_MILLIS) else super.seekToPrevious()

    override fun seekToPreviousMediaItem() = if (spoken) wrappedPlayer.skipBy(-Skip.BACK_MILLIS) else super.seekToPreviousMediaItem()

    override fun seekBack() = if (spoken) wrappedPlayer.skipBy(-Skip.BACK_MILLIS) else super.seekBack()

    override fun seekForward() = if (spoken) wrappedPlayer.skipBy(Skip.FORWARD_MILLIS) else super.seekForward()

    override fun hasNextMediaItem(): Boolean = spoken || super.hasNextMediaItem()

    override fun hasPreviousMediaItem(): Boolean = spoken || super.hasPreviousMediaItem()

    override fun setShuffleModeEnabled(shuffleModeEnabled: Boolean) = super.setShuffleModeEnabled(shuffleModeEnabled && !spoken)

    private companion object {
        val SKIPS = intArrayOf(
            Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_PREVIOUS,
            Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
        )
    }
}

/**
 * Starts an episode or a book: [entries] replace the queue, and playback begins at [startAtSeconds] of
 * the whole, in whichever file that is. Shuffle and repeat are switched off, since neither means
 * anything for the files of one book.
 */
fun Player.playSpoken(entries: List<QueueTrack>, startAtSeconds: Double) {
    if (entries.isEmpty()) return
    val place = BookMath.locate(entries.map { it.startOffsetSeconds }, startAtSeconds)
    shuffleModeEnabled = false
    repeatMode = Player.REPEAT_MODE_OFF
    setMediaItems(entries.map { it.toMediaItem() }, place.file, place.positionMillis)
    prepare()
    play()
}
