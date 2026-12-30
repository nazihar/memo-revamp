package com.memo.identity

import com.memo.common.authz.StepUpCheck
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.StepUpRequiredException
import com.memo.identity.auth.AuthSettings
import com.memo.identity.session.Factor
import com.memo.identity.session.SessionPrincipal
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Step-up for sensitive actions (ADR-0024): call [require] at the start of the action. It passes when the session's
 * strongest factor was proven within the tenant's window (TOTP for users with MFA, the password otherwise), or a phone's
 * biometric key was (ADR-0090); else it
 * throws [StepUpRequiredException] (401 `step-up-required`) and the client confirms through `/auth/step-up`.
 */
@Component
class StepUp(
    private val settings: AuthSettings,
    private val security: SecuritySettings,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) : StepUpCheck {
    override fun require(window: Duration?) {
        requireWithin(window ?: shortWindow(), provenAt())
    }

    /** As [require] with the short window, but a face or fingerprint does not count (ADR-0090): it cannot vouch for a new one. */
    fun requireWithoutBiometrics() = requireWithin(shortWindow(), principal()?.let(::strongestAt))

    override fun provenAt(): Instant? = principal()?.let { listOfNotNull(strongestAt(it), biometricAt(it)).maxOrNull() }

    private fun requireWithin(
        window: Duration,
        proven: Instant?,
    ) {
        if (proven == null || proven.plus(window).isBefore(clock.instant())) throw StepUpRequiredException(window)
    }

    private fun shortWindow(): Duration = transactions.readInTenant(TenantContext.current()) { settings.stepUpWindow() }

    private fun principal() = SecurityContextHolder.getContext().authentication?.principal as? SessionPrincipal

    private fun strongestAt(principal: SessionPrincipal): Instant? = principal.factor(strongest(principal))?.issuedAt

    /** Counts only while the organisation allows it, so switching it off works at once. */
    private fun biometricAt(principal: SessionPrincipal): Instant? =
        principal.factor(Factor.BIOMETRIC)?.issuedAt?.takeIf {
            transactions.readInTenant(TenantContext.current()) { security.biometricStepUp() }
        }

    companion object {
        /** The factor a step-up must refresh: TOTP when the session has one, the password otherwise. */
        fun strongest(principal: SessionPrincipal): Factor = if (principal.has(Factor.TOTP)) Factor.TOTP else Factor.PASSWORD
    }
}
