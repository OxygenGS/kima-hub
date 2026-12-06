package io.github.oxygengs.kimahub.core.auth

import io.github.oxygengs.kimahub.core.model.Account
import java.io.File
import java.security.GeneralSecurityException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** The same cipher as the Keystore box, with a key held in memory: the Android Keystore exists only on a device. */
class MemorySecretBox : SecretBox {
    private var key: SecretKey = newKey()
    private fun newKey() = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

    override fun seal(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key) }
        return byteArrayOf(cipher.iv.size.toByte()) + cipher.iv + cipher.doFinal(plain)
    }

    override fun open(sealed: ByteArray): ByteArray {
        if (sealed.isEmpty()) throw GeneralSecurityException("Empty value")
        val nonce = sealed[0].toInt()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed, 1, nonce)) }
        return cipher.doFinal(sealed, 1 + nonce, sealed.size - 1 - nonce)
    }

    override fun destroy() {
        key = newKey()
    }
}

class CredentialStoreTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val credentials = Credentials(
        server = "https://music.example.org",
        apiKey = "kima-secret-key-0123456789",
        apiKeyId = "key-1",
        userId = "user-1",
        username = "roy",
        deviceName = "Test phone",
    )

    private fun file() = File(folder.root, "private/link.bin")

    @Test
    fun `what is stored reads back, also after a restart`() {
        val box = MemorySecretBox()
        val vault = Vault(credentials, Account(userId = "user-1", username = "roy", isAdmin = true))
        CredentialStore(file(), box).write(vault)
        assertEquals(vault, CredentialStore(file(), box).read())
    }

    @Test
    fun `the key is not readable in the file`() {
        CredentialStore(file(), MemorySecretBox()).write(Vault(credentials))
        val raw = file().readBytes().toString(Charsets.ISO_8859_1)
        assertFalse(raw.contains("kima-secret-key"))
        assertFalse(raw.contains("music.example.org"))
        assertFalse(raw.contains("roy"))
    }

    @Test
    fun `a file that cannot be opened means not linked, and is removed`() {
        CredentialStore(file(), MemorySecretBox()).write(Vault(credentials))
        // Another key: a backup restored on another phone, or a Keystore that was wiped.
        assertEquals(Vault(), CredentialStore(file(), MemorySecretBox()).read())
        assertFalse(file().exists())

        file().writeBytes(byteArrayOf(1, 2, 3))
        assertEquals(Vault(), CredentialStore(file(), MemorySecretBox()).read())
        assertFalse(file().exists())
    }

    @Test
    fun `nothing to keep means no file`() {
        val store = CredentialStore(file(), MemorySecretBox())
        store.write(Vault(credentials))
        assertTrue(file().exists())
        store.update { Vault() }
        assertFalse(file().exists())
        assertEquals(Vault(), store.read())
    }

    @Test
    fun `a write replaces the file whole`() {
        val box = MemorySecretBox()
        val store = CredentialStore(file(), box)
        store.write(Vault(credentials))
        store.update { it.copy(pendingRevocations = listOf(PendingRevocation("https://old.example.org", null, "old-key"))) }
        assertEquals(listOf("link.bin"), file().parentFile!!.list()!!.toList())
        assertEquals("old-key", CredentialStore(file(), box).read().pendingRevocations.single().apiKey)
    }

    @Test
    fun `a key does not show up when the link is printed`() {
        assertFalse(credentials.toString().contains("kima-secret-key"))
        assertFalse(PendingRevocation("https://a.example", null, "kima-secret-key").toString().contains("kima-secret-key"))
        assertFalse(Vault(credentials).toString().contains("kima-secret-key"))
    }
}
