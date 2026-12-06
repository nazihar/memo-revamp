package com.memo.minutes

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MINUTES
import com.memo.jooq.tables.references.MINUTES_COMMENT
import com.memo.jooq.tables.references.MINUTES_EVENT
import com.memo.minutes.internal.CommentKind
import com.memo.minutes.internal.MinutesEventKind
import com.memo.minutes.internal.MinutesStage
import com.memo.minutes.internal.MinutesSteps
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/** What waits on a committee's minutes for its secretaries (redesign E11 T2). */
data class MinutesWork(
    /** Readers' suggestions on circulated minutes (or minutes with the chair) that have no answer yet. */
    val suggestionsToAnswer: Int,
    /** Draft minutes the secretary may circulate: the reviewer's agreement stands. */
    val minutesToCirculate: Int,
)

/**
 * The minutes work of a set of committees, for the committee work on Home (redesign E11 T2): one query over their
 * unapproved minutes, through `minutes_forum_idx` (tenant, forum, state). Inside a tenant transaction.
 */
@Component
class CommitteeMinutesWork(
    private val tenantDsl: TenantDsl,
) {
    /**
     * Per committee of [forumIds] with any work: suggestions to answer while the minutes are circulated or with the chair
     * (when the secretary answers them), and drafts whose reviewer agreed and nothing undid it since (the page's Circulate).
     */
    fun of(forumIds: Collection<UUID>): Map<UUID, MinutesWork> {
        if (forumIds.isEmpty()) return emptyMap()
        val m = MINUTES
        val c = MINUTES_COMMENT
        val e = MINUTES_EVENT
        val open =
            DSL.field(
                DSL
                    .selectCount()
                    .from(c)
                    .where(
                        c.TENANT_ID.eq(m.TENANT_ID),
                        c.MEETING_ID.eq(m.MEETING_ID),
                        c.KIND.eq(CommentKind.SUGGESTION.name),
                        c.RESPONSE.isNull,
                    ),
            )
        val lastReviewStep =
            DSL.field(
                DSL
                    .select(e.KIND)
                    .from(e)
                    .where(
                        e.TENANT_ID.eq(m.TENANT_ID),
                        e.MEETING_ID.eq(m.MEETING_ID),
                        e.KIND.`in`(MinutesSteps.REVIEW_STEPS.map { it.name }),
                    ).orderBy(e.AT.desc(), e.ID.desc())
                    .limit(1),
            )
        val answering = m.STATE.`in`(MinutesStage.CIRCULATED.name, MinutesStage.AWAITING_CHAIR.name)
        val circulable =
            m.STATE
                .eq(MinutesStage.DRAFT.name)
                .and(m.FILE_ID.isNotNull)
                .and(lastReviewStep.eq(MinutesEventKind.AGREED.name))
        val suggestions = DSL.sum(DSL.`when`(answering, open).otherwise(0))
        val drafts = DSL.count().filterWhere(circulable)
        return tenantDsl
            .current()
            .select(m.FORUM_ID, suggestions, drafts)
            .from(m)
            .where(m.FORUM_ID.`in`(forumIds.toSet()), m.STATE.`in`(OPEN))
            .groupBy(m.FORUM_ID)
            .fetch()
            .associate { it.value1()!! to MinutesWork(it.value2()?.toInt() ?: 0, it.value3() ?: 0) }
    }

    private companion object {
        /** Every stage but APPROVED, listed so `minutes_forum_idx` takes the state too. */
        val OPEN = MinutesStage.entries.filter { it != MinutesStage.APPROVED }.map { it.name }
    }
}
