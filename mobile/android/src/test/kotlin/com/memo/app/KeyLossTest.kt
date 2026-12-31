package com.memo.app

import android.security.KeyStoreException
import android.security.keystore.KeyPermanentlyInvalidatedException
import com.memo.app.platform.saysKeyIsGone
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.security.InvalidKeyException
import java.security.SignatureException
import java.security.UnrecoverableKeyException
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The Keystore's own answers, by their numbers in Android's `ResponseCode` and `ErrorCode`. */
private const val LOCKED = 2
private const val SYSTEM_ERROR = 4
private const val KEY_NOT_FOUND = 7
private const val VALUE_CORRUPTED = 8
private const val CHIP_BUSY = -29

@RunWith(RobolectricTestRunner::class)
class KeyLossTest {
    /** Only Android makes these. */
    private fun answer(code: Int) =
        KeyStoreException::class.java.getConstructor(Int::class.java, String::class.java).newInstance(code, "from the Keystore")

    @Test
    fun aLostKeyIsToldApart() {
        assertTrue(KeyPermanentlyInvalidatedException().saysKeyIsGone())
        assertTrue(InvalidKeyException(answer(KEY_NOT_FOUND)).saysKeyIsGone())
        assertTrue(UnrecoverableKeyException().initCause(answer(VALUE_CORRUPTED)).saysKeyIsGone())
    }

    @Test
    fun aKeyRefusedForAMomentIsNotLost() {
        for (code in listOf(LOCKED, SYSTEM_ERROR, CHIP_BUSY)) assertFalse(SignatureException(answer(code)).saysKeyIsGone(), "$code")
        assertFalse(UnrecoverableKeyException("no reason").saysKeyIsGone())
    }
}
