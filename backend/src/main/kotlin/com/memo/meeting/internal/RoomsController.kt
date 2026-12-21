package com.memo.meeting.internal

import com.memo.common.authz.SignedIn
import com.memo.common.web.ifMatchVersion
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.time.LocalDateTime
import java.util.UUID

/** When a review room closes, on its clock; null on opening keeps the time it was created with. */
data class RoomTimeRequest(
    val closesAt: LocalDateTime? = null,
)

/** People to invite to a review room: 1 to 100 user ids. */
data class RoomInviteesRequest(
    val userIds: List<UUID> = emptyList(),
)

data class RoomInviteeResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    /** Holds a seat on the committee today. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val member: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val addedAt: Instant,
    /** When the secretary took them off; null for a current invitee. */
    val removedAt: Instant?,
)

data class RoomInviteesResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val invitees: List<RoomInviteeResponse>,
)

/**
 * Review rooms (Phase 5 E09 design §3; created through `POST /forums/{f}/meetings` with `kind` REVIEW, withdrawn through
 * `POST /meetings/{m}/withdraw`): open, extend and close, each with `If-Match` on the room's version, by its secretaries or
 * `forums.manage` (404 for those who do not see it, 403 for those who only see it); its invitees, read by its officers and
 * changed by its secretaries while it is a draft or open. The lifecycle answers the room as a meeting.
 */
@RestController
@Tag(name = "meeting")
class RoomsController(
    private val rooms: RoomLifecycle,
    private val invitees: RoomInvitees,
    private val calls: MeetingCalls,
) {
    @PostMapping("/api/v1/meetings/{meetingId}/open-room")
    @SignedIn
    @Operation(
        operationId = "openReviewRoom",
        summary = "Open a review room: its papers published to its invitees and numbered, until it closes",
    )
    fun open(
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody(required = false) body: RoomTimeRequest?,
    ): ResponseEntity<MeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        return calls.changed { rooms.open(meetingId, version, body?.closesAt) }
    }

    @PostMapping("/api/v1/meetings/{meetingId}/extend-room")
    @SignedIn
    @Operation(operationId = "extendReviewRoom", summary = "Close an open review room later, within the committee type's longest stay")
    fun extend(
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: RoomTimeRequest,
    ): ResponseEntity<MeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        return calls.changed { rooms.extend(meetingId, version, body.closesAt) }
    }

    @PostMapping("/api/v1/meetings/{meetingId}/close-room")
    @SignedIn
    @Operation(operationId = "closeReviewRoom", summary = "Close an open review room now: sign-offs freeze and invitees stop reading it")
    fun close(
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<MeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        return calls.changed { rooms.close(meetingId, version) }
    }

    @GetMapping("/api/v1/meetings/{meetingId}/invitees")
    @SignedIn
    @Operation(operationId = "listRoomInvitees", summary = "A review room's invitees, removed ones too (its officers)")
    fun list(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<RoomInviteesResponse> = answer(calls.read { invitees.list(meetingId) })

    @PostMapping("/api/v1/meetings/{meetingId}/invitees")
    @SignedIn
    @Operation(operationId = "addRoomInvitees", summary = "Invite people to a review room while it is a draft or open")
    fun add(
        @PathVariable meetingId: UUID,
        @RequestBody body: RoomInviteesRequest,
    ): ResponseEntity<RoomInviteesResponse> = answer(calls.write { invitees.add(meetingId, body.userIds) })

    @DeleteMapping("/api/v1/meetings/{meetingId}/invitees/{userId}")
    @SignedIn
    @Operation(operationId = "removeRoomInvitee", summary = "Take an invitee off a review room: their access ends at once")
    fun remove(
        @PathVariable meetingId: UUID,
        @PathVariable userId: UUID,
    ): ResponseEntity<RoomInviteesResponse> = answer(calls.write { invitees.remove(meetingId, userId) })

    private fun answer(views: List<RoomInviteeView>): ResponseEntity<RoomInviteesResponse> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(RoomInviteesResponse(views.map { RoomInviteeResponse(it.userId, it.name, it.member, it.addedAt, it.removedAt) }))
}
