package com.memo.app.platform

import android.app.KeyguardManager
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.memo.core.platform.BiometricOutcome
import com.memo.core.platform.PublicPoint
import com.memo.core.platform.STORE_KEY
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
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val LONGEST_WAIT = 10_000L
private const val SHORT_WAIT = 100L

/** The phone's real Keystore: Robolectric has none, so nothing else tries these. */
@RunWith(AndroidJUnit4::class)
class KeystoreTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val folder: File = context.noBackupFilesDir.resolve("secrets-test")
    private val deviceKey = KeystoreDeviceKey()
    private val keyguard = context.getSystemService(KeyguardManager::class.java)
    private val secrets = KeystoreSecrets(folder) { keyguard.isDeviceLocked }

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

        assertContentEquals(secret, KeystoreSecrets(folder) { false }.read("session"))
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
        SecretsKey.ALWAYS.erase()

        assertNull(secrets.read("session"))
    }

    /** A lost phone lies locked: it can still hear that it was removed, and nobody can read its memos. */
    @Test
    fun onALockedPhoneOnlyTheSignInWorks() {
        val point = deviceKey.create()
        val message = "a request".encodeToByteArray()
        secrets.write("sign-in", byteArrayOf(1))
        secrets.write(STORE_KEY, byteArrayOf(2))
        lockedPhone {
            assertTrue(verifies(point, message, deviceKey.sign(message)))
            assertContentEquals(byteArrayOf(1), secrets.read("sign-in"))
            assertFailsWith<IllegalStateException> { secrets.read(STORE_KEY) }
            // Android itself refuses too, from version 15 on, whatever the app believes.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                assertNull(KeystoreSecrets(folder) { false }.read(STORE_KEY))
            }
        }
        assertContentEquals(byteArrayOf(2), secrets.read(STORE_KEY))
    }

    /** Gives the phone a PIN, locks it, and opens it again afterwards. */
    private fun lockedPhone(act: () -> Unit) {
        shell("locksettings set-pin 1234")
        try {
            shell("input keyevent KEYCODE_SLEEP")
            waitUntil { keyguard.isDeviceLocked }
            act()
        } finally {
            shell("input keyevent KEYCODE_WAKEUP")
            shell("wm dismiss-keyguard")
            shell("input text 1234")
            shell("input keyevent KEYCODE_ENTER")
            shell("locksettings clear --old 1234")
        }
        waitUntil { !keyguard.isDeviceLocked }
    }

    private fun shell(command: String) =
        InstrumentationRegistry
            .getInstrumentation()
            .uiAutomation
            .executeShellCommand(command)
            .let { ParcelFileDescriptor.AutoCloseInputStream(it).use { said -> said.readBytes() } }

    private fun waitUntil(met: () -> Boolean) {
        val end = SystemClock.uptimeMillis() + LONGEST_WAIT
        while (!met() && SystemClock.uptimeMillis() < end) SystemClock.sleep(SHORT_WAIT)
        assertTrue(met())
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
