package io.github.oxygengs.kimahub.core.di

import android.content.Context
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.KeystoreSecretBox
import java.io.File
import javax.inject.Singleton

/**
 * Where the device's key is kept. A module of its own because it is the one thing that needs a real
 * device: a test of the whole app replaces this and nothing else.
 */
@Module
@InstallIn(SingletonComponent::class)
object KeyStorageModule {
    /** In the folder Android never backs up or transfers, sealed by a key in the Keystore. */
    @Provides
    @Singleton
    fun credentialStore(@ApplicationContext context: Context) =
        CredentialStore(File(context.noBackupFilesDir, "link.bin"), KeystoreSecretBox())
}
