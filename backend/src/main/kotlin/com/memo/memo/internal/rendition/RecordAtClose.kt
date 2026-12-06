package com.memo.memo.internal.rendition

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEMO_RENDITION
import com.memo.memo.internal.MemoStore
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import java.util.UUID

/** `memo_rendition.close_queued` (memo/V24): the open version a close's version waits behind. Inside a tenant transaction. */
@Repository
class RecordCloseQueue(
    private val tenantDsl: TenantDsl,
) {
    /**
     * Marks [memoId]'s open version (PENDING or BUILDING), if there is one. The update locks that version's row, so a build
     * finishing it at the same moment either commits first (and this finds nothing open) or reads the mark after it.
     */
    fun behindOpen(memoId: UUID): Boolean =
        tenantDsl
            .current()
            .update(MEMO_RENDITION)
            .set(MEMO_RENDITION.CLOSE_QUEUED, true)
            .where(
                MEMO_RENDITION.MEMO_ID.eq(memoId),
                MEMO_RENDITION.STATE.`in`(RenditionState.PENDING.name, RenditionState.BUILDING.name),
            ).execute() > 0

    fun queued(renditionId: UUID): Boolean =
        tenantDsl
            .current()
            .select(MEMO_RENDITION.CLOSE_QUEUED)
            .from(MEMO_RENDITION)
            .where(MEMO_RENDITION.ID.eq(renditionId))
            .fetchOne(MEMO_RENDITION.CLOSE_QUEUED) == true
}

/**
 * The record version a close makes (redesign E11 decision 9, ADR-0053 as amended): the record is made at approval, so the
 * close asks for a new version that holds who closed, when, and the remark. It goes the way a regeneration does
 * ([MemoRenditions.request], audited `memo.rendition.requested` with the trigger CLOSED), asked by the closer (none when
 * the system closed it). One version is made at a time: a version still pending or being built at the close is not
 * cancelled; the close's version is queued behind it and asked for when it finishes, so it is always the newest. Inside a
 * tenant transaction.
 */
@Component
class RecordAtClose(
    private val queue: RecordCloseQueue,
    private val renditions: MemoRenditions,
    private val memos: MemoStore,
) {
    /** The memo closed (its closing transaction): its new version now, or queued behind the one being made. */
    fun closed(
        memoId: UUID,
        by: UUID?,
    ): MemoRendition? = if (queue.behindOpen(memoId)) null else renditions.request(memoId, RenditionTrigger.CLOSED, null, by)

    /** [rendition] finished (READY, or FAILED for good; its finishing transaction): the close's version, if it waited. */
    fun finished(rendition: MemoRendition): MemoRendition? =
        memos
            .find(rendition.memoId)
            ?.takeIf { queue.queued(rendition.id) }
            ?.let { renditions.request(it.id, RenditionTrigger.CLOSED, null, it.closedBy) }
}
