package com.memo.memo.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEMO_ATTACHMENT
import com.memo.jooq.tables.references.MEMO_NOTE
import com.memo.jooq.tables.references.MEMO_SENT_COMMENT
import com.memo.workflow.ActionEntry
import com.memo.workflow.ActionKind
import com.memo.workflow.WorkflowQueries
import io.swagger.v3.oas.annotations.media.Schema
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Instant

/**
 * How long each of the memo's lists is as its reader sees it (design E05 §4.3, X7), for the tab counts and the phone
 * rows' summaries ("8 notes over 2 rounds", "3 files").
 */
data class MemoCountsView(
    /** The note sheet's entries: comments, corrections and remarks, with the remarks made before E03. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val notes: Int,
    /** The rounds those entries fall in. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val noteRounds: Int,
    /** The attachments listed, restricted ones included: they are listed too, without their title (ADR-0046). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val attachments: Int,
    /** The linked memos listed: links from this memo and links to it, both only to memos the reader may open. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val links: Int,
)

/** The counts and the two dates of a memo's view. */
data class MemoFacts(
    val counts: MemoCountsView,
    val submittedAt: Instant?,
    val endedAt: Instant?,
)

/**
 * The counts of the memo's lists and when it was first submitted and when it ended (design E05 §13, T4). The notes and
 * the attachments are counted in one query, on their `(tenant_id, memo_id, …)` indexes; the remarks made before E03
 * and the dates come from the instance's history, read once; the links from the lists already built for the reader.
 * Inside a tenant transaction.
 */
@Component
class MemoCounts(
    private val tenantDsl: TenantDsl,
    private val workflows: WorkflowQueries,
) {
    /**
     * [view] of [memo] with its counts and dates; its links are the lists already in it. While the memo is returned, also
     * whether its details, approvers or interests changed after the latest return (E11 T1), from the same history read.
     */
    fun fill(
        view: MemoView,
        memo: Memo,
    ): MemoView {
        val history = memo.workflowInstanceId?.let(workflows::history).orEmpty()
        val facts = of(memo, history, view.links.size + view.linkedFrom.size)
        val changed =
            if (memo.status == MemoStatus.RETURNED) {
                val returnedAt = history.lastOrNull { it.kind in RETURNING }?.occurredAt
                val edited = memo.editedAt
                returnedAt != null && edited != null && edited.isAfter(returnedAt)
            } else {
                null
            }
        return view.copy(counts = facts.counts, submittedAt = facts.submittedAt, endedAt = facts.endedAt, changedSinceReturn = changed)
    }

    fun of(
        memo: Memo,
        history: List<ActionEntry>,
        links: Int,
    ): MemoFacts {
        val notes = notes(memo)
        // The note sheet shows an action's remark on its own only when no entry was written for it (MemoNotes.sheet).
        // The note sheet also shows an action with comments and no remark (item 2).
        val legacy = history.filter { it.seq !in notes.linkedSeqs && (!it.remark.isNullOrBlank() || it.seq in notes.commentedSeqs) }
        val counts =
            MemoCountsView(
                notes = notes.count + legacy.size,
                noteRounds = (notes.rounds + legacy.map { it.round }).toSet().size,
                attachments = notes.attachments,
                links = links,
            )
        return MemoFacts(counts, history.firstOrNull { it.kind == ActionKind.SUBMIT }?.occurredAt, endedAt(memo, history))
    }

    private class Counted(
        val count: Int,
        val rounds: Set<Int>,
        val linkedSeqs: Set<Long>,
        val commentedSeqs: Set<Long>,
        val attachments: Int,
    )

    /** One pass over the memo's notes (count, rounds, the actions they carry) and the present attachments' count. */
    private fun notes(memo: Memo): Counted {
        val attachments =
            DSL.field(
                DSL.selectCount().from(MEMO_ATTACHMENT).where(MEMO_ATTACHMENT.MEMO_ID.eq(memo.id), MEMO_ATTACHMENT.REMOVED_AT.isNull),
            )
        val row =
            tenantDsl
                .current()
                .select(
                    DSL.count(),
                    DSL.arrayAggDistinct(MEMO_NOTE.ROUND),
                    DSL.arrayAgg(MEMO_NOTE.ACTION_SEQ).filterWhere(MEMO_NOTE.ACTION_SEQ.isNotNull),
                    attachments,
                    DSL.field(
                        DSL
                            .select(DSL.arrayAggDistinct(MEMO_SENT_COMMENT.ACTION_SEQ))
                            .from(MEMO_SENT_COMMENT)
                            .where(MEMO_SENT_COMMENT.MEMO_ID.eq(memo.id), MEMO_SENT_COMMENT.ACTION_SEQ.isNotNull),
                    ),
                ).from(MEMO_NOTE)
                .where(MEMO_NOTE.MEMO_ID.eq(memo.id))
                .fetchSingle()
        return Counted(
            count = row.value1() ?: 0,
            rounds =
                row
                    .value2()
                    ?.filterNotNull()
                    ?.toSet()
                    .orEmpty(),
            linkedSeqs =
                row
                    .value3()
                    ?.filterNotNull()
                    ?.toSet()
                    .orEmpty(),
            commentedSeqs =
                row
                    .value5()
                    ?.filterNotNull()
                    ?.toSet()
                    .orEmpty(),
            attachments = row.value4() ?: 0,
        )
    }

    /**
     * When the memo ended: its approval, its closing, the action that rejected, withdrew or cancelled it, or its discarding
     * (unless it is restored). Null while it is live, and for an imported memo without those dates here.
     */
    private fun endedAt(
        memo: Memo,
        history: List<ActionEntry>,
    ): Instant? =
        when (memo.status) {
            MemoStatus.APPROVED -> {
                memo.approvedAt
            }

            MemoStatus.CLOSED -> {
                memo.closedAt
            }

            MemoStatus.DISCARDED -> {
                memo.updatedAt
            }

            MemoStatus.REJECTED, MemoStatus.WITHDRAWN, MemoStatus.CANCELLED -> {
                history.lastOrNull { it.kind in ENDING }?.occurredAt ?: memo.updatedAt.takeUnless { memo.imported }
            }

            else -> {
                null
            }
        }

    private companion object {
        /** The actions that end a memo other than by approval; a committee's decision may reject it (ADR-0058). */
        val ENDING = setOf(ActionKind.REJECT, ActionKind.WITHDRAW, ActionKind.CANCEL, ActionKind.FORUM_DECIDED, ActionKind.FORUM_DECLINED)

        /** The actions that leave a memo RETURNED: an approver's return, the initiator's recall, a committee's return. */
        val RETURNING = setOf(ActionKind.RETURN, ActionKind.SEND_BACK, ActionKind.RECALL, ActionKind.FORUM_DECIDED)
    }
}

/** This view with its counts and dates (E05 T4), for [MemoViews.of]: a call, not a lambda, so the view's build stays as it was. */
internal fun MemoView.filledBy(
    counts: MemoCounts,
    memo: Memo,
): MemoView = counts.fill(this, memo)
