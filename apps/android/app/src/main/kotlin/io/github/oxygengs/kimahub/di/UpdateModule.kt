package io.github.oxygengs.kimahub.di

import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.core.net.ClientIdentity
import io.github.oxygengs.kimahub.core.updates.ReleaseFeed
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
}
