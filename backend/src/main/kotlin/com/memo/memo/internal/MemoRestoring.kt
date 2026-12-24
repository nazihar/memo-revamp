package com.memo.memo.internal

import com.memo.audit.AuditLog
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.web.refuseIf
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * Brings a discarded draft back (owner's update 29): its initiator alone, as the draft it was, with its document,
 * attachments, approvers and co-authors, which discarding never touched. Inside a tenant transaction.
 */
@Component
class MemoRestoring(
    private val memos: Memos,
    private val store: MemoStore,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    fun restore(id: UUID): Memo {
        val memo = memos.own(id)
        refuseIf(memo.status != MemoStatus.DISCARDED, "WRONG_STATE") { "Only a discarded draft can be restored." }
        val now = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)
        if (!store.changeStatus(id, memo.version, MemoStatus.DISCARDED, MemoStatus.DRAFT, now)) {
            throw ConcurrentModificationException("memo $id", memo.version)
        }
        audit.record("memo.restored", Memos.OBJECT_TYPE, id.toString())
        return memos.get(id)
    }
}
