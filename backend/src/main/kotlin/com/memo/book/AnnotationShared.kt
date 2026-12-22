package com.memo.book

import com.memo.common.events.TenantScopedEvent
import java.util.UUID

/**
 * A member shared notes on their board book (E04 design §2): [authorId]'s notes of [meetingId] now reach [recipientId], who
 * did not have them before and may see them now (named, or a secretary in office). Published in the transaction of the
 * batch, once for each person to tell; ids only (ADR-0017, invariant 6), so no list of notes or people.
 * `AnnotationNotices` tells the recipient.
 */
data class AnnotationShared(
    override val tenantId: UUID,
    val meetingId: UUID,
    val authorId: UUID,
    val recipientId: UUID,
) : TenantScopedEvent
