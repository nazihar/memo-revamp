package com.memo.core

import com.memo.core.connect.DpopProofs
import com.memo.core.connect.ServerClock
import com.memo.core.platform.DeviceKey
import com.memo.core.platform.PublicPoint
import com.memo.core.platform.Sealer
import com.memo.core.platform.derToRaw
import com.memo.core.saved.Vault
import okio.FileSystem
import okio.Path.Companion.toOkioPath
import java.math.BigInteger
import java.nio.file.Files
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.measureTime

private const val COORDINATE = 32

private class RealDeviceKey : DeviceKey {
    val pair: KeyPair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()

    override fun create() = current()

    override fun current(): PublicPoint =
        (pair.public as ECPublicKey).w.let { PublicPoint(it.affineX.toCoordinate(), it.affineY.toCoordinate()) }

    override fun sign(message: ByteArray): ByteArray =
        Signature.getInstance("SHA256withECDSA").run {
            initSign(pair.private)
            update(message)
            sign()
        }

    override fun erase() = Unit

    private fun BigInteger.toCoordinate() =
        toByteArray().dropWhile { it == 0.toByte() }.toByteArray().let { ByteArray(COORDINATE - it.size) + it }
}

private object RealSealer : Sealer {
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
    ) = Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        updateAAD(context)
    }
}

/** The signatures and the encrypted files with the cryptography Android has. */
class RealKeysTest {
    @Test
    fun aProofIsAValidJwsOfThisKey() {
        val key = RealDeviceKey()
        val proofs = DpopProofs(key, ServerClock(FakeClock()))
        // A number that begins with a zero byte is one signature in 128, so many are tried.
        repeat(600) {
            val (head, body, signature) = proofs.proof("GET", "$ORIGIN/api/v1/me", "token").split('.')
            val raw = Base64.getUrlDecoder().decode(signature)
            assertEquals(2 * COORDINATE, raw.size)
            val valid =
                Signature.getInstance("SHA256withECDSAinP1363Format").run {
                    initVerify(key.pair.public)
                    update("$head.$body".encodeToByteArray())
                    verify(raw)
                }
            assertTrue(valid)
        }
    }

    @Test
    fun shortNumbersArePaddedOnTheLeft() {
        val raw = derToRaw(byteArrayOf(0x30, 7, 2, 1, 5, 2, 2, 0, 0x81.toByte()))
        assertEquals(5, raw[COORDINATE - 1])
        assertEquals(0x81.toByte(), raw[2 * COORDINATE - 1])
        assertEquals(2, raw.count { it != 0.toByte() })
    }

    /** ADR-0092's measurement: a 50 MB document sealed, read whole, and one page's worth from its middle. */
    @Test
    fun aLargeDocumentIsQuickEnough() {
        val folder = Files.createTempDirectory("vault").toOkioPath()
        val vault = Vault(FileSystem.SYSTEM, folder, RealSealer, FakeSecrets())
        val plain = Random(1).nextBytes(50 * 1024 * 1024)
        val sealing = measureTime { vault.write("large", plain) }
        val opening = measureTime { assertContentEquals(plain, vault.read("large")) }
        val piece = ByteArray(300_000)
        val reading = measureTime { vault.open("large")?.use { it.read(30_000_000, piece, piece.size) } }
        assertContentEquals(plain.copyOfRange(30_000_000, 30_300_000), piece)
        println("50 MB: sealed in $sealing, opened in $opening, 300 kB from the middle in $reading")
        vault.eraseAll()
        // Generous: it says the way of doing it is right, not how fast this machine is.
        assertTrue(sealing.inWholeSeconds < 20 && opening.inWholeSeconds < 20, "$sealing, $opening")
    }
}
