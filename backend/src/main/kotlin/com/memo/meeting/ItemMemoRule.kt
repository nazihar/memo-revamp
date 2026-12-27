package com.memo.meeting

import com.memo.jooq.tables.references.MEETING_ITEM_MEMO_PERSON
import com.memo.memo.MemoAtMeetings
import org.jooq.Condition
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The part of the paper rule for a memo on the agenda of a meeting without a committee (ADR-0086), read at every request: the
 * memo's own readers see it, and those its author, a co-author or an approver let in, all of them only up to their clearance.
 * A memo that came to a committee as a submission follows the committee's rule alone (ADR-0061).
 */
@Component
class ItemMemoRule(
    private val memos: MemoAtMeetings,
) {
    /** True unless [item] carries a memo that nobody let [viewer] read. */
    fun covered(
        viewer: PaperViewer,
        item: ItemColumns,
    ): Condition {
        val memo = item.memo ?: return DSL.trueCondition()
        val p = MEETING_ITEM_MEMO_PERSON
        val letIn =
            DSL.exists(
                DSL.selectOne().from(p).where(p.ITEM_ID.eq(item.item), p.USER_ID.eq(viewer.userId), p.STATE.eq(ALLOWED)),
            )
        return DSL.or(
            carried(memo, item.submission).not(),
            memos.cleared(memo, viewer.cleared).and(memos.reads(memo, viewer.userId, viewer.cleared).or(letIn)),
        )
    }

    /**
     * True for a [paper] of the memo on [item] while the memo is withdrawn, discarded or cancelled (the item stays, with what
     * its organiser uploaded), or while the attachment is above [viewer]'s level on the memo itself, whatever it was before.
     */
    fun closed(
        viewer: PaperViewer,
        item: ItemColumns,
        paper: PaperColumns,
    ): Condition =
        item.memo
            ?.let {
                carried(
                    it,
                    item.submission,
                ).and(paper.source.ne(UPLOAD)).and(memos.takenBack(it).or(memos.raised(it, paper.file, viewer.cleared)))
            }
            ?: DSL.falseCondition()

    private fun carried(
        memo: Field<UUID?>,
        submission: Field<UUID?>?,
    ): Condition = memo.isNotNull.and(submission?.isNull ?: DSL.trueCondition())

    private companion object {
        const val ALLOWED = "ALLOWED"
        const val UPLOAD = "UPLOAD"
    }
}
