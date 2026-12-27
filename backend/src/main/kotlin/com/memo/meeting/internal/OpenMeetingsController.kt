package com.memo.meeting.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.authz.SignedIn
import com.memo.common.web.etagOf
import com.memo.common.web.ifMatchVersion
import com.memo.forum.SubmissionPurpose
import com.memo.meeting.MeetingMode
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
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.time.LocalDateTime
import java.util.UUID

/** A first agenda item: its title, or a memo whose subject is its title unless one is sent, and what it is for. */
data class FirstItemRequest(
    val title: String? = null,
    val purpose: SubmissionPurpose? = null,
    /** A memo the organiser may read (ADR-0086). */
    val memoId: UUID? = null,
)

/** A meeting without a committee (ADR-0085): the person who sends it organises it. */
data class OpenMeetingRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val title: String,
    /** On the clock of [timeZone]. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: LocalDateTime,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val endsAt: LocalDateTime,
    /** An IANA zone name; null: the organisation's zone. */
    val timeZone: String? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mode: MeetingMode,
    /** Required in person and hybrid. */
    val location: String? = null,
    /** An `https` link; required online and hybrid. */
    val joinUrl: String? = null,
    val joinDetails: String? = null,
    /** Null: the organisation's lowest level; never above the organiser's clearance. */
    val classificationId: UUID? = null,
    /** The people invited. */
    val people: List<UUID> = emptyList(),
    /** The first agenda items, in order. */
    val items: List<FirstItemRequest> = emptyList(),
    /** Send the invitation at once; otherwise it is a draft only its organiser sees. */
    val send: Boolean = false,
)

data class AgreedRequest(
    /** At most 2,000 characters; null or blank: nothing was agreed. */
    val text: String? = null,
    /** Show it on the item's memo to everyone who reads the memo, once it is shared. */
    val showOnMemo: Boolean = false,
)

