package com.memo.core.connect

import com.memo.core.Phone
import com.memo.core.Reply
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.platform.BiometricOutcome
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ConfirmingTest {
    private val phone = Phone()
    private val confirming get() = phone.core.confirming

    private fun device(
        on: Boolean,
        allowed: Boolean = true,
    ) = phone.server.on("GET /api/v1/app/device") {
        Reply("""{"id":"d1","name":"Pixel 9","platform":"ANDROID","biometricOn":$on,"biometricAllowed":$allowed}""")
    }

    private fun challenges() {
        phone.server.on("POST /api/v1/app/challenges") { Reply("""{"challenge":"ch4","expiresAt":"2026-11-18T09:02:00Z"}""") }
        phone.server.on("POST /api/v1/app/step-up") { Reply() }
        phone.server.on("PUT /api/v1/app/device/biometric-key") { Reply() }
    }

    @Test
    fun theServersChallengeIsSignedForThisPhone() =
        runTest {
            phone.signIn()
            device(on = false)
            challenges()
            assertFalse(confirming.usesBiometrics())
            confirming.turnOnBiometrics()
            assertTrue(confirming.usesBiometrics())
            confirming.withBiometrics()
            assertEquals(List(2) { "memo-biometric-v1.d1.ch4" }, phone.biometric.signed)
            assertEquals(
                """{"challenge":"ch4","signature":"CQ"}""",
                phone.server
                    .calls("POST /api/v1/app/step-up")
                    .single()
                    .body,
            )
        }

    @Test
    fun withoutAKeyBiometricsAreNotTurnedOn() =
        runTest {
            phone.signIn()
            device(on = false)
            phone.biometric.makesKeys = false
            assertEquals(AppProblem.BIOMETRIC_FAILED, assertFailsWith<AppException> { confirming.turnOnBiometrics() }.problem)
            assertTrue(phone.server.calls("PUT /api/v1/app/device/biometric-key").isEmpty())
        }

    @Test
    fun screenshotsWaitForTheOrganisationsYes() =
        runTest {
            phone.signIn()
            phone.restart()
            assertFalse(confirming.screenshotsAllowed.value)
            for (allowed in listOf(true, false, true)) {
                phone.server.on("GET /api/v1/app/device") { Reply("""{"id":"d1","name":"Pixel 9","screenshotsAllowed":$allowed}""") }
                confirming.device()
                assertEquals(allowed, confirming.screenshotsAllowed.value)
            }
            confirming.forget()
            assertFalse(confirming.screenshotsAllowed.value)
        }

    @Test
    fun theCodeIsUsedWhenTheOrganisationOrThePhoneDoesNotAllowBiometrics() =
        runTest {
            phone.signIn()
            device(on = true, allowed = false)
            assertFalse(confirming.usesBiometrics())
            device(on = true)
            confirming.device()
            assertTrue(confirming.usesBiometrics())
            phone.biometric.ready = false
            assertFalse(confirming.usesBiometrics())
        }

    @Test
    fun closingThePromptIsNotAFailure() =
        runTest {
            phone.signIn()
            device(on = true)
            challenges()
            phone.biometric.outcome = BiometricOutcome.CANCELLED
            assertEquals(AppProblem.CANCELLED, assertFailsWith<AppException> { confirming.withBiometrics() }.problem)
            phone.biometric.outcome = BiometricOutcome.KEY_GONE
            val gone = assertFailsWith<AppException> { confirming.withBiometrics() }
            assertEquals(AppProblem.BIOMETRIC_FAILED to "KEY_GONE", gone.problem to gone.reason)
            assertTrue(phone.server.calls("POST /api/v1/app/step-up").isEmpty())
        }

    @Test
    fun theCodeGoesWithoutItsSpace() =
        runTest {
            phone.signIn()
            phone.server.on("POST /api/v1/auth/step-up") { Reply() }
            confirming.withCode("123 456")
            assertEquals(
                """{"code":"123456"}""",
                phone.server
                    .calls("POST /api/v1/auth/step-up")
                    .single()
                    .body,
            )
        }
}
