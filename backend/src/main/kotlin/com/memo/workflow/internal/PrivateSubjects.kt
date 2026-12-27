package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.workflow.SubjectFilter
import com.memo.workflow.SubjectRef
import com.memo.workflow.WorkflowRefusedException
import com.memo.workflow.WorkflowSubject
import org.jooq.impl.DSL
import org.springframework.stereotype.Component

/**
 * The items kept from everyone who runs other people's work ([WorkflowSubject.privateItems]): administrators, overseers of
 * a unit and substitutes. Their tasks are in no list or count of others' tasks, and nobody else can be given one.
 */
@Component
class PrivateSubjects(
    private val subjects: List<WorkflowSubject>,
    private val tenantDsl: TenantDsl,
) {
    /** What each kind of item keeps private, for a query to leave out. */
    val filters: List<SubjectFilter> get() = subjects.mapNotNull { it.privateItems }

    fun holds(ref: SubjectRef): Boolean {
        val filter = subjects.single { it.type == ref.type }.privateItems ?: return false
        // By the item alone: a run that is only starting has no instance yet.
        return tenantDsl.current().fetchExists(DSL.selectOne().where(filter.condition(DSL.value(ref.id))))
    }

    /** Refuses with [reason], as for something that does not exist, when [ref] is private. */
    fun requireOpen(
        ref: SubjectRef?,
        reason: String,
    ) {
        if (ref != null && holds(ref)) throw WorkflowRefusedException(reason)
    }
}
