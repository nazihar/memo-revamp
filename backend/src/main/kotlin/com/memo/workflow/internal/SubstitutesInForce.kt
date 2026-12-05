package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.WORKFLOW_SUBSTITUTION
import com.memo.org.OrgDirectory
import org.springframework.stereotype.Component
import java.time.LocalDate
import java.util.UUID

/** Who acts for a person today, and the last day they do; null [until] when the substitution has no end. */
data class ActingFor(
    val substitute: UUID,
    val until: LocalDate?,
)

/**
 * Who acts for whom today (design E04 §4.5), as the runner reads it when it creates tasks; [Substitutions] writes them.
 * Inside a tenant transaction.
 */
@Component
class SubstitutesInForce(
    private val tenantDsl: TenantDsl,
    private val directory: OrgDirectory,
) {
    fun of(person: UUID): UUID? {
        val today = directory.today()
        return tenantDsl
            .current()
            .select(WORKFLOW_SUBSTITUTION.SUBSTITUTE_ID)
            .from(WORKFLOW_SUBSTITUTION)
            .where(
                WORKFLOW_SUBSTITUTION.PRINCIPAL_ID.eq(person),
                WORKFLOW_SUBSTITUTION.VALID_FROM.le(today),
                WORKFLOW_SUBSTITUTION.VALID_TO.isNull.or(WORKFLOW_SUBSTITUTION.VALID_TO.gt(today)),
            ).limit(1)
            .fetchOne(WORKFLOW_SUBSTITUTION.SUBSTITUTE_ID)
    }

    /**
     * Who acts for each of [people] today, in one query (the DoA simulator, redesign E07 X6); people without a
     * substitution in force are absent. [ActingFor.until] is the last day: the stored end is exclusive.
     */
    fun inForce(people: Collection<UUID>): Map<UUID, ActingFor> {
        if (people.isEmpty()) return emptyMap()
        val today = directory.today()
        val s = WORKFLOW_SUBSTITUTION
        return tenantDsl
            .current()
            .select(s.PRINCIPAL_ID, s.SUBSTITUTE_ID, s.VALID_TO)
            .from(s)
            .where(
                s.PRINCIPAL_ID.`in`(people),
                s.VALID_FROM.le(today),
                s.VALID_TO.isNull.or(s.VALID_TO.gt(today)),
            ).fetch()
            .associate { checkNotNull(it.value1()) to ActingFor(checkNotNull(it.value2()), it.value3()?.minusDays(1)) }
    }
}
