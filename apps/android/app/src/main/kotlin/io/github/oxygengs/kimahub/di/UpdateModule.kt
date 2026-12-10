package io.github.oxygengs.kimahub.di

import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.updates.ReleaseFeed
import io.github.oxygengs.kimahub.core.updates.UpdateDownload
import io.github.oxygengs.kimahub.update.AndroidPackages
import io.github.oxygengs.kimahub.update.SystemPackages
import javax.inject.Singleton

/**
 * The look for a newer version of the app asks GitHub, with a client of its own: nothing of the linked
 * server's connection is given to it, only how the app names itself (its name and version). Apart from
 * the rest so that the tests of the whole app can put a stand-in for GitHub in its place.
 */
@Module
@InstallIn(SingletonComponent::class)
object UpdateModule {
    @Provides
    @Singleton
    fun releaseFeed(identity: ClientIdentity) = ReleaseFeed(identity.userAgent)

    /** The download of a newer version, from GitHub too, and as bare. */
    @Provides
    @Singleton
    fun updateDownload(identity: ClientIdentity) = UpdateDownload(identity.userAgent)
}

/** What updating the app asks of Android; the tests of the whole app put a stand-in in its place. */
@Module
@InstallIn(SingletonComponent::class)
interface UpdatePackagesModule {
    @Binds
    fun packages(packages: SystemPackages): AndroidPackages
}
