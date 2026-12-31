package com.memo.core.platform

/** A P-256 public key: its point's coordinates, 32 bytes each. */
class PublicPoint(
    val x: ByteArray,
    val y: ByteArray,
)

/** The device key is gone or will never sign again. Only for a phone that is sure of it: the sign-in ends with the key. */
class DeviceKeyGone(
    cause: Throwable? = null,
) : Exception("The device key is gone", cause)

/**
 * The device key (ADR-0089): a P-256 key the phone makes in its secure hardware and never gives out. Every call to the
 * server is signed with it, so a copied token is useless elsewhere.
 */
interface DeviceKey {
    /** Makes a new key in place of the old one. */
    fun create(): PublicPoint

    /**
     * The key's public half, or null when there is none (a new installation, or it was erased). An exception when the phone
     * cannot tell now, never null: null ends the sign-in.
     */
    fun current(): PublicPoint?

    /**
     * ECDSA with SHA-256 over [message], in the DER form both platforms give. [DeviceKeyGone] when the key will never sign
     * again; any other exception counts as a refusal for the moment.
     */
    fun sign(message: ByteArray): ByteArray

    fun erase()
}

/** What came of asking for a face or a fingerprint. */
enum class BiometricOutcome {
    SIGNED,

    /** The person closed the prompt. */
    CANCELLED,

    /** Too many tries, or the reader does not work: the six-digit code is offered. */
    FAILED,

    /** The faces or fingers on the phone changed, so the key is gone: it has to be turned on again. */
    KEY_GONE,
}

/** The biometric key (ADR-0090): the phone signs with it only straight after a face or fingerprint check. */
interface BiometricKey {
    /** Whether the phone has a strong face or fingerprint check, set up and ready. */
    fun available(): Boolean

    /** Makes a new key in place of the old one; null when the phone made none. */
    fun create(): PublicPoint?

    /** Shows the platform's prompt, signs [message] and calls [done] once, with the DER signature when it was signed. */
    fun sign(
        message: ByteArray,
        done: (BiometricOutcome, ByteArray?) -> Unit,
    )

    fun erase()
}

/** AES-256-GCM from the platform's own cryptography (javax.crypto on Android, CryptoKit on iOS). */
interface Sealer {
    /** [plain] encrypted, with its 16-byte tag at the end. */
    fun seal(
        key: ByteArray,
        nonce: ByteArray,
        plain: ByteArray,
        context: ByteArray,
    ): ByteArray

    /** The plain bytes, or null when the key, the nonce, the context or a byte is not the one that sealed it. */
    fun open(
        key: ByteArray,
        nonce: ByteArray,
        sealed: ByteArray,
        context: ByteArray,
    ): ByteArray?
}

/**
 * Small secrets, kept under a key in the phone's secure hardware and left out of every backup.
 *
 * [STORE_KEY] opens the saved memos and is given only while the phone is unlocked. The others also work while it is
 * locked: a phone that was removed has to be able to hear so from its server, and a lost phone lies locked.
 */
interface SecretStore {
    /**
     * Null when there is none, or its key is gone. For [STORE_KEY] on a locked phone an exception, never null: after null
     * a new one is made.
     */
    fun read(name: String): ByteArray?

    fun write(
        name: String,
        value: ByteArray,
    )

    fun eraseAll()
}

/** The name in [SecretStore] of the key to the saved memos. */
const val STORE_KEY = "store-key"

/** What each platform gives the core. */
class PlatformParts(
    val deviceKey: DeviceKey,
    val biometricKey: BiometricKey,
    val sealer: Sealer,
    val secrets: SecretStore,
    /** The app's own folder for saved memos, left out of backups. */
    val savedFolder: String,
)
