package io.github.oxygengs.kimahub.core.auth

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Encrypts small secrets with a key that cannot be read out. */
interface SecretBox {
    @Throws(GeneralSecurityException::class)
    fun seal(plain: ByteArray): ByteArray

    @Throws(GeneralSecurityException::class)
    fun open(sealed: ByteArray): ByteArray

    /** Throws the key away: whatever was sealed with it is gone for good. */
    fun destroy()
}

/**
 * AES-256-GCM with a key that lives in the Android Keystore (in secure hardware where the phone has it)
 * and never leaves it. Used directly, without the retired EncryptedSharedPreferences wrapper.
 * Layout of a sealed value: one byte for the length of the nonce, the nonce, the ciphertext with its tag.
 */
class KeystoreSecretBox(private val alias: String = "kimahub.credentials.v1") : SecretBox {
    private val keystore: KeyStore by lazy { KeyStore.getInstance(PROVIDER).apply { load(null) } }

    @Synchronized
    private fun key(): SecretKey {
        (keystore.getKey(alias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER)
        generator.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }

    override fun seal(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val nonce = cipher.iv
        return byteArrayOf(nonce.size.toByte()) + nonce + cipher.doFinal(plain)
    }

    override fun open(sealed: ByteArray): ByteArray {
        if (sealed.isEmpty()) throw GeneralSecurityException("Empty value")
        val nonceSize = sealed[0].toInt()
        if (nonceSize !in 12..16 || sealed.size < 1 + nonceSize + TAG_BITS / 8) throw GeneralSecurityException("Not a sealed value")
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(TAG_BITS, sealed, 1, nonceSize))
        return cipher.doFinal(sealed, 1 + nonceSize, sealed.size - 1 - nonceSize)
    }

    @Synchronized
    override fun destroy() {
        runCatching { keystore.deleteEntry(alias) }
    }

    private companion object {
        const val PROVIDER = "AndroidKeyStore"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val TAG_BITS = 128
    }
}
