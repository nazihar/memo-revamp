package com.memo.voting.internal

import com.memo.audit.AuditLog
import com.memo.common.tenant.TenantContext
import com.memo.voting.BallotCast
import com.memo.voting.VoteCancelled
import com.memo.voting.VoteClosed
import com.memo.voting.VoteOpened
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.util.HexFormat
import java.util.UUID

/**
 * A vote's audit events (design §5) and its published events (design §2), in the changing transaction. The motion, a
 * reason and a note appear only as their SHA-256; **a ballot's choice never appears**, in any entry or event, for any
 * ballot (threat I2).
 */
@Component
class VoteAudit(
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
) {
    fun prepared(vote: VoteRow) = record("vote.prepared", vote, motion(vote))

    fun motionChanged(
        before: VoteRow,
        after: Motion,
    ) = record("vote.motion_changed", before, motion(before.copy(motion = after)) + mapOf("previousMotionSha256" to hash(before)))

    fun opened(
        vote: VoteRow,
        eligible: Int,
        overridden: Boolean,
    ) {
        record(
            "vote.opened",
            vote,
            motion(vote) +
                mapOf(
                    "rule" to vote.rule?.let { "${it.threshold.kind}/${it.base}/${it.abstentionsInBase}/${it.tie}" },
                    "eligibleNow" to eligible,
                    "notQuorate" to overridden,
                ),
        )
        events.publishEvent(VoteOpened(tenant(), vote.id, vote.meetingId, vote.itemId))
    }

    fun closed(
        vote: VoteRow,
        result: VoteResult,
    ) {
        record(
            "vote.closed",
            vote,
            motion(vote) +
                mapOf(
                    "result" to result.outcome.name,
                    "votesFor" to result.votesFor,
                    "votesAgainst" to result.votesAgainst,
                    "votesAbstain" to result.votesAbstain,
                    "base" to result.base,
                    "needed" to result.needed,
                    "tie" to result.tie,
                    "eligibleSha256" to
                        sha256(
                            result.eligible
                                .map { it.toString() }
                                .sorted()
                                .joinToString(","),
                        ),
                ),
        )
        events.publishEvent(VoteClosed(tenant(), vote.id, vote.meetingId, vote.itemId))
    }

    fun cancelled(
        vote: VoteRow,
        cancel: VoteCancel,
    ) {
        record(
            "vote.cancelled",
            vote,
            mapOf(
                "kind" to cancel.kind.name,
                "reasonSha256" to cancel.reason?.let(::sha256),
                "declarant" to cancel.declarant?.toString(),
                "from" to vote.state.name,
            ),
        )
        events.publishEvent(VoteCancelled(tenant(), vote.id, vote.meetingId, vote.itemId))
    }

    /** `ballot.cast`, or `ballot.recorded_on_behalf` with the recorder: the vote, seat, person and how; never the choice. */
    fun ballot(
        vote: VoteRow,
        ballot: BallotRow,
    ) {
        val details =
            mapOf(
                "seatId" to ballot.seatMemberId.toString(),
                "userId" to ballot.userId.toString(),
                "forUserId" to ballot.forUserId?.toString(),
                "how" to ballot.how.name,
                "stepUpAt" to ballot.stepUpAt?.toString(),
            )
        if (ballot.recordedBy == null) {
            record("ballot.cast", vote, details)
        } else {
            val extra = mapOf("recordedBy" to ballot.recordedBy.toString(), "noteSha256" to ballot.note?.let(::sha256))
            record("ballot.recorded_on_behalf", vote, details + extra)
        }
        events.publishEvent(BallotCast(tenant(), vote.id, ballot.seatMemberId))
    }

    private fun record(
        action: String,
        vote: VoteRow,
        details: Map<String, Any?>,
    ) = audit.record(
        action,
        OBJECT_TYPE,
        vote.id.toString(),
        after = mapOf("meetingId" to vote.meetingId.toString(), "itemId" to vote.itemId.toString()) + details,
    )

    private fun motion(vote: VoteRow): Map<String, Any?> =
        mapOf(
            "motionSha256" to hash(vote),
            "carriedOutcome" to vote.motion.carriedOutcome.name,
            "notCarried" to vote.motion.notCarried.name,
            "conditions" to vote.motion.conditions.size,
            "secret" to vote.motion.secret,
        )

    private fun hash(vote: VoteRow): String? = vote.motion.text?.let(::sha256)

    private fun tenant(): UUID = TenantContext.current().value

    companion object {
        const val OBJECT_TYPE = "voting.vote"

        fun sha256(text: String): String =
            HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8)))
    }
}
