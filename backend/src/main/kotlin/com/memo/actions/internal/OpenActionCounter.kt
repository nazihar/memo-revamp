package com.memo.actions.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.ACTIONS_OPEN_COUNTER
import org.springframework.stereotype.Repository

/** The numbers of the actions without a committee: one gapless series a year for the whole organisation ("A14/2026"). */
@Repository
class OpenActionCounter(
    private val tenantDsl: TenantDsl,
) {
    /** The next number in [year], held by a row lock to the end of the transaction, so a rollback leaves no gap. */
    fun next(year: Int): Int {
        val c = ACTIONS_OPEN_COUNTER
        return tenantDsl
            .current()
            .insertInto(c)
            .set(c.TENANT_ID, tenantDsl.tenant().value)
            .set(c.YEAR, year)
            .set(c.LAST_NUMBER, 1)
            .onConflict(c.TENANT_ID, c.YEAR)
            .doUpdate()
            .set(c.LAST_NUMBER, c.LAST_NUMBER.plus(1))
            .returning(c.LAST_NUMBER)
            .fetchSingle()
            .lastNumber
    }
}
