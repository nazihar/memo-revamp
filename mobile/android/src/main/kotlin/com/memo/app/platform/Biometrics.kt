package com.memo.app.platform

import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.memo.app.R
import com.memo.core.platform.BiometricKey
import com.memo.core.platform.BiometricOutcome
import com.memo.core.platform.PublicPoint
import java.security.GeneralSecurityException
import java.security.Signature

/** The activity on screen: the prompt belongs to one. */
class CurrentActivity {
    var value: FragmentActivity? = null
}

private val PERSON_CLOSED_IT =
    setOf(BiometricPrompt.ERROR_USER_CANCELED, BiometricPrompt.ERROR_NEGATIVE_BUTTON, BiometricPrompt.ERROR_CANCELED)

/** The key that signs an approval, straight after a strong face or fingerprint check and only then (ADR-0090). */
class KeystoreBiometricKey(
    private val context: Context,
    private val activity: CurrentActivity,
) : BiometricKey {
    override fun available(): Boolean =
        BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS

    override fun create(): PublicPoint =
        makeSigningKey(ALIAS) {
            setUserAuthenticationRequired(true)
            setInvalidatedByBiometricEnrollment(true)
            // Each use asks again. Android 10 has that as its default.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
            }
        }

    override fun sign(
        message: ByteArray,
        done: (BiometricOutcome, ByteArray?) -> Unit,
    ) {
        val signature =
            try {
                signatureWith(ALIAS)
            } catch (_: KeyPermanentlyInvalidatedException) {
                return done(BiometricOutcome.KEY_GONE, null)
            } catch (_: GeneralSecurityException) {
                return done(BiometricOutcome.KEY_GONE, null)
            }
        ContextCompat.getMainExecutor(context).execute {
            val shown = activity.value
            if (shown == null) done(BiometricOutcome.CANCELLED, null) else ask(shown, signature, message, done)
        }
    }

    private fun ask(
        shown: FragmentActivity,
        signature: Signature,
        message: ByteArray,
        done: (BiometricOutcome, ByteArray?) -> Unit,
    ) {
        val answer =
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    val signed =
                        try {
                            result.cryptoObject?.signature?.run {
                                update(message)
                                sign()
                            }
                        } catch (_: GeneralSecurityException) {
                            null
                        }
                    done(if (signed == null) BiometricOutcome.FAILED else BiometricOutcome.SIGNED, signed)
                }

                override fun onAuthenticationError(
                    errorCode: Int,
                    errString: CharSequence,
                ) = done(if (errorCode in PERSON_CLOSED_IT) BiometricOutcome.CANCELLED else BiometricOutcome.FAILED, null)
            }
        val words =
            BiometricPrompt.PromptInfo
                .Builder()
                .setTitle(context.getString(R.string.confirm_title))
                .setNegativeButtonText(context.getString(R.string.cancel))
                .setAllowedAuthenticators(BIOMETRIC_STRONG)
                .build()
        BiometricPrompt(shown, ContextCompat.getMainExecutor(context), answer)
            .authenticate(words, BiometricPrompt.CryptoObject(signature))
    }

    override fun erase() = keystore().deleteEntry(ALIAS)

    private companion object {
        const val ALIAS = "approve"
    }
}

/** Opening the app after a while away: a face, a fingerprint or the phone's own code. */
fun askToUnlock(
    activity: FragmentActivity,
    unlocked: () -> Unit,
) {
    val answer =
        object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = unlocked()
        }
    val words =
        BiometricPrompt.PromptInfo
            .Builder()
            .setTitle(activity.getString(R.string.lock_prompt))
            // The one combination every Android version from 10 has.
            .setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL)
            .build()
    BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), answer).authenticate(words)
}

/** Whether there is a face, a fingerprint or a code to ask for at all. */
fun phoneHasLock(context: Context): Boolean = context.getSystemService(KeyguardManager::class.java).isDeviceSecure
