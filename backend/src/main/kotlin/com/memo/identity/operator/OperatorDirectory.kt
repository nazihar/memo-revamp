package com.memo.identity.operator

import com.memo.common.tenant.PlatformTransactions
import com.memo.jooq.tables.references.IDENTITY_OPERATOR
import org.jooq.DSLContext
import org.springframework.stereotype.Component
import java.util.UUID

/** An operator as the platform audit names them (E08 T2). */
data class OperatorName(
    val displayName: String,
    val email: String,
)

/** Operators' names by id, in one read in platform scope, the only scope that shows the table (ADR-0031). */
@Component
class OperatorDirectory(
    private val platform: PlatformTransactions,
    private val dsl: DSLContext,
) {
    fun names(ids: Collection<UUID>): Map<UUID, OperatorName> =
        if (ids.isEmpty()) {
            emptyMap()
        } else {
            platform.read {
                dsl
                    .select(IDENTITY_OPERATOR.ID, IDENTITY_OPERATOR.DISPLAY_NAME, IDENTITY_OPERATOR.EMAIL)
                    .from(IDENTITY_OPERATOR)
                    .where(IDENTITY_OPERATOR.ID.`in`(ids.toSet()))
                    .fetch { it.value1()!! to OperatorName(it.value2()!!, it.value3()!!) }
                    .toMap()
            }
        }
}
