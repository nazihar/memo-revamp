package com.memo.voting

import com.memo.common.events.TenantScopedEvent
import java.util.UUID

/**
 * Votes (Phase 5 E05, design §2), published in the changing transaction for E07's live push. Ids only (ADR-0017): never the
 * motion, a choice, or who cast a ballot.
 */
data class VoteOpened(
    override val tenantId: UUID,
    val voteId: UUID,
    val meetingId: UUID,
    val itemId: UUID,
) : TenantScopedEvent

/** A ballot was cast on [voteId] for [seatId]: no user and no choice (threat I2). */
data class BallotCast(
    override val tenantId: UUID,
    val voteId: UUID,
    val seatId: UUID,
) : TenantScopedEvent

data class VoteClosed(
    override val tenantId: UUID,
    val voteId: UUID,
    val meetingId: UUID,
    val itemId: UUID,
) : TenantScopedEvent

data class VoteCancelled(
    override val tenantId: UUID,
    val voteId: UUID,
    val meetingId: UUID,
    val itemId: UUID,
) : TenantScopedEvent
