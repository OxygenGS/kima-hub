package io.github.oxygengs.kimahub.core.auth

import io.github.oxygengs.kimahub.core.contract.KimaJson
import java.io.File
import java.io.IOException

/**
 * The one place the device's key is written: a single file, sealed by a [SecretBox]. A file that cannot
 * be opened (a restored backup, a wiped Keystore) is treated as "not linked" and removed.
 */
class CredentialStore(private val file: File, private val box: SecretBox) {
    private var cached: Vault? = null

    @Synchronized
    fun read(): Vault {
        cached?.let { return it }
        val vault = try {
            if (file.exists()) KimaJson.decodeFromString(Vault.serializer(), box.open(file.readBytes()).decodeToString()) else Vault()
        } catch (_: Exception) {
            file.delete()
            Vault()
        }
        cached = vault
        return vault
    }

    @Synchronized
    @Throws(IOException::class)
    fun write(vault: Vault) {
        if (vault == Vault()) {
            file.delete()
            cached = vault
            return
        }
        val sealed = try {
            box.seal(KimaJson.encodeToString(Vault.serializer(), vault).encodeToByteArray())
        } catch (error: Exception) {
            throw IOException("The key could not be stored safely", error)
        }
        // Written beside the file and moved into place, so a crash never leaves half a file.
        val temporary = File(file.parentFile, file.name + ".new")
        file.parentFile?.mkdirs()
        temporary.writeBytes(sealed)
        if (!temporary.renameTo(file)) {
            file.delete()
            if (!temporary.renameTo(file)) throw IOException("The key file could not be replaced")
        }
        cached = vault
    }

    @Synchronized
    fun update(change: (Vault) -> Vault): Vault = change(read()).also(::write)
}
