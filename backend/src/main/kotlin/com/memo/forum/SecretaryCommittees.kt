package com.memo.forum

import com.memo.common.authz.ClassificationLevelRef
import com.memo.common.authz.Policy
import com.memo.common.review.ReviewState
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.FORUM
import com.memo.jooq.tables.references.FORUM_SUBMISSION
import com.memo.jooq.tables.references.FORUM_TYPE_VERSION
import com.memo.memo.MemoReaders
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/** A committee its secretary runs, and how many papers wait in its queue for triage. */
data class SecretaryCommittee(
    val id: UUID,
    val code: String,
    val name: String,
    /** QUEUED submissions, leaving out a memo above the secretary's clearance (the Submissions tab's "waiting"). */
    val triage: Int,
)

/**
 * The committees a person runs, with the papers waiting in their queues (redesign E11 T2, decision 6), for the committee
 * work on Home. Inside a tenant transaction.
 */
@Component
class SecretaryCommittees(
    private val policy: Policy,
    private val memos: MemoReaders,
    private val tenantDsl: TenantDsl,
) {
    /**
     * Of the actor's [roles] today ([ForumDirectory.rolesOf]: their own seats and their position's), the active committees
     * where they are a SECRETARY and that their clearance reaches (the committee's level, else its type's default, as
     * `ForumAccess.rank` reads it, ranked by [levels]); by name. One query, the queue's count included. Holding
     * `forums.manage` adds none: the work is a secretary's.
     */
    fun of(
        roles: Map<UUID, ForumRole>,
        levels: List<ClassificationLevelRef>,
    ): List<SecretaryCommittee> {
        val seated = roles.filterValues { it == ForumRole.SECRETARY }.keys
        if (seated.isEmpty()) return emptyList()
        val f = FORUM
        val v = FORUM_TYPE_VERSION
        val s = FORUM_SUBMISSION
        val clearance = policy.clearanceRank()
        val typeLevel =
            DSL.field(
                DSL
                    .select(v.DEFAULT_CLASSIFICATION_ID)
                    .from(v)
                    .where(v.TENANT_ID.eq(f.TENANT_ID), v.FORUM_TYPE_ID.eq(f.FORUM_TYPE_ID), v.STATE.eq(ReviewState.PUBLISHED.name))
                    .limit(1),
            )
        val waiting =
            DSL.field(
                DSL
                    .selectCount()
                    .from(s)
                    .where(
                        s.TENANT_ID.eq(f.TENANT_ID),
                        s.FORUM_ID.eq(f.ID),
                        s.STATUS.eq(SubmissionStatus.QUEUED.name),
                        s.SUBJECT_TYPE.ne(MemoReaders.SUBJECT_TYPE).or(memos.withinClearance(s.SUBJECT_ID, clearance)),
                    ),
            )
        val ranks = levels.associate { it.id to it.rank }
        return tenantDsl
            .current()
            .select(f.ID, f.CODE, f.NAME, f.CLASSIFICATION_ID, typeLevel, waiting)
            .from(f)
            .where(f.ID.`in`(seated), f.STATUS.eq(ForumStatus.ACTIVE.name))
            .orderBy(f.NAME, f.ID)
            .fetch()
            .filter { r -> clearance >= ((r.value4() ?: r.value5())?.let(ranks::get) ?: 0) }
            .map { r -> SecretaryCommittee(r.value1()!!, r.value2()!!, r.value3()!!, r.value6() ?: 0) }
    }
}
