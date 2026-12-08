package io.github.oxygengs.kimahub.work

import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.offline.Downloader
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineCovers
import io.github.oxygengs.kimahub.core.offline.OfflineSync
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.session.SessionRepository

/**
 * What the background work needs of the app. The system makes a worker by itself, with nothing but a
 * context, so a worker reaches for the app's objects through this instead of being handed them.
 */
@EntryPoint
@InstallIn(SingletonComponent::class)
interface WorkReach {
    fun sessions(): SessionRepository

    fun downloader(): Downloader

    fun offline(): Offline

    fun offlineSync(): OfflineSync

    fun covers(): OfflineCovers

    fun outbox(): Outbox

    fun likes(): Likes

    fun work(): OfflineWork
}
