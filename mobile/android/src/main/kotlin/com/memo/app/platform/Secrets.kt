package com.memo.app.platform

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import com.memo.core.platform.STORE_KEY
import com.memo.core.platform.Sealer
import com.memo.core.platform.SecretStore
import java.io.File
import java.security.GeneralSecurityException
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

private const val AES_GCM = "AES/GCM/NoPadding"
private const val TAG_BITS = 128
private const val KEY_BITS = 256
private const val NONCE_BYTES = 12

/** AES-256-GCM from the platform. */
object GcmSealer : Sealer {
    override fun seal(
        key: ByteArray,
        nonce: ByteArray,
        plain: ByteArray,
        context: ByteArray,
    ): ByteArray = cipher(Cipher.ENCRYPT_MODE, key, nonce, context).doFinal(plain)

    override fun open(
        key: ByteArray,
        nonce: ByteArray,
        sealed: ByteArray,
        context: ByteArray,
    ): ByteArray? =
        try {
            cipher(Cipher.DECRYPT_MODE, key, nonce, context).doFinal(sealed)
        } catch (_: AEADBadTagException) {
            null
        }

    private fun cipher(
        mode: Int,
        key: ByteArray,
        nonce: ByteArray,
        context: ByteArray,
    ) = Cipher.getInstance(AES_GCM).apply {
        init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, nonce))
        updateAAD(context)
    }
}

/**
 * Small secrets in files of their own, each sealed under a key in the Keystore. The one that opens the saved memos has a
 * key of its own, which works only while the phone is unlocked.
 */
class KeystoreSecrets(
    private val folder: File,
    private val isLocked: () -> Boolean,
) : SecretStore {
    private fun keyOf(name: String) = if (name == STORE_KEY) SecretsKey.UNLOCKED else SecretsKey.ALWAYS

    override fun read(name: String): ByteArray? {
        val sealed = File(folder, name).takeIf { it.exists() }?.readBytes() ?: return null
        refuseWhileLocked(name)
        return try {
            keyOf(name).get()?.let { secret ->
                Cipher.getInstance(AES_GCM).run {
                    init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(TAG_BITS, sealed, 0, NONCE_BYTES))
                    updateAAD(name.encodeToByteArray())
                    doFinal(sealed, NONCE_BYTES, sealed.size - NONCE_BYTES)
                }
            }
        } catch (_: GeneralSecurityException) {
            // The phone may have been locked just now.
            refuseWhileLocked(name)
            // The key is gone or another one: what it sealed is lost, and the person signs in again.
            null
        }
    }

    /** The Keystore's own refusal looks like a lost key: a new one would be made, and the saved memos would be lost. */
    private fun refuseWhileLocked(name: String) = check(name != STORE_KEY || !isLocked()) { "The phone is locked" }

    override fun write(
        name: String,
        value: ByteArray,
    ) {
        folder.mkdirs()
        val cipher =
            Cipher.getInstance(AES_GCM).apply {
                init(Cipher.ENCRYPT_MODE, keyOf(name).run { get() ?: create() })
                updateAAD(name.encodeToByteArray())
            }
        val part = File(folder, "$name.part")
        part.writeBytes(cipher.iv + cipher.doFinal(value))
        check(part.renameTo(File(folder, name))) { "Could not replace $name" }
    }

    override fun eraseAll() {
        SecretsKey.entries.forEach { it.erase() }
        folder.deleteRecursively()
    }
}

internal enum class SecretsKey(
    private val alias: String,
    private val rules: KeyGenParameterSpec.Builder.() -> Unit,
) {
    ALWAYS("secrets", {}),
    UNLOCKED("saved-memos", { onlyWhileUnlocked() }),
    ;

    fun get(): SecretKey? = keystore().getKey(alias, null) as SecretKey?

    fun create(): SecretKey {
        val spec =
            KeyGenParameterSpec
                .Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(KEY_BITS)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .apply(rules)
                .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE).run {
            init(spec)
            generateKey()
        }
    }

    fun erase() = keystore().deleteEntry(alias)
}
