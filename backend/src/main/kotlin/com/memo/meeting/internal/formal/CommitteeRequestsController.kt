package com.memo.meeting.internal.formal

import com.memo.common.authz.SignedIn
import com.memo.common.web.ifMatchVersion
import com.memo.meeting.internal.AgendaCalls
import com.memo.meeting.internal.MeetingCalls
import com.memo.meeting.internal.TimesInput
import com.memo.meeting.internal.fingerprint
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.time.LocalDateTime
import java.util.UUID

/** When a new committee meeting is, on the clock of [timeZone]. */
data class CommitteeTimesRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: LocalDateTime,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val endsAt: LocalDateTime,
    /** An IANA zone name; null: the organisation's zone. */
    val timeZone: String? = null,
) {
    fun input() = TimesInput(startsAt, endsAt, timeZone)
}

data class AskCommitteeRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val forumId: UUID,
    /** A word to the secretary, at most 500 characters. */
    val message: String? = null,
    /** Once the invitation went out: the items that go along to the committee's new meeting. */
    val itemIds: List<UUID> = emptyList(),
    /** The new meeting's times: only for an organiser who is the committee's secretary, once the invitation went out. */
    val times: CommitteeTimesRequest? = null,
)

data class AcceptCommitteeRequest(
    /** Required when the committee holds a new meeting; ignored when the meeting itself becomes the committee's. */
    val times: CommitteeTimesRequest? = null,
)

data class DeclineCommitteeRequest(
    /** The organiser reads it; at most 500 characters. */
    val reason: String? = null,
)

/**
 * Making a meeting without a committee formal (ADR-0088): what would change, asking a committee, and its secretary's
 * answer. Someone who may not see the meeting, or is not that committee's secretary, gets 404.
 */
@RestController
@Tag(name = "meeting")
class CommitteeRequestsController(
    private val requests: CommitteeRequests,
    private val reads: CommitteeRequestReads,
    private val calls: MeetingCalls,
    private val agendaCalls: AgendaCalls,
    private val idempotency: Idempotency,
    private val json: JsonMapper,
) {
    @GetMapping("/api/v1/meetings/{meetingId}/committee-terms")
    @SignedIn
    @Operation(operationId = "getCommitteeTerms", summary = "What changes when a committee holds a meeting, for its organiser")
    fun terms(
        @PathVariable meetingId: UUID,
        @RequestParam forumId: UUID,
    ): ResponseEntity<CommitteeTermsResponse> = fresh(calls.read { reads.terms(meetingId, forumId) })

    @GetMapping("/api/v1/meetings/{meetingId}/committee")
    @SignedIn
    @Operation(
        operationId = "getMeetingCommittee",
        summary = "What was asked of a committee (for the organiser), and the linked meetings the viewer may open",
    )
    fun state(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<MeetingCommitteeResponse> = fresh(calls.read { reads.state(meetingId) })

    @PostMapping("/api/v1/meetings/{meetingId}/committee-requests")
    @SignedIn
    @Operation(
        operationId = "askCommittee",
        summary = "Ask a committee to hold a meeting; an organiser who is its secretary makes it the committee's at once",
    )
    fun ask(
        @PathVariable meetingId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: AskCommitteeRequest,
    ): ResponseEntity<CommitteeRequestResponse> {
        val asked =
            agendaCalls.write {
                val request = fingerprint("$meetingId\n${json.writeValueAsString(body)}")
                val id =
                    idempotency.once("meeting.committee.ask", key, request) {
                        requests.ask(meetingId, CommitteeAsk(body.forumId, body.message, body.itemIds, body.times?.input())).toString()
                    }
                reads.own(UUID.fromString(id))
            }
        return ResponseEntity.status(HttpStatus.CREATED).body(asked)
    }

    @PostMapping("/api/v1/meetings/{meetingId}/committee-request/withdraw")
    @SignedIn
    @Operation(operationId = "withdrawCommitteeRequest", summary = "Take back what was asked of a committee, before it answers")
    fun withdraw(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<MeetingCommitteeResponse> =
        ResponseEntity.ok(
            agendaCalls.write {
                requests.withdraw(meetingId)
                reads.state(meetingId)
            },
        )

    @GetMapping("/api/v1/me/committee-requests")
    @SignedIn
    @Operation(operationId = "listMyCommitteeRequests", summary = "Meetings the committees I am a secretary of are asked to hold")
    fun waiting(): ResponseEntity<List<WaitingCommitteeRequestResponse>> = fresh(calls.read { reads.waiting() })

    @PostMapping("/api/v1/committee-requests/{requestId}/accept")
    @SignedIn
    @Operation(operationId = "acceptCommitteeRequest", summary = "Accept a meeting for the committee, as its secretary, who runs it")
    fun accept(
        @PathVariable requestId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: AcceptCommitteeRequest,
    ): ResponseEntity<CommitteeAcceptedResponse> {
        val version = ifMatchVersion(ifMatch)
        return ResponseEntity.ok(CommitteeAcceptedResponse(agendaCalls.write { requests.accept(requestId, version, body.times?.input()) }))
    }

    @PostMapping("/api/v1/committee-requests/{requestId}/decline")
    @SignedIn
    @Operation(operationId = "declineCommitteeRequest", summary = "Decline a meeting for the committee, with a reason its organiser reads")
    fun decline(
        @PathVariable requestId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: DeclineCommitteeRequest,
    ): ResponseEntity<Void> {
        val version = ifMatchVersion(ifMatch)
        agendaCalls.write { requests.decline(requestId, version, body.reason) }
        return ResponseEntity.noContent().build()
    }

    private fun <T : Any> fresh(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
}
