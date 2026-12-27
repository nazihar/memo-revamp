package com.memo.meeting.internal

import com.memo.common.authz.SignedIn
import com.memo.common.web.ifMatchVersion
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
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class TakeToMeetingRequest(
    /** A meeting the actor organises, or of a committee whose secretary they are. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
)

data class TakenToMeetingResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
)

data class MemoMeetingAnswerRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val allow: Boolean,
    /** The people the answer is for, as they were shown; someone asked for since then stays asked for. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val people: List<UUID>,
)

/** A memo at meetings, from the memo's page (ADR-0086): 404 for whoever cannot read the memo. */
@RestController
@Tag(name = "meeting")
class MemoMeetingsController(
    private val memoMeetings: MemoMeetings,
    private val actions: MemoAtMeetingActions,
    private val taking: MemoTaking,
    private val calls: AgendaCalls,
    private val idempotency: Idempotency,
) {
    @GetMapping("/api/v1/memos/{memoId}/meetings")
    @SignedIn
    @Operation(operationId = "listMemoMeetings", summary = "The meetings a memo is on, as far as the reader may know")
    fun list(
        @PathVariable memoId: UUID,
    ): ResponseEntity<MemoMeetingsResponse> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(calls.read { memoMeetings.of(memoId) })

    @PostMapping("/api/v1/memos/{memoId}/meetings")
    @SignedIn
    @Operation(operationId = "takeMemoToMeeting", summary = "Put a memo on the agenda of a meeting the actor runs")
    fun take(
        @PathVariable memoId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: TakeToMeetingRequest,
    ): ResponseEntity<TakenToMeetingResponse> {
        calls.write {
            idempotency.once("memo.meeting.take", key, fingerprint("$memoId\n${body.meetingId}")) {
                taking.take(memoId, body.meetingId).toString()
            }
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(TakenToMeetingResponse(body.meetingId))
    }

    @PostMapping("/api/v1/memos/{memoId}/meetings/{itemId}/answer")
    @SignedIn
    @Operation(
        operationId = "answerMemoMeeting",
        summary = "Allow people at a meeting to read the memo's papers there, or not: its author, a co-author or an approver",
    )
    fun answer(
        @PathVariable memoId: UUID,
        @PathVariable itemId: UUID,
        @RequestBody body: MemoMeetingAnswerRequest,
    ): ResponseEntity<MemoMeetingsResponse> =
        ResponseEntity.ok(
            calls.write {
                actions.answer(memoId, itemId, body.allow, body.people)
                memoMeetings.of(memoId)
            },
        )
}

/** The memos on the agenda that someone about to be invited could not read, and who would be asked. */
data class GuestMemosResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val count: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val authors: List<PersonResponse>,
)

/** The memo on an item, for the organiser of a meeting without a committee (ADR-0086). Each answers the whole draft. */
@RestController
@Tag(name = "meeting")
class ItemMemoController(
    private val actions: MemoAtMeetingActions,
    private val memos: AgendaMemos,
    private val views: ItemMemoViews,
    private val calls: AgendaCalls,
) {
    @GetMapping("/api/v1/meetings/{meetingId}/guests/{userId}/memos")
    @SignedIn
    @Operation(operationId = "listGuestMemos", summary = "The memos on the agenda somebody about to be invited cannot read yet")
    fun guest(
        @PathVariable meetingId: UUID,
        @PathVariable userId: UUID,
    ): ResponseEntity<GuestMemosResponse> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(calls.read { views.guest(meetingId, userId) })

    @PostMapping("/api/v1/meetings/{meetingId}/items/{itemId}/memo/remind")
    @SignedIn
    @Operation(operationId = "remindAboutMemo", summary = "Remind the memo's author that people wait to read it, once a day")
    fun remind(
        @PathVariable meetingId: UUID,
        @PathVariable itemId: UUID,
    ): ResponseEntity<AgendaDraftResponse> = calls.changed(meetingId) { actions.remind(meetingId, itemId) }

    @PostMapping("/api/v1/meetings/{meetingId}/items/{itemId}/memo/tell")
    @SignedIn
    @Operation(operationId = "tellAboutMemoChange", summary = "Tell the readers of the memo's papers that they changed, once")
    fun tell(
        @PathVariable meetingId: UUID,
        @PathVariable itemId: UUID,
    ): ResponseEntity<AgendaDraftResponse> = calls.changed(meetingId) { actions.tell(meetingId, itemId) }

    @PostMapping("/api/v1/meetings/{meetingId}/items/{itemId}/memo/keep")
    @SignedIn
    @Operation(operationId = "keepItemWithoutMemo", summary = "Keep a withdrawn memo's item as a plain item, without its papers")
    fun keep(
        @PathVariable meetingId: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<AgendaDraftResponse> {
        val version = ifMatchVersion(ifMatch)
        return calls.changed(meetingId) { memos.keep(meetingId, itemId, version) }
    }
}
