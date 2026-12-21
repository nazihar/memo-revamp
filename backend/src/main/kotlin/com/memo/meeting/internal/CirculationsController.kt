package com.memo.meeting.internal

import com.memo.common.authz.SignedIn
import com.memo.common.web.ifMatchVersion
import com.memo.common.web.refuseIf
import com.memo.meeting.ItemVotes
import com.memo.meeting.NoItemVotes
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDateTime
import java.util.UUID

/** Sending a circulation out; [deadline] (on its clock) replaces the one it was created with. */
data class CirculateRequest(
    val deadline: LocalDateTime? = null,
)

/** Why a circulation is withdrawn: 1 to 500 characters. */
data class WithdrawCirculationRequest(
    val reason: String? = null,
)

/**
 * Circulations (Phase 5 E05 design §3; created through `POST /forums/{f}/meetings` with `kind` CIRCULATION): circulate and
 * withdraw, each with `If-Match` on the circulation's version, by its secretaries or `forums.manage` (404 for those who
 * do not see it, 403 for those who only see it). The answer is the circulation as a meeting.
 */
@RestController
@Tag(name = "meeting")
class CirculationsController(
    private val circulations: CirculationLifecycle,
    private val lifecycle: MeetingLifecycle,
    private val guard: MeetingGuard,
    private val calls: MeetingCalls,
    private val votes: ObjectProvider<ItemVotes>,
) {
    @PostMapping("/api/v1/meetings/{meetingId}/circulate")
    @SignedIn
    @Operation(
        operationId = "circulateMeeting",
        summary = "Send a circulation out: its papers published and numbered, its members asked to declare their interests",
        description =
            "Opens a vote on each motion prepared on it. The answer's `warnings` lists, per item, `FEW_VOTERS` where fewer " +
                "than three may vote on a secret ballot (its counts may tell each choice), as opening such a vote in a meeting " +
                "warns.",
    )
    fun circulate(
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody(required = false) body: CirculateRequest?,
    ): ResponseEntity<MeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        val few = { row: MeetingRow ->
            votes
                .getIfAvailable { NoItemVotes }
                .fewVoters(row.id)
                .sorted()
                .map { ItemWarningResponse(it, "FEW_VOTERS") }
        }
        return calls.changed(few) { circulations.circulate(meetingId, version, body?.deadline) }
    }

    @PostMapping("/api/v1/meetings/{meetingId}/withdraw")
    @SignedIn
    @Operation(
        operationId = "withdrawCirculation",
        summary = "Withdraw a circulation or a review room, with a reason: its votes are cancelled and its submissions go back to the tray",
    )
    fun withdraw(
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: WithdrawCirculationRequest,
    ): ResponseEntity<MeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        return calls.changed {
            val circulation = guard.requireManaged(meetingId)
            // A circulation or a review room (Phase 5 E09) is withdrawn; a meeting is cancelled.
            refuseIf(circulation.kind.sits, "NOT_CIRCULATION") { "Only a circulation or a review room is withdrawn; cancel a meeting." }
            lifecycle.cancel(meetingId, version, body.reason)
        }
    }
}
