package com.memo.identity

import com.memo.identity.session.Factor
import com.memo.identity.session.MemoAuthentication
import com.memo.identity.session.SessionFactor
import com.memo.identity.session.SessionPrincipal
import org.springframework.security.core.context.SecurityContextHolder
import java.time.Clock
import java.time.Duration
import java.util.UUID

/**
 * For seeders only (the demo tenant, Phase 5 E05 T10): runs [freshlySignedIn]'s block as a person who has just signed in
 * with both factors, so an action that asks for a fresh second factor (a ballot's step-up, ADR-0036) runs through the
 * same service, its checks and its audit as for a person who has just confirmed a code at [clock]'s now. It sets the
 * calling thread's security context for the block only and restores it after. Never called from requests: a request has
 * its own session.
 */
object SessionSeeding {
    fun <T> freshlySignedIn(
        tenantId: UUID,
        userId: UUID,
        clock: Clock,
        block: () -> T,
    ): T {
        val now = clock.instant()
        val principal =
            SessionPrincipal(
                tenantId,
                userId,
                mfaRequired = true,
                factors = listOf(SessionFactor(Factor.PASSWORD, now), SessionFactor(Factor.TOTP, now)),
                authenticatedAt = now,
                expiresAt = now.plus(SESSION),
            )
        val before = SecurityContextHolder.getContext()
        SecurityContextHolder.setContext(
            SecurityContextHolder.createEmptyContext().apply { authentication = MemoAuthentication(principal) },
        )
        try {
            return block()
        } finally {
            SecurityContextHolder.setContext(before)
        }
    }

    private val SESSION: Duration = Duration.ofMinutes(5)
}
