package com.memo.testsupport

import com.memo.identity.session.Factor
import com.memo.identity.session.MemoAuthentication
import com.memo.identity.session.SessionFactor
import com.memo.identity.session.SessionPrincipal
import org.springframework.security.core.context.SecurityContextHolder
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** A signed-in session for a service call that checks a fresh second factor (ADR-0036): a vote's step-up, for one. */
object FreshFactor {
    /** [block] with [userId] of [tenantId] signed in, their password proven [proven] ago (not signed in when null). */
    fun <T> signedIn(
        tenantId: UUID,
        userId: UUID,
        proven: Duration?,
        block: () -> T,
    ): T {
        if (proven == null) return block()
        val at = Instant.now().minus(proven)
        val principal = SessionPrincipal(tenantId, userId, false, listOf(SessionFactor(Factor.PASSWORD, at)), at, at.plus(SESSION))
        val context = SecurityContextHolder.createEmptyContext().apply { authentication = MemoAuthentication(principal) }
        val before = SecurityContextHolder.getContext()
        SecurityContextHolder.setContext(context)
        try {
            return block()
        } finally {
            SecurityContextHolder.setContext(before)
        }
    }

    private val SESSION: Duration = Duration.ofHours(8)
}
