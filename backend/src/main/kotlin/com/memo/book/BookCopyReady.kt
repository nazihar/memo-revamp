package com.memo.book

import com.memo.common.events.TenantScopedEvent
import java.util.UUID

/**
 * A reader's watermarked copy of a board book was made and stored (E02 design §2), published in the transaction that
 * marks it READY: copy [copyId] of book [bookId] of [meetingId] is [userId]'s. Ids only (ADR-0017). The notice listens
 * (T3), and later 6b's sync.
 */
data class BookCopyReady(
    override val tenantId: UUID,
    val meetingId: UUID,
    val copyId: UUID,
    val userId: UUID,
    val bookId: UUID,
) : TenantScopedEvent
