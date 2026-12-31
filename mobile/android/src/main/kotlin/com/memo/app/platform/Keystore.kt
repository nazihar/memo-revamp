package com.memo.app.platform

import android.os.Build
import android.security.KeyStoreException
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import androidx.annotation.RequiresApi
import com.memo.core.platform.DeviceKey
import com.memo.core.platform.DeviceKeyGone
import com.memo.core.platform.PublicPoint
import java.math.BigInteger
import java.security.GeneralSecurityException
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.UnrecoverableKeyException
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec

internal const val KEYSTORE = "AndroidKeyStore"
internal const val ECDSA = "SHA256withECDSA"
private const val COORDINATE = 32

internal fun keystore(): KeyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }

/** Makes a P-256 key pair that never leaves the phone's secure hardware: its own chip where there is one. */
internal fun makeSigningKey(
    alias: String,
    rules: KeyGenParameterSpec.Builder.() -> Unit,
): PublicPoint {
    fun generate(ownChip: Boolean): PublicPoint {
        val spec =
            KeyGenParameterSpec
                .Builder(alias, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setIsStrongBoxBacked(ownChip)
                .apply(rules)
                .build()
        val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, KEYSTORE)
        generator.initialize(spec)
        return (generator.generateKeyPair().public as ECPublicKey).toPoint()
    }
    return try {
        generate(ownChip = true)
    } catch (_: StrongBoxUnavailableException) {
        generate(ownChip = false)
    }
}

internal fun publicPoint(alias: String): PublicPoint? = (keystore().getCertificate(alias)?.publicKey as? ECPublicKey)?.toPoint()

/** Without the key, dropped with the phone's screen lock for example, the same exception as for one that no longer works. */
internal fun signatureWith(alias: String): Signature {
    val key = keystore().getKey(alias, null) as? PrivateKey ?: throw UnrecoverableKeyException("No key $alias")
    return Signature.getInstance(ECDSA).apply { initSign(key) }
}

private fun ECPublicKey.toPoint() = PublicPoint(w.affineX.toCoordinate(), w.affineY.toCoordinate())

/** Always 32 bytes: `BigInteger` drops leading zeros, and adds one before a high bit. */
internal fun BigInteger.toCoordinate(): ByteArray {
    val bytes = toByteArray().dropWhile { it == 0.toByte() }.toByteArray()
    return ByteArray(COORDINATE - bytes.size) + bytes
}

/** Only what the Keystore says about the key itself: a chip that is busy or a system that fails is over in a moment. */
internal fun Throwable.saysKeyIsGone(): Boolean =
    generateSequence(this) { it.cause }.any {
        it is KeyPermanentlyInvalidatedException ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && it is KeyStoreException && it.numericErrorCode in KEY_LOST)
    }

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private val KEY_LOST = setOf(KeyStoreException.ERROR_KEY_CORRUPTED, KeyStoreException.ERROR_KEY_DOES_NOT_EXIST)

/**
 * The device key in the Android Keystore. It signs without asking, because every call to the server needs it, and also
 * while the phone is locked: a lost phone has to hear from its server that it was removed.
 */
class KeystoreDeviceKey : DeviceKey {
    override fun create(): PublicPoint = makeSigningKey(ALIAS) {}

    /** The Keystore gives no certificate also when it does not answer; asked for the key itself, it says which it is. */
    override fun current(): PublicPoint? =
        publicPoint(ALIAS) ?: keystore().getKey(ALIAS, null)?.let { error("The Keystore does not answer") }

    override fun sign(message: ByteArray): ByteArray =
        try {
            signatureWith(ALIAS).run {
                update(message)
                sign()
            }
        } catch (e: GeneralSecurityException) {
            throw if (e.saysKeyIsGone()) DeviceKeyGone(e) else e
        }

    override fun erase() = keystore().deleteEntry(ALIAS)

    private companion object {
        const val ALIAS = "device"
    }
}

/**
 * The key works only while the phone is unlocked. Before Android 15 this also shut out phones opened with a weaker face
 * check, so there it is left off.
 */
internal fun KeyGenParameterSpec.Builder.onlyWhileUnlocked() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) setUnlockedDeviceRequired(true)
}
