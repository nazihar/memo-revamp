package com.memo.core.platform

import kotlinx.cinterop.BetaInteropApi
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.allocArrayOf
import kotlinx.cinterop.memScoped
import kotlinx.cinterop.usePinned
import platform.Foundation.NSData
import platform.Foundation.create
import platform.posix.memcpy

/** A public key as Swift has it: `SecKeyCopyExternalRepresentation`'s 65 bytes, 0x04 then x then y. */
private const val POINT_SIZE = 65
private const val COORDINATE = 32

/**
 * [DeviceKey] in Swift's types, for the Secure Enclave. An answer without a value means that the key is certainly gone, and
 * ends the sign-in; when the phone cannot tell now, the answer is refused.
 */
interface AppleDeviceKey {
    fun create(): NSData

    /** The public half. */
    fun current(): AppleSecret

    /** The signature. */
    fun sign(message: NSData): AppleSecret

    fun erase()
}

/** [BiometricKey] in Swift's types. */
interface AppleBiometricKey {
    fun available(): Boolean

    /** Null when the phone made no key. */
    fun create(): NSData?

    fun sign(
        message: NSData,
        done: (BiometricOutcome, NSData?) -> Unit,
    )

    fun erase()
}

/** [Sealer] in Swift's types: CryptoKit's `AES.GCM`, the ciphertext followed by its tag. */
interface AppleSealer {
    fun seal(
        key: NSData,
        nonce: NSData,
        plain: NSData,
        context: NSData,
    ): NSData

    fun open(
        key: NSData,
        nonce: NSData,
        sealed: NSData,
        context: NSData,
    ): NSData?
}

/** What the Keychain or the Secure Enclave answered. [refused] is not the same as none: it does not give it now. */
class AppleSecret(
    val value: NSData?,
    val refused: Boolean,
)

/** [SecretStore] in Swift's types: the Keychain, for this device only. */
interface AppleSecrets {
    fun read(name: String): AppleSecret

    /** Whether it was kept. */
    fun write(
        name: String,
        value: NSData,
    ): Boolean

    fun eraseAll()
}

/** The four parts the iOS app writes in Swift, as the core takes them. */
fun appleParts(
    deviceKey: AppleDeviceKey,
    biometricKey: AppleBiometricKey,
    sealer: AppleSealer,
    secrets: AppleSecrets,
    savedFolder: String,
): PlatformParts =
    PlatformParts(
        deviceKey = DeviceKeyFromSwift(deviceKey),
        biometricKey = BiometricKeyFromSwift(biometricKey),
        sealer = SealerFromSwift(sealer),
        secrets = SecretsFromSwift(secrets),
        savedFolder = savedFolder,
    )

private class DeviceKeyFromSwift(
    private val swift: AppleDeviceKey,
) : DeviceKey {
    override fun create() = swift.create().toPoint()

    override fun current() = swift.current().given()?.toPoint()

    override fun sign(message: ByteArray) = (swift.sign(message.toNSData()).given() ?: throw DeviceKeyGone()).toByteArray()

    override fun erase() = swift.erase()
}

private fun AppleSecret.given(): NSData? {
    check(!refused) { "The device key is refused now" }
    return value
}

private class BiometricKeyFromSwift(
    private val swift: AppleBiometricKey,
) : BiometricKey {
    override fun available() = swift.available()

    override fun create() = swift.create()?.toPoint()

    override fun sign(
        message: ByteArray,
        done: (BiometricOutcome, ByteArray?) -> Unit,
    ) = swift.sign(message.toNSData()) { outcome, signature -> done(outcome, signature?.toByteArray()) }

    override fun erase() = swift.erase()
}

private class SealerFromSwift(
    private val swift: AppleSealer,
) : Sealer {
    override fun seal(
        key: ByteArray,
        nonce: ByteArray,
        plain: ByteArray,
        context: ByteArray,
    ) = swift.seal(key.toNSData(), nonce.toNSData(), plain.toNSData(), context.toNSData()).toByteArray()

    override fun open(
        key: ByteArray,
        nonce: ByteArray,
        sealed: ByteArray,
        context: ByteArray,
    ) = swift.open(key.toNSData(), nonce.toNSData(), sealed.toNSData(), context.toNSData())?.toByteArray()
}

private class SecretsFromSwift(
    private val swift: AppleSecrets,
) : SecretStore {
    override fun read(name: String): ByteArray? {
        val secret = swift.read(name)
        check(!secret.refused) { "The Keychain did not give $name: the phone is locked" }
        return secret.value?.toByteArray()
    }

    override fun write(
        name: String,
        value: ByteArray,
    ) = check(swift.write(name, value.toNSData())) { "The Keychain did not keep $name" }

    override fun eraseAll() = swift.eraseAll()
}

private fun NSData.toPoint(): PublicPoint {
    val bytes = toByteArray()
    require(bytes.size == POINT_SIZE) { "Not a P-256 public key: ${bytes.size} bytes" }
    return PublicPoint(bytes.copyOfRange(1, 1 + COORDINATE), bytes.copyOfRange(1 + COORDINATE, POINT_SIZE))
}

@OptIn(ExperimentalForeignApi::class, BetaInteropApi::class)
fun ByteArray.toNSData(): NSData = memScoped { NSData.create(bytes = allocArrayOf(this@toNSData), length = this@toNSData.size.toULong()) }

@OptIn(ExperimentalForeignApi::class)
fun NSData.toByteArray(): ByteArray {
    val target = ByteArray(length.toInt())
    if (target.isNotEmpty()) target.usePinned { memcpy(it.addressOf(0), bytes, length) }
    return target
}
