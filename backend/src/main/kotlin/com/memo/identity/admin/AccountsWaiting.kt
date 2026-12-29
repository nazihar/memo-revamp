package com.memo.identity.admin

import com.memo.common.tenant.TenantDsl
import com.memo.identity.SecurityLimit
import com.memo.identity.SecuritySettings
import com.memo.identity.UserStatus
import com.memo.jooq.tables.references.IDENTITY_USER
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

/**
 * The accounts that keep someone waiting (feature update 38), for the administration overview: who is locked out now, and
 * how long the oldest invitation has gone unanswered. Inside a tenant transaction.
 */
@Component
class AccountsWaiting(
    private val tenantDsl: TenantDsl,
    private val settings: SecuritySettings,
    private val clock: Clock,
) {
    fun oldestInvitedAt(): Instant? =
        tenantDsl
            .current()
            .select(DSL.min(IDENTITY_USER.CREATED_AT))
            .from(IDENTITY_USER)
            .where(IDENTITY_USER.STATUS.eq(UserStatus.INVITED.name))
            .fetchSingle()
            .value1()
            ?.toInstant()

    /**
     * The locks still in force. An account keeps its LOCKED status after its lock has run out, until the next sign-in
     * attempt (`LoginAttempts`); it needs nobody's help, so it is not counted. A lock's start is its end less the lock time.
     */
    fun lockedOut(): LockedOutResponse {
        val u = IDENTITY_USER
        val total = DSL.count().over()
        val rows =
            tenantDsl
                .current()
                .select(u.ID, u.DISPLAY_NAME, u.LOCKED_UNTIL, total)
                .from(u)
                .where(u.STATUS.eq(UserStatus.LOCKED.name), u.LOCKED_UNTIL.gt(clock.instant().atOffset(ZoneOffset.UTC)))
                .orderBy(u.LOCKED_UNTIL, u.ID)
                .limit(NAMED)
                .fetch()
        val lockTime = Duration.ofMinutes(settings.int(SecurityLimit.LOCK_MINUTES).toLong())
        return LockedOutResponse(
            count = rows.firstOrNull()?.get(total) ?: 0,
            since =
                rows
                    .firstOrNull()
                    ?.get(u.LOCKED_UNTIL)
                    ?.toInstant()
                    ?.minus(lockTime),
            people = rows.map { LockedOutPerson(it.get(u.ID)!!, it.get(u.DISPLAY_NAME)!!) },
        )
    }

    private companion object {
        const val NAMED = 2
    }
}
