package com.memo.identity

import com.memo.identity.session.Factor
import com.memo.identity.session.SessionFactor
import com.memo.identity.session.SessionPrincipal
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.context.SecurityContextHolder
import java.time.Instant
import java.util.UUID

/** What a decision's record says about how it was confirmed on a phone (ADR-0051, ADR-0090). */
class AuthenticationContextTest {
    private val now = Instant.parse("2026-12-30T08:00:00Z")

    @AfterEach
    fun clear() = SecurityContextHolder.clearContext()

    private fun evidence(vararg factors: Pair<Factor, Long>): AuthenticationEvidence {
        val principal =
            SessionPrincipal(
                tenantId = UUID.randomUUID(),
                userId = UUID.randomUUID(),
                mfaRequired = true,
                factors = factors.map { (type, minutesAgo) -> SessionFactor(type, now.minusSeconds(minutesAgo * 60)) },
                authenticatedAt = now.minusSeconds(86_400),
                expiresAt = now.plusSeconds(600),
                deviceId = UUID.randomUUID(),
            )
        SecurityContextHolder.getContext().authentication = UsernamePasswordAuthenticationToken.authenticated(principal, null, emptyList())
        return AuthenticationContext().current()!!
    }

    @Test
    fun `a face is named when it is the latest confirmation`() {
        val evidence = evidence(Factor.PASSWORD to 900, Factor.TOTP to 900, Factor.BIOMETRIC to 1)
        assertThat(evidence.factors).containsExactly("BIOMETRIC", "PASSWORD", "TOTP")
        assertThat(evidence.secondFactorAt).isEqualTo(now.minusSeconds(60))
    }

    @Test
    fun `a face from before the last code is not`() {
        val evidence = evidence(Factor.PASSWORD to 900, Factor.BIOMETRIC to 40, Factor.TOTP to 2)
        assertThat(evidence.factors).containsExactly("PASSWORD", "TOTP")
        assertThat(evidence.secondFactorAt).isEqualTo(now.minusSeconds(120))
    }

    @Test
    fun `on a sign-in with a password alone the face counts against the password`() {
        assertThat(evidence(Factor.PASSWORD to 900, Factor.BIOMETRIC to 1).factors).contains("BIOMETRIC")
        assertThat(evidence(Factor.PASSWORD to 1, Factor.BIOMETRIC to 40).factors).containsExactly("PASSWORD")
    }
}
