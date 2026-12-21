package com.memo.book

import com.memo.common.events.TenantScopedEvent
import java.util.UUID

/**
 * A member shared notes on their board book (E04 design §2): [authorId]'s annotations [annotationIds] of [meetingId] now
 * reach [recipientIds], who did not have them before and may see them now (named, or secretaries in office). Published in
 * the transaction of the batch; ids only (ADR-0017, invariant 6). `AnnotationNotices` tells each recipient once.
 */
data class AnnotationShared(
    override val tenantId: UUID,
    val meetingId: UUID,
    val authorId: UUID,
    val annotationIds: List<UUID>,
    val recipientIds: Set<UUID>,
) : TenantScopedEvent
