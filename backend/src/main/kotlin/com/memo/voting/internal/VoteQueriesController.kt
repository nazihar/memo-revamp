package com.memo.voting.internal

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.security.MessageDigest
import java.util.HexFormat
import java.util.UUID

/**
 * Reading votes (design §3): a vote as the viewer may see it, polled every 5 seconds while open (a weak `ETag` of what the
 * viewer sees, so `If-None-Match` answers 304 until something changes for them; writes take the vote's `version` in
 * `If-Match`), a meeting's votes, and the open votes waiting for me.
 */
@RestController
@Tag(name = "voting")
class VoteQueriesController(
    private val reads: VoteReads,
    private val transactions: TenantTransactions,
    private val json: JsonMapper,
) {
    @GetMapping("/api/v1/votes/{voteId}")
    @SignedIn
    @Operation(operationId = "getVote", summary = "A vote with my standing, its progress while open and its result after close")
    fun vote(
        @PathVariable voteId: UUID,
        @RequestHeader(HttpHeaders.IF_NONE_MATCH, required = false) ifNoneMatch: String?,
    ): ResponseEntity<VoteResponse> {
        val vote = read { reads.vote(voteId) }
        val digest = MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(vote))
        val etag = "W/\"${HexFormat.of().formatHex(digest).take(ETAG_CHARS)}\""
        val matches = ifNoneMatch?.split(',')?.any { it.trim() == etag } == true
        val builder = if (matches) ResponseEntity.status(HttpStatus.NOT_MODIFIED) else ResponseEntity.ok()
        return builder
            .cacheControl(CacheControl.noCache().cachePrivate())
            .eTag(etag)
            .body(vote.takeIf { !matches })
    }

    @GetMapping("/api/v1/meetings/{meetingId}/votes")
    @SignedIn
    @Operation(operationId = "getMeetingVotes", summary = "A meeting's votes on the items I may read")
    fun meetingVotes(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<MeetingVotesResponse> = noStore(read { reads.meetingVotes(meetingId) })

    @GetMapping("/api/v1/me/votes")
    @SignedIn
    @Operation(operationId = "getMyVotes", summary = "The open votes I may cast now")
    fun mine(
        @RequestParam(required = false) cursor: String?,
        @RequestParam(required = false, defaultValue = "50") limit: Int,
    ): ResponseEntity<MyVotesResponse> = noStore(read { reads.mine(cursor, limit.coerceIn(1, MAX_LIMIT)) })

    private fun <T : Any> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)

    private fun <T : Any> noStore(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)

    private companion object {
        const val ETAG_CHARS = 32
        const val MAX_LIMIT = 100
    }
}
