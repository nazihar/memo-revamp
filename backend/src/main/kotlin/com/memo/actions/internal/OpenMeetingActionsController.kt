package com.memo.actions.internal

import com.memo.common.authz.SignedIn
import com.memo.meeting.OpenMeetings
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/** The actions given at a meeting without a committee that the viewer may see. */
data class GivenActionsResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    /** Oldest first, each with its item. Nothing tells of the ones left out: only the people of an action may know of it. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val actions: List<ActionSummary>,
    /** The viewer may give an action on its items now. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mayGive: Boolean,
)

/**
 * The actions of a meeting without a committee (ADR-0087), given on its items by its organiser ([ActionGiving]) and read by
 * each action's own rule: being invited shows nobody another's action. 404 for a meeting the person does not see.
 */
@RestController
@Tag(name = "actions")
class OpenMeetingActionsController(
    private val giving: ActionGiving,
    private val meetings: OpenMeetings,
    private val reads: GivenActionReads,
    private val access: ActionAccess,
    private val calls: ActionCalls,
    private val idempotency: Idempotency,
    private val json: JsonMapper,
) {
    @GetMapping("/api/v1/meetings/{meetingId}/given-actions")
    @SignedIn
    @Operation(operationId = "getGivenActions", summary = "The actions given at a meeting without a committee, as the viewer may see them")
    fun ofMeeting(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<GivenActionsResponse> =
        noStore(
            calls.read {
                val seen = meetings.requireSeen(meetingId)
                GivenActionsResponse(meetingId, reads.ofOpenMeeting(meetingId), seen.organiser && meetings.writable(seen.meeting))
            },
        )

    @PostMapping("/api/v1/meetings/{meetingId}/items/{itemId}/given-actions")
    @SignedIn
    @Operation(operationId = "giveMeetingAction", summary = "Give an action on an item of a meeting without a committee (its organiser)")
    fun give(
        @PathVariable meetingId: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: GiveActionRequest,
    ): ResponseEntity<ActionResponse> {
        calls.limit()
        val request = "$meetingId\n$itemId\n${json.writeValueAsString(body)}"
        return created(
            calls.write {
                val id =
                    idempotency.once(
                        "actions.give.meeting",
                        key,
                        fingerprint(request),
                    ) { giving.atMeeting(meetingId, itemId, body.fields()).toString() }
                access.action(UUID.fromString(id))
            },
        )
    }
}
