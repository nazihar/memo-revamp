package com.memo.voting.internal

import com.memo.audit.AuditFilter
import com.memo.audit.AuditLog
import com.memo.audit.AuditQuery
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.Tally
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * The secret ballot's life in the vote (ADR-0076, option S3; design §1.1), around [BallotSeal]:
 *  - a secret vote gets its key when it opens;
 *  - a ballot's choice is sealed as it is cast, and the row keeps who voted, never how;
 *  - the close counts the sealed choices (the counts alone come back), then every sealed choice and the key are cleared in
 *    the closing transaction: [destroy] clears the ballots, and the vote row's own update clears the key; a cancelled vote
 *    clears them without counting.
 * `vote.secret_key_destroyed` records how many sealed choices were cleared and whether they were counted. Inside a tenant
 * transaction.
 */
@Component
class SecretBallots(
    private val seal: BallotSeal,
    private val ballots: BallotStore,
    private val audit: AuditLog,
) {
    /** The key [vote] opens with: a new one for a secret ballot, none for an open ballot. */
    fun keyFor(vote: VoteRow): WrappedKey? = if (vote.motion.secret) seal.newKey(tenant(), vote.id) else null

    /** [choice] sealed for [seatId] on the secret [vote]; null for an open ballot (its choice is stored as cast). */
    fun sealed(
        vote: VoteRow,
        seatId: UUID,
        choice: BallotChoice,
    ): ByteArray? {
        if (!vote.motion.secret) return null
        val key = checkNotNull(vote.key) { "an open secret vote has its key" }
        return seal.seal(tenant(), vote.id, key, seatId, choice)
    }

    /**
     * The counts of [vote]'s ballots [cast]: a secret ballot's are opened here, the only place that decrypts (409
     * `BALLOT_SEAL_BROKEN` when any does not open); an open ballot's are counted as stored.
     */
    fun counts(
        vote: VoteRow,
        cast: List<BallotRow>,
    ): Tally {
        if (!vote.motion.secret) return VoteOutcomes.counts(cast)
        val key = checkNotNull(vote.key) { "an open secret vote has its key" }
        return seal.count(tenant(), vote.id, key, ballots.sealed(vote.id))
    }

    /**
     * Clears a secret [vote]'s sealed choices, [counted] or not (cancelled), in the transaction that clears its key; nothing
     * for an open ballot or a vote without a key (prepared, or counted on a tie).
     */
    fun destroy(
        vote: VoteRow,
        counted: Boolean,
    ) {
        val key = vote.key ?: return
        val cleared = ballots.clearSealed(vote.id)
        audit.record(
            "vote.secret_key_destroyed",
            VoteAudit.OBJECT_TYPE,
            vote.id.toString(),
            after =
                mapOf(
                    "meetingId" to vote.meetingId.toString(),
                    "itemId" to vote.itemId.toString(),
                    "sealedCleared" to cleared,
                    "counted" to counted,
                    "kekId" to key.kekId,
                ),
        )
    }

    private fun tenant(): UUID = TenantContext.current().value
}

/**
 * The security event of sealed ballots that do not open at close (ADR-0076; threat model I1): after the closing transaction
 * rolled back (the vote stays open), the `memo.voting.ballot_seal.broken` counter, and, the first time for the vote only,
 * an error log line and the audit entry `vote.ballot_seal_broken` in a transaction of its own. The sweep tries a due
 * circulation vote again every minute; the counter counts each try, the log and the audit say it once (E05 T10). Each
 * names the vote and the numbers, never a seat or a person.
 */
@Component
class BallotSealAlarm(
    private val transactions: TenantTransactions,
    private val audit: AuditLog,
    private val auditQuery: AuditQuery,
    private val meters: MeterRegistry,
    private val clock: Clock,
) {
    fun raise(broken: BallotSealBrokenException) {
        meters.counter(METRIC).increment()
        val first =
            transactions.inTenant(TenantContext.current()) {
                val raised =
                    auditQuery.count(
                        AuditFilter(
                            from = Instant.EPOCH,
                            to = clock.instant().plusSeconds(1),
                            actionPrefix = ACTION,
                            objectType = VoteAudit.OBJECT_TYPE,
                            objectId = broken.voteId.toString(),
                        ),
                    ) > 0
                if (!raised) {
                    audit.record(
                        ACTION,
                        VoteAudit.OBJECT_TYPE,
                        broken.voteId.toString(),
                        after = mapOf("failed" to broken.failed, "ballots" to broken.ballots),
                    )
                }
                !raised
            }
        if (first) {
            log.error(
                "Sealed ballots of vote {} do not open at close: {} of {}; the vote stays open",
                broken.voteId,
                broken.failed,
                broken.ballots,
            )
        } else {
            log.debug("Sealed ballots of vote {} still do not open ({} of {}); raised before", broken.voteId, broken.failed, broken.ballots)
        }
    }

    companion object {
        const val METRIC = "memo.voting.ballot_seal.broken"
        const val ACTION = "vote.ballot_seal_broken"
        private val log = LoggerFactory.getLogger(BallotSealAlarm::class.java)
    }
}
