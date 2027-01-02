package com.memo.core.connect

import com.memo.core.api.Api
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.api.Call
import com.memo.core.api.coreJson
import com.memo.core.platform.BiometricKey
import com.memo.core.platform.BiometricOutcome
import com.memo.core.platform.base64Url
import io.ktor.http.HttpMethod
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.Serializable
import kotlin.concurrent.Volatile
import kotlin.coroutines.resume

private const val DEVICE = "/api/v1/app/device"
private const val BIOMETRIC_KEY = "$DEVICE/biometric-key"
private const val SIGNED_PREFIX = "memo-biometric-v1"

/** This phone as the server knows it. */
@Serializable
data class DeviceInfo(
    val id: String,
    val name: String = "",
    /** Approvals on it are confirmed with a face or a fingerprint. */
    val biometricOn: Boolean = false,
    /** The organisation allows that; otherwise only the code. */
    val biometricAllowed: Boolean = true,
    /** How many days a memo stays readable without a connection; 0 saves nothing. */
    val savedMemoDays: Int? = null,
    /** The server can send notifications to this phone, and the organisation allows it. */
    val pushAvailable: Boolean = false,
    /** The organisation lets people take screenshots of memos. An older server has no such rule. */
    val screenshotsAllowed: Boolean = true,
)

@Serializable
private data class Challenge(
    val challenge: String,
)

@Serializable
private data class BiometricRequest(
    val x: String,
    val y: String,
    val challenge: String,
    val signature: String,
)

@Serializable
private data class ConfirmRequest(
    val challenge: String,
    val signature: String,
)

@Serializable
private data class CodeRequest(
    val code: String,
)

/**
 * Confirming that it is the person: with a face or a fingerprint, or with the six-digit code (E01 design §3). The phone
 * signs a challenge the server made for this once, so a recorded confirmation is worth nothing.
 */
class Confirming internal constructor(
    private val api: Api,
    private val key: BiometricKey,
    /** What the organisation allows on this phone, each time the server says it. */
    private val heard: suspend (DeviceInfo) -> Unit,
) {
    @Volatile
    private var known: DeviceInfo? = null

    private val screenshots = MutableStateFlow(false)

    /** Not before the organisation has said so: without a connection, a freshly started app allows none. */
    val screenshotsAllowed: StateFlow<Boolean> = screenshots

    /** Whether to offer face or fingerprint on this phone at all. */
    val phoneCan: Boolean get() = key.available()

    @Throws(AppException::class, CancellationException::class)
    suspend fun device(): DeviceInfo =
        api.get<DeviceInfo>(DEVICE).also {
            known = it
            screenshots.value = it.screenshotsAllowed
            heard(it)
        }

    /** Asks what the organisation allows, unless it has said so since the app started. Without an answer it stays unknown. */
    internal suspend fun learn() {
        try {
            known ?: device()
        } catch (_: AppException) {
            // Asked again with the next memo, and at the next check-in.
        }
    }

    /** Whether the next confirmation asks for a face or fingerprint; otherwise the code is asked for. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun usesBiometrics(): Boolean = (known ?: device()).let { it.biometricOn && it.biometricAllowed } && key.available()

    /** Makes the key and shows the phone's prompt once. The server wants a fresh confirmation for this. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun turnOnBiometrics() {
        val point = key.create() ?: throw AppException(AppProblem.BIOMETRIC_FAILED)
        val challenge = challenge()
        val request = BiometricRequest(point.x.base64Url(), point.y.base64Url(), challenge, sign(challenge))
        api.ask(HttpMethod.Put, BIOMETRIC_KEY, Call(body = coreJson.encodeToString(request)))
        known = known?.copy(biometricOn = true)
    }

    @Throws(AppException::class, CancellationException::class)
    suspend fun turnOffBiometrics() {
        api.ask(HttpMethod.Delete, BIOMETRIC_KEY)
        key.erase()
        known = known?.copy(biometricOn = false)
    }

    /** Shows the phone's prompt. [AppProblem.CANCELLED] when it was closed, [AppProblem.BIOMETRIC_FAILED] when the code is needed. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun withBiometrics() {
        val challenge = challenge()
        val request = ConfirmRequest(challenge, sign(challenge))
        try {
            api.ask(HttpMethod.Post, "/api/v1/app/step-up", Call(body = coreJson.encodeToString(request)))
        } catch (e: AppException) {
            if (e.problem != AppProblem.WRONG_CODE) throw e
            // Turned off on the web, or no longer allowed: the code is asked for, and the phone asks what holds now.
            known = null
            throw AppException(AppProblem.BIOMETRIC_FAILED, e.detail, e.reason, e)
        }
    }

    /** With the six-digit code from the authenticator app. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun withCode(code: String) {
        val body = coreJson.encodeToString(CodeRequest(code.filter { it.isDigit() }))
        api.ask(HttpMethod.Post, "/api/v1/auth/step-up", Call(body = body))
    }

    internal fun forget() {
        known = null
        screenshots.value = false
    }

    private suspend fun challenge() = api.post<Challenge>("/api/v1/app/challenges").challenge

    private suspend fun sign(challenge: String): String {
        val device = known ?: device()
        val message = "$SIGNED_PREFIX.${device.id}.$challenge".encodeToByteArray()
        val (outcome, signature) =
            suspendCancellableCoroutine { waiting ->
                key.sign(message) { outcome, signature -> if (waiting.isActive) waiting.resume(outcome to signature) }
            }
        return when {
            outcome == BiometricOutcome.SIGNED && signature != null -> signature.base64Url()
            outcome == BiometricOutcome.CANCELLED -> throw AppException(AppProblem.CANCELLED)
            else -> throw AppException(AppProblem.BIOMETRIC_FAILED, reason = outcome.name)
        }
    }
}
