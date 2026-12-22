package com.memo.room.internal

import com.memo.common.authz.SignedIn
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.RoomPolicy
import com.memo.room.SignOffChoice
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
import java.time.Instant
import java.util.UUID

/** An invitee's sign-off on a matter: a comment (1 to 4,000 characters) is required to comment or decline. */
data class SignOffRequest(
    val choice: SignOffChoice,
    val comment: String? = null,
)

data class SignOffResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val choice: SignOffChoice,
    val comment: String?,
    /** The agenda revision it was given on. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val revision: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
)

data class MySignOffResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val choice: SignOffChoice,
    val comment: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val revision: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
)

data class RoomMatterResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    val number: String?,
    /** Absent where the caller does not see it. */
    val title: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val access: MatterAccess,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mayReview: Boolean,
    val mine: MySignOffResponse?,
    /**
     * The revision in which the matter's papers last changed (or it was first published); absent in a draft. A sign-off on
     * an earlier revision was given on other papers.
     */
    val changedInRevision: Int?,
)

data class RoomCountsResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val approve: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val comment: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val decline: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val pending: Int,
)

data class RoomSummaryResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    /** The committee's id. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val forumId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: RoomState,
    val label: String?,
    val title: String?,
    /** The committee's name. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val committee: String,
    /** The room's clock. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    val opensAt: Instant?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val closesAt: Instant,
    /** When it was withdrawn or closed; absent while a draft or open. */
    val endedAt: Instant?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val policy: RoomPolicy,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<RoomMatterResponse>,
    /** The secretaries' and chair's only. */
    val counts: RoomCountsResponse?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mayManage: Boolean,
    /** The last "Remind now" (the secretaries' and chair's only): when, and how many it reminded. */
    val reminded: RemindReviewersResponse?,
    /** The caller may read others' sign-offs: the tracker, `counts` and `reminded` (a secretary in office or the chair). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val canSeeSignOffs: Boolean,
    /** The caller is an invitee with a matter to sign off on now, or their own sign-offs to show (an invited officer too). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mySignOff: Boolean,
)

data class TrackerEntryResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val choice: SignOffChoice,
    val comment: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val revision: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
)

data class TrackerRowResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: TrackerState,
    val comment: String?,
    val revision: Int?,
    val at: Instant?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val history: List<TrackerEntryResponse>,
)

data class TrackerMatterResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    val number: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val rows: List<TrackerRowResponse>,
    /** As the room summary's `changedInRevision`. */
    val changedInRevision: Int?,
)

data class TrackerResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<TrackerMatterResponse>,
)

data class MyRoomResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    val label: String?,
    val title: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val committee: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val closesAt: Instant,
    /** The room's clock. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val pending: Int,
)

data class MyRoomsResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val rooms: List<MyRoomResponse>,
)

data class ForumRoomResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    val label: String?,
    val title: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: RoomState,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val closesAt: Instant,
    /** The room's clock. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    val invitees: Int?,
    val signedOff: Int?,
)

data class ForumRoomsResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val rooms: List<ForumRoomResponse>,
)

data class RemindReviewersResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val reminded: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
)

/**
 * Review rooms' sign-offs and reads (Phase 5 E09 design §3). A sign-off needs an `Idempotency-Key` (the same key twice is
 * one sign-off) and is rate-limited per person; every answer is `no-store`. A room the caller does not see is 404.
 */
