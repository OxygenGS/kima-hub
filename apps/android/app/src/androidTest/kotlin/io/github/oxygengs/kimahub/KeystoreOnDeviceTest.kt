package io.github.oxygengs.kimahub

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.oxygengs.kimahub.core.auth.CredentialStore
import io.github.oxygengs.kimahub.core.auth.Credentials
import io.github.oxygengs.kimahub.core.auth.KeystoreSecretBox
import java.io.File
import java.security.GeneralSecurityException
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith

/** The device's key in the real Android Keystore: this cannot be tried anywhere but on a device. */
@RunWith(AndroidJUnit4::class)
class KeystoreOnDeviceTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
    private val box = KeystoreSecretBox(alias = "kimahub.test.credentials")
    private val file = File(context.cacheDir, "keystore-test-link.bin")

    @After
    fun cleanUp() {
        box.destroy()
        file.delete()
    }

    @Test
    fun whatIsSealedComesBackAndIsNotReadableOnDisk() {
        val secret = "kima_a-key-that-must-not-be-readable".toByteArray()
        val sealed = box.seal(secret)
        assertArrayEquals(secret, box.open(sealed))
        assertFalse("The sealed form does not contain the secret", String(sealed, Charsets.ISO_8859_1).contains("a-key-that-must-not-be-readable"))
        assertFalse("Sealing twice gives two different results", sealed.contentEquals(box.seal(secret)))
    }

    @Test
    fun aChangedValueIsRefused() {
        val sealed = box.seal("secret".toByteArray())
        sealed[sealed.size - 1] = (sealed[sealed.size - 1].toInt() xor 1).toByte()
        assertThrows(GeneralSecurityException::class.java) { box.open(sealed) }
    }

    @Test
    fun aLinkIsStoredSealedAndGoneOnceTheKeyIsThrownAway() {
        val credentials = Credentials(server = "https://music.example.org", apiKey = "kima_the-device-key", apiKeyId = "key-1", userId = "user-1", username = "listener", deviceName = "Test device")
        val store = CredentialStore(file, box)
        store.update { it.copy(credentials = credentials) }
        assertEquals(credentials, CredentialStore(file, box).read().credentials)
        assertFalse("The key is not in the file as text", file.readText(Charsets.ISO_8859_1).contains("the-device-key"))

        // Signing out throws the Keystore key away: whatever file is left can never be opened again.
        box.destroy()
        assertNull(CredentialStore(file, KeystoreSecretBox(alias = "kimahub.test.credentials")).read().credentials)
    }
}
