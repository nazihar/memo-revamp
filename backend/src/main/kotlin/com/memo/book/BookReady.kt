package com.memo.book

import com.memo.common.events.TenantScopedEvent
import java.util.UUID

/**
 * A board book was compiled and stored (design E01 §2), published in the transaction that marks it READY: the book of
 * [contentKey] of [meetingId] can now be served to the readers whose view has that key. Ids only (ADR-0017). E02 listens.
 */
data class BookReady(
    override val tenantId: UUID,
    val meetingId: UUID,
    val bookId: UUID,
    val contentKey: String,
) : TenantScopedEvent