data class HandOverRequest(
    /** Someone invited to the meeting. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
)

data class HandOverPersonResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    /** False: the meeting cannot be passed to them. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val possible: Boolean,
)

/** A meeting whose organiser can no longer run it: its date and the people invited, and nothing else (ADR-0085). */
data class LeftMeetingResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val endsAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val people: List<HandOverPersonResponse>,
    /** Send as If-Match when passing it on. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Long,
)

/**
 * Meetings without a committee (ADR-0085): creating and sending one, what was agreed, and handing it over. Everything else
 * is the meeting endpoints'. Someone neither organising it nor invited gets 404 on all of them.
 */
@RestController
@Tag(name = "meeting")
class OpenMeetingsController(
    private val lifecycle: OpenMeetingLifecycle,
    private val agreements: MeetingAgreements,
    private val agreed: AgreedReads,
    private val organisers: OrganiserChanges,
    private val reads: MeetingReads,
    private val calls: MeetingCalls,
    private val agendaCalls: AgendaCalls,
    private val idempotency: Idempotency,
    private val json: JsonMapper,
) {
    @PostMapping("/api/v1/meetings")
    @SignedIn
    @Operation(operationId = "createOpenMeeting", summary = "Create a meeting without a committee, and send its invitation if asked")
    fun create(
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: OpenMeetingRequest,
    ): ResponseEntity<MeetingResponse> {
        val created =
            agendaCalls.write {
                val request = fingerprint(json.writeValueAsString(body))
                val id =
                    idempotency.once("meeting.create", key, request) {
                        val draft = lifecycle.create(body.input())
                        if (body.send) lifecycle.send(draft.id, draft.version)
                        draft.id.toString()
                    }
                reads.get(UUID.fromString(id))
            }
        return ResponseEntity.status(HttpStatus.CREATED).eTag(etagOf(created.version)).body(created)
    }

    @PostMapping("/api/v1/meetings/{meetingId}/send")
    @SignedIn
    @Operation(operationId = "sendMeetingInvitation", summary = "Schedule a meeting without a committee and publish its agenda in one step")
    fun send(
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<MeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        return calls.changed { lifecycle.send(meetingId, version) }
    }

    @GetMapping("/api/v1/meetings/{meetingId}/agreed")
    @SignedIn
    @Operation(operationId = "getMeetingAgreed", summary = "What was agreed at a meeting without a committee, as the viewer may read it")
    fun agreed(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<AgreedResponse> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(calls.read { agreed.of(meetingId) })

    @PutMapping("/api/v1/meetings/{meetingId}/items/{itemId}/agreed")
    @SignedIn
    @Operation(
        operationId = "writeMeetingAgreed",
        summary = "Write what was agreed on an item; once shared, a change is a correction that keeps the earlier wording",
    )
    fun write(
        @PathVariable meetingId: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: AgreedRequest,
    ): ResponseEntity<AgreedResponse> {
        val version = ifMatch?.let(::ifMatchVersion)
        val answer =
            agendaCalls.write {
                agreements.write(meetingId, itemId, version, body.text, body.showOnMemo)
                agreed.of(meetingId)
            }
        return ResponseEntity.ok(answer)
    }

    @PostMapping("/api/v1/meetings/{meetingId}/agreed/share")
    @SignedIn
    @Operation(operationId = "shareMeetingAgreed", summary = "Share what was agreed with everyone invited: they are told")
    fun share(
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<MeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        return calls.changed { agreements.share(meetingId, version) }
    }

    @PostMapping("/api/v1/meetings/{meetingId}/hand-over")
    @SignedIn
    @Operation(
        operationId = "handOverMeeting",
        summary = "Hand a meeting without a committee to someone invited, who organises it from now on",
    )
    fun handOver(
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: HandOverRequest,
    ): ResponseEntity<MeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        return calls.changed { organisers.handOver(meetingId, version, body.userId) }
    }

    private fun OpenMeetingRequest.input() =
        OpenMeetingInput(
            MeetingPlace(title, mode, location, joinUrl, joinDetails),
            TimesInput(startsAt, endsAt, timeZone),
            classificationId,
            people,
            items.map { FirstItem(it.title, it.purpose, it.memoId) },
        )
}

/**
 * The meetings a person organises and can no longer run, as their account is closed or they are not cleared for them any
 * more (ADR-0085, board 7): an administrator passes each to someone invited to it, seeing its date and the people's names only.
 */
@RestController
@Tag(name = "meeting")
class LeftMeetingsController(
    private val organisers: OrganiserChanges,
    private val calls: MeetingCalls,
) {
    @GetMapping("/api/v1/admin/users/{userId}/left-meetings")
    @RequiresPermission(Permission.FORUMS_MANAGE)
    @Operation(
        operationId = "listLeftMeetings",
        summary = "Meetings without a committee whose organiser can no longer run them: date and people only",
    )
    fun list(
        @PathVariable userId: UUID,
    ): ResponseEntity<List<LeftMeetingResponse>> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(calls.read { organisers.left(userId).map { it.response() } })

    @PostMapping("/api/v1/admin/users/{userId}/left-meetings/{meetingId}/pass-on")
    @RequiresPermission(Permission.FORUMS_MANAGE)
    @Operation(operationId = "passOnMeeting", summary = "Pass a meeting whose organiser can no longer run it to someone invited to it")
    fun passOn(
        @PathVariable userId: UUID,
        @PathVariable meetingId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: HandOverRequest,
    ): ResponseEntity<LeftMeetingResponse> {
        val version = ifMatchVersion(ifMatch)
        val passed = calls.write { organisers.passOn(userId, meetingId, version, body.userId).response() }
        return ResponseEntity.ok().eTag(etagOf(passed.version)).body(passed)
    }

    private fun LeftMeeting.response() =
        LeftMeetingResponse(
            meetingId = meeting.id,
            startsAt = meeting.startsAt,
            endsAt = meeting.endsAt,
            timeZone = meeting.zone.id,
            people = people.map { HandOverPersonResponse(it.userId, it.name, it.possible) },
            version = meeting.version,
        )
}
