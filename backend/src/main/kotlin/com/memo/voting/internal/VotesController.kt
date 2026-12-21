package com.memo.voting.internal

import com.memo.common.authz.SignedIn
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.etagOf
import com.memo.common.web.ifMatchVersion
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.util.UUID

/**
 * The officers' side of a vote in the meeting (ADR-0076, design §3): prepare a motion on an item, change it while
 * prepared, open, close and cancel it, and the chair's casting vote on a tie (T4). Every write needs an `Idempotency-Key`;
 * writes on a vote take `If-Match` with its version (the `version` of the vote as read). They share the agenda's per-person
 * rate limit.
 */
@RestController
@Tag(name = "voting")
class VotesController(
    private val votes: Votes,
    private val closing: VoteClosing,
    private val castingVotes: CastingVotes,
    private val alarm: BallotSealAlarm,
    private val reads: VoteReads,
    private val reminders: CircularReminders,
    private val transactions: TenantTransactions,
    private val idempotency: Idempotency,
    private val limiter: RateLimiter,
    private val json: JsonMapper,
) {
    @PostMapping("/api/v1/meetings/{meetingId}/items/{itemId}/votes")
    @SignedIn
    @Operation(operationId = "prepareVote", summary = "Prepare a vote on an item's motion (secretaries)")
    fun prepare(
        @PathVariable meetingId: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: VoteRequest,
    ): ResponseEntity<VoteResponse> {
        val request = "$meetingId\n$itemId\n${json.writeValueAsString(body)}"
        val vote = write("voting.vote.prepare", key, request) { votes.prepare(meetingId, itemId, body.input()).id.toString() }
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .cacheControl(CacheControl.noStore())
            .eTag(etagOf(vote.version))
            .body(vote)
    }

    @PutMapping("/api/v1/votes/{voteId}")
    @SignedIn
    @Operation(operationId = "editVote", summary = "Change a prepared vote's motion (secretaries)")
    fun edit(
        @PathVariable voteId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: VoteRequest,
    ): ResponseEntity<VoteResponse> {
        val version = ifMatchVersion(ifMatch)
        val request = "$voteId\n$version\n${json.writeValueAsString(body)}"
        return changed(write("voting.vote.edit", key, request) { votes.edit(voteId, version, body.input()).id.toString() })
    }

    @PostMapping("/api/v1/votes/{voteId}/open")
    @SignedIn
    @Operation(operationId = "openVote", summary = "Open a prepared vote while the meeting is in progress (secretaries)")
    fun open(
        @PathVariable voteId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<VoteResponse> {
        val version = ifMatchVersion(ifMatch)
        val vote =
            write("voting.vote.open", key, "$voteId\n$version") {
                val change = votes.open(voteId, version)
                (listOf(change.vote.id.toString()) + change.warnings).joinToString(SEPARATOR)
            }
        return changed(vote)
    }

    @PostMapping("/api/v1/votes/{voteId}/close")
    @SignedIn
    @Operation(
        operationId = "closeVote",
        summary = "Close an open vote: its result is written into the item's decision, or a tie waits for the chair (secretaries)",
    )
    fun close(
        @PathVariable voteId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody(required = false) body: VoteCloseRequest?,
    ): ResponseEntity<VoteResponse> {
        val version = ifMatchVersion(ifMatch)
        val input = body ?: VoteCloseRequest()
        val request = "$voteId\n$version\n${json.writeValueAsString(input)}"
        return try {
            changed(write("voting.vote.close", key, request) { closing.close(voteId, version, input.input()).id.toString() })
        } catch (broken: BallotSealBrokenException) {
            // The closing transaction has rolled back (the vote stays open); the security event is written on its own.
            alarm.raise(broken)
            throw broken
        }
    }

    @PostMapping("/api/v1/votes/{voteId}/casting")
    @SignedIn
    @Operation(
        operationId = "castCastingVote",
        summary = "Give the chair's casting vote on a tie, with a fresh second factor (the chair presiding, eligible for the item)",
    )
    fun casting(
        @PathVariable voteId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: CastingRequest,
    ): ResponseEntity<VoteResponse> {
        val version = ifMatchVersion(ifMatch)
        val request = "$voteId\n$version\n${json.writeValueAsString(body)}"
        return changed(write("voting.vote.casting", key, request) { castingVotes.cast(voteId, version, body.choice).id.toString() })
    }

    @PostMapping("/api/v1/votes/{voteId}/cancel")
    @SignedIn
    @Operation(operationId = "cancelVote", summary = "Cancel a vote with a reason (secretaries); its ballots count for nothing")
    fun cancel(
        @PathVariable voteId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: VoteCancelRequest,
    ): ResponseEntity<VoteResponse> {
        val version = ifMatchVersion(ifMatch)
        val request = "$voteId\n$version\n${json.writeValueAsString(body)}"
        return changed(write("voting.vote.cancel", key, request) { votes.cancel(voteId, version, body.reason).id.toString() })
    }

    @PostMapping("/api/v1/meetings/{meetingId}/remind-voters")
    @SignedIn
    @Operation(
        operationId = "remindVoters",
        summary = "Remind a circulation's members who have not voted (secretaries; at most once an hour)",
    )
    fun remind(
        @PathVariable meetingId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<RemindVotersResponse> {
        actorOrNull()?.let { limiter.consume(RateLimit.AGENDA_WRITE_PER_USER, "${TenantContext.current()}:$it") }
        val answer =
            transactions
                .inTenant(TenantContext.current()) {
                    idempotency.once("voting.circulation.remind", key, fingerprint("$meetingId")) {
                        reminders.nudge(meetingId).let { "${it.reminded}$SEPARATOR${it.at}" }
                    }
                }.split(SEPARATOR)
        val body = RemindVotersResponse(answer[0].toInt(), Instant.parse(answer[1]))
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
    }

    /** Runs [work] once per key in a tenant transaction and reads the vote it answers (with the warnings it kept). */
    private fun write(
        operation: String,
        key: String,
        request: String,
        work: () -> String,
    ): VoteResponse {
        actorOrNull()?.let { limiter.consume(RateLimit.AGENDA_WRITE_PER_USER, "${TenantContext.current()}:$it") }
        return transactions.inTenant(TenantContext.current()) {
            val answer = idempotency.once(operation, key, fingerprint(request), work).split(SEPARATOR)
            reads.vote(UUID.fromString(answer.first()), answer.drop(1))
        }
    }

    private fun changed(vote: VoteResponse): ResponseEntity<VoteResponse> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .eTag(etagOf(vote.version))
            .body(vote)

    private companion object {
        const val SEPARATOR = ","
    }
}
