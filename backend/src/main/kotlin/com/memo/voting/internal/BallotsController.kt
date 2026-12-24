package com.memo.voting.internal

import com.memo.common.authz.SignedIn
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Ballots (ADR-0076, design §3): one per seat, **final once cast**. A repeat with the same `Idempotency-Key` answers the
 * first ballot again (a double tap or a retry over a poor connection); another key answers 409 `ALREADY_VOTED`. No
 * `If-Match`: a ballot does not change the vote. Rate-limited like the agenda.
 */
@RestController
@Tag(name = "voting")
class BallotsController(
    private val ballots: Ballots,
    private val votes: VoteStore,
    private val transactions: TenantTransactions,
    private val idempotency: Idempotency,
    private val limiter: RateLimiter,
    private val json: JsonMapper,
) {
    @PostMapping("/api/v1/votes/{voteId}/ballots")
    @SignedIn
    @Operation(operationId = "castBallot", summary = "Cast my ballot on an open vote: final once cast")
    fun cast(
        @PathVariable voteId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: BallotRequest,
    ): ResponseEntity<BallotResponse> {
        requireNoProblems(
            listOfNotNull(
                FieldProblem("pad", "LENGTH", "At most ${BallotRequest.MAX_PAD} characters.")
                    .takeIf { (body.pad?.length ?: 0) > BallotRequest.MAX_PAD },
            ),
        )
        // The pad stays out of the fingerprint: it is never stored, not even hashed.
        val request = json.writeValueAsString(mapOf("choice" to body.choice.name))
        return created(
            write("voting.ballot.cast", key, voteId, request) {
                ballots.cast(voteId, body.choice, body.pad?.length ?: 0, body.signatureId)
            },
        )
    }

    @PostMapping("/api/v1/votes/{voteId}/ballots/on-behalf")
    @SignedIn
    @Operation(
        operationId = "recordBallotOnBehalf",
        summary = "Record a member's ballot given by a show of hands, phone, email or paper (secretaries)",
    )
    fun onBehalf(
        @PathVariable voteId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: OnBehalfRequest,
    ): ResponseEntity<BallotResponse> =
        created(
            write("voting.ballot.on_behalf", key, voteId, json.writeValueAsString(body)) { ballots.onBehalf(voteId, body.input()) },
        )

    /**
     * Runs [work] once per key; the answer keeps the choice (an open ballot's) and when it was cast, so a replay repeats it.
     * A secret ballot's key row holds neither its choice nor a hash over it (threat I3: three choices hash to three values
     * anyone could compute): its fingerprint is the person and the vote alone, so a repeat with the same key replays "cast"
     * whatever its body. Its answer has one length whatever the choice: no choice, and the time to the second (an instant
     * is written with 0, 3, 6 or 9 decimals, as it needs).
     */
    private fun write(
        operation: String,
        key: String,
        voteId: UUID,
        body: String,
        work: () -> BallotRow,
    ): BallotResponse {
        actorOrNull()?.let { limiter.consume(RateLimit.AGENDA_WRITE_PER_USER, "${TenantContext.current()}:$it") }
        val answer =
            transactions.inTenant(TenantContext.current()) {
                val secret = votes.find(voteId)?.motion?.secret == true
                val request = if (secret) "$voteId\nsecret" else "$voteId\n$body"
                idempotency.once(operation, key, fingerprint(request)) {
                    val row = work()
                    val castAt = if (secret) row.castAt.truncatedTo(ChronoUnit.SECONDS) else row.castAt
                    "${row.choice?.name.orEmpty()}|$castAt"
                }
            }
        val (choice, castAt) = answer.split('|')
        return BallotResponse(true, choice.takeIf { it.isNotEmpty() }?.let(BallotChoice::valueOf), Instant.parse(castAt))
    }

    private fun created(ballot: BallotResponse): ResponseEntity<BallotResponse> =
        ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(ballot)
}
