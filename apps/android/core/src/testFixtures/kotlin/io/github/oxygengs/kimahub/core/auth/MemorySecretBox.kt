package io.github.oxygengs.kimahub.core.auth

import java.security.GeneralSecurityException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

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
