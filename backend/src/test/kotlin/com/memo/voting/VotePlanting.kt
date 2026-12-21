package com.memo.voting

import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.OutcomeKind
import com.memo.voting.internal.Motion
import com.memo.voting.internal.NotCarried
import com.memo.voting.internal.VoteForm
import com.memo.voting.internal.VoteKind
import com.memo.voting.internal.VoteRow
import com.memo.voting.internal.VoteState
import com.memo.voting.internal.VoteStore
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Votes written straight through the store, for the leak suites (`PaperLeakIT`, `RecusalLeakIT`; Phase 5 E05 T3): their
 * planted meetings are scheduled weeks ahead, so a prepared vote is set up as the app role in the tenant, its motion a
 * canary, as the secretary would prepare it.
 */
class VotePlanting(
    private val transactions: TenantTransactions,
    private val store: VoteStore,
) {
    /** A vote prepared on [itemId] by [by], its motion [motion]; its id. */
    fun prepared(
        tenant: TenantId,
        meetingId: UUID,
        forumId: UUID,
        itemId: UUID,
        by: UUID,
        motion: String,
    ): UUID {
        val id = UUID.randomUUID()
        val now = Instant.now().truncatedTo(ChronoUnit.MICROS)
        val row =
            VoteRow(
                id = id,
                kind = VoteKind.MEETING,
                form = VoteForm.MOTION,
                forumId = forumId,
                meetingId = meetingId,
                itemId = itemId,
                state = VoteState.PREPARED,
                motion = Motion(motion, OutcomeKind.APPROVED, emptyList(), null, NotCarried.NO_DECISION, false),
                rule = null,
                deadlineAt = null,
                result = null,
                preparedBy = by,
                preparedAt = now,
                openedBy = null,
                openedAt = null,
                cancel = null,
                version = 0,
            )
        transactions.inTenant(tenant) { store.insert(row) }
        return id
    }
}