@RestController
@Tag(name = "room")
class RoomController(
    private val signOffs: SignOffs,
    private val reads: RoomReads,
    private val reminders: RoomReminders,
    private val store: SignOffStore,
    private val transactions: TenantTransactions,
    private val idempotency: Idempotency,
    private val limiter: RateLimiter,
    private val json: JsonMapper,
) {
    @PostMapping("/api/v1/meetings/{meetingId}/items/{itemId}/sign-offs")
    @SignedIn
    @Operation(
        operationId = "signOffRoomMatter",
        summary = "Approve, comment on or decline a matter of an open review room (an invitee who sees it in full)",
    )
    fun signOff(
        @PathVariable meetingId: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: SignOffRequest,
    ): ResponseEntity<SignOffResponse> {
        limiter.consume(RateLimit.ROOM_SIGNOFF_PER_USER, "${TenantContext.current()}:${actor()}")
        val row =
            transactions.inTenant(TenantContext.current()) {
                val request = fingerprint("$meetingId\n$itemId\n${json.writeValueAsString(body)}")
                val id =
                    idempotency.once("room.signoff", key, request) {
                        signOffs.signOff(meetingId, itemId, SignOffInput(body.choice, body.comment), key).id.toString()
                    }
                checkNotNull(store.find(UUID.fromString(id))) { "sign-off $id" }
            }
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .cacheControl(CacheControl.noStore())
            .body(SignOffResponse(row.id, row.itemId, row.choice, row.comment, row.revision, row.createdAt))
    }

    @PostMapping("/api/v1/meetings/{meetingId}/remind-reviewers")
    @SignedIn
    @Operation(
        operationId = "remindRoomReviewers",
        summary = "Remind the invitees of an open review room who have a matter pending (its secretaries, once an hour)",
    )
    fun remind(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<RemindReviewersResponse> {
        val done = transactions.inTenant(TenantContext.current()) { reminders.remind(meetingId) }
        return ok(RemindReviewersResponse(done.reminded, done.at))
    }

    @GetMapping("/api/v1/meetings/{meetingId}/room")
    @SignedIn
    @Operation(
        operationId = "getReviewRoom",
        summary = "A review room's summary: its matters, what the caller may review and their own sign-offs",
    )
    fun summary(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<RoomSummaryResponse> = ok(read { reads.summary(meetingId) }.response())

    @GetMapping("/api/v1/meetings/{meetingId}/room/sign-offs")
    @SignedIn
    @Operation(operationId = "getReviewRoomTracker", summary = "Every invitee's sign-off on each matter of a review room (its officers)")
    fun tracker(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<TrackerResponse> =
        ok(
            TrackerResponse(
                read { reads.tracker(meetingId) }.map { m ->
                    TrackerMatterResponse(
                        m.itemId,
                        m.number,
                        m.rows.map { r ->
                            TrackerRowResponse(
                                r.userId,
                                r.name,
                                r.state,
                                r.comment,
                                r.revision,
                                r.at,
                                r.history.map { TrackerEntryResponse(it.choice, it.comment, it.revision, it.at) },
                            )
                        },
                        m.changedInRevision,
                    )
                },
            ),
        )

    @GetMapping("/api/v1/me/review-rooms")
    @SignedIn
    @Operation(operationId = "listMyReviewRooms", summary = "The open review rooms I am invited to, by closing time")
    fun mine(): ResponseEntity<MyRoomsResponse> =
        ok(
            MyRoomsResponse(
                read { reads.mine() }.map {
                    MyRoomResponse(
                        it.meetingId,
                        it.label,
                        it.title,
                        it.committee,
                        it.closesAt,
                        it.timeZone,
                        it.pending,
                    )
                },
            ),
        )

    @GetMapping("/api/v1/forums/{forumId}/review-rooms")
    @SignedIn
    @Operation(
        operationId = "listForumReviewRooms",
        summary = "A committee's review rooms, newest first: all for its officers, the open ones I am invited to otherwise",
    )
    fun ofForum(
        @PathVariable forumId: UUID,
        @RequestParam(required = false) state: Set<RoomState>?,
    ): ResponseEntity<ForumRoomsResponse> =
        ok(
            ForumRoomsResponse(
                read { reads.ofForum(forumId, state.orEmpty()) }.map {
                    ForumRoomResponse(it.meetingId, it.label, it.title, it.state, it.closesAt, it.timeZone, it.invitees, it.signedOff)
                },
            ),
        )

    private fun <T> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)

    private fun <T : Any> ok(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)

    private fun RoomSummary.response() =
        RoomSummaryResponse(
            meetingId = meetingId,
            forumId = forumId,
            state = state,
            label = label,
            title = title,
            committee = committee,
            timeZone = timeZone,
            opensAt = opensAt,
            closesAt = closesAt,
            endedAt = endedAt,
            policy = policy,
            items =
                items.map { m ->
                    RoomMatterResponse(
                        m.itemId,
                        m.number,
                        m.title,
                        m.access,
                        m.mayReview,
                        m.mine?.let { MySignOffResponse(it.choice, it.comment, it.revision, it.at) },
                        m.changedInRevision,
                    )
                },
            counts = counts?.let { RoomCountsResponse(it.approve, it.comment, it.decline, it.pending) },
            mayManage = mayManage,
            reminded = reminded?.let { RemindReviewersResponse(it.reminded, it.at) },
            canSeeSignOffs = canSeeSignOffs,
            mySignOff = mySignOff,
        )
}
