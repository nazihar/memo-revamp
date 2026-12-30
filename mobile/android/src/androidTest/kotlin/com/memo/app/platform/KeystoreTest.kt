package com.memo.app.platform

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.memo.core.platform.BiometricOutcome
import com.memo.core.platform.PublicPoint
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The phone's real Keystore: Robolectric has none, so nothing else tries these. */
@RunWith(AndroidJUnit4::class)
class KeystoreTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val folder: File = context.noBackupFilesDir.resolve("secrets-test")
    private val deviceKey = KeystoreDeviceKey()
    private val secrets = KeystoreSecrets(folder)

    @Before
    @After
    fun clean() {
        deviceKey.erase()
        secrets.eraseAll()
    }

    @Test
    fun theServerCanCheckWhatTheDeviceKeySigned() {
        val point = deviceKey.create()
        val message = "a request".encodeToByteArray()

        assertTrue(verifies(point, message, deviceKey.sign(message)))
        assertFalse(verifies(point, "another request".encodeToByteArray(), deviceKey.sign(message)))
        val kept = assertNotNull(KeystoreDeviceKey().current())
        assertContentEquals(point.x, kept.x)
        assertContentEquals(point.y, kept.y)
    }

    /** As when the person turned the screen lock off: the phone dropped the key, and the code is asked for instead. */
    @Test
    fun aBiometricKeyThatIsGoneIsSaidToBeGone() {
        val key = KeystoreBiometricKey(context, CurrentActivity())
        key.erase()
        var said: BiometricOutcome? = null
        key.sign("a challenge".encodeToByteArray()) { outcome, _ -> said = outcome }

        assertEquals(BiometricOutcome.KEY_GONE, said)
    }

    @Test
    fun anErasedDeviceKeyIsGone() {
        deviceKey.create()
        deviceKey.erase()

        assertNull(deviceKey.current())
    }

    @Test
    fun theDeviceKeyCannotBeTakenOut() {
        deviceKey.create()

        assertNull(keystore().getKey("device", null).encoded)
    }

    @Test
    fun aSecretComesBackAndIsNotReadableOnDisk() {
        val secret = "the renewal token".encodeToByteArray()
        secrets.write("session", secret)

        assertContentEquals(secret, KeystoreSecrets(folder).read("session"))
        assertFalse(
            folder
                .resolve("session")
                .readBytes()
                .decodeToString()
                .contains("renewal"),
        )
        secrets.write("session", "a newer one".encodeToByteArray())
        assertEquals("a newer one", secrets.read("session")?.decodeToString())
    }

    @Test
    fun aSecretPutUnderAnotherNameIsRefused() {
        secrets.write("session", byteArrayOf(1, 2, 3))
        folder.resolve("session").copyTo(folder.resolve("other"))

        assertNull(secrets.read("other"))
    }

    @Test
    fun withoutItsKeyASecretIsGone() {
        secrets.write("session", byteArrayOf(1, 2, 3))
        KeystoreSecretsKey.erase()

        assertNull(secrets.read("session"))
    }

    @Test
    fun aPhoneWithoutAFingerOrFaceOffersNone() {
        assertFalse(KeystoreBiometricKey(context, CurrentActivity()).available())
    }

    private fun verifies(
        point: PublicPoint,
        message: ByteArray,
        signature: ByteArray,
    ): Boolean {
        val curve = AlgorithmParameters.getInstance("EC").apply { init(ECGenParameterSpec("secp256r1")) }
        val key =
            KeyFactory.getInstance("EC").generatePublic(
                ECPublicKeySpec(
                    ECPoint(BigInteger(1, point.x), BigInteger(1, point.y)),
                    curve.getParameterSpec(ECParameterSpec::class.java),
                ),
            )
        return Signature.getInstance(ECDSA).run {
            initVerify(key)
            update(message)
            verify(signature)
        }
    }
}
