package io.github.oxygengs.kimahub.core.offline

/**
 * How [Offline] says "there is something to download" without knowing who downloads. The app sets
 * [onKick] once at start, to schedule the background work that runs [Downloader]; until then, and in
 * tests, a kick does nothing, and nothing is lost by that: what is to be fetched is in the database,
 * and the work finds it whenever it runs next.
 */
class DownloadKicks {
    @Volatile
    var onKick: () -> Unit = {}

    fun kick() = onKick()
}
