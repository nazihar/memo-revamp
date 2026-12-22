package com.memo.room.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.StepUpCheck
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.RefusedException
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.RoomPolicy
import com.memo.identity.SecurityLimit
import com.memo.identity.SecuritySettings
import com.memo.meeting.MeetingRef
import com.memo.meeting.MeetingStatus
import com.memo.meeting.MeetingView
import com.memo.meeting.MeetingViewers
import com.memo.meeting.ReviewRooms
import com.memo.room.RoomSignedOff
import com.memo.room.SignOffChoice
import org.springframework.context.ApplicationEventPublisher
import org.springframework.dao.DuplicateKeyException
import org.springframework.stereotype.Service
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/** What an invitee sends to sign off on a matter: a comment is required to comment or decline. */
data class SignOffInput(
    val choice: SignOffChoice,
    val comment: String?,
)

/**
 * Sign-offs (Phase 5 E09 design §1.2, §1.3): an invitee's position on one matter of an open review room, insert-only; a
 * later one supersedes the earlier one. Accepted only while the room is open (409 `ROOM_NOT_OPEN`), from a current invitee
 * who sees the matter in full and is not recused from it (403 `NOT_ELIGIBLE`; 404 for anyone who does not see the room or
 * the matter), with a fresh second factor when the committee type asks for it (`rooms.stepUpToSignOff`). Two at once on
 * the same earlier one: one wins, the other answers 409 `SIGNOFF_CONFLICT`. Audited as `room.signoff` with the comment's
 * SHA-256 only, and [RoomSignedOff] published, in the sign-off's transaction. Nobody signs off for another.
 */
@Service
class SignOffs(
    private val rooms: ReviewRooms,
    private val viewers: MeetingViewers,
    private val store: SignOffStore,
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val stepUp: StepUpCheck,
    private val security: SecuritySettings,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
    private val clock: Clock,
) {
    fun signOff(
        meetingId: UUID,
        itemId: UUID,
        input: SignOffInput,
        key: String?,
    ): SignOffRow {
        val me = actor()
        val view = reviewer(rooms.room(meetingId) ?: throw RoomNotFoundException(), itemId, me)
        // Then read again with a share lock (review N2: only once the actor may sign off): closing the room waits for this
        // sign-off, and a sign-off never lands after the close or the closing time.
        val room = rooms.shared(meetingId)?.takeIf { rooms.isOpen(it) } ?: throw notOpen()
        val comment = input.comment?.trim()?.ifEmpty { null }
        requireNoProblems(
            listOfNotNull(
                FieldProblem("comment", "REQUIRED", "Say why you comment or decline.")
                    .takeIf { comment == null && input.choice != SignOffChoice.APPROVE },
                FieldProblem("comment", "LENGTH", "At most $MAX_COMMENT characters.").takeIf { (comment?.length ?: 0) > MAX_COMMENT },
            ),
        )
        if (policy(room).stepUpToSignOff) stepUp.require(window())
        val previous = store.latest(meetingId, itemId, me)
        val row =
            SignOffRow(
                id = ids.next(),
                meetingId = meetingId,
                itemId = itemId,
                userId = me,
                revision = view.agenda.revision,
                choice = input.choice,
                comment = comment,
                supersedesId = previous?.id,
                stepUpAt = stepUp.provenAt(),
                idempotencyKey = key,
                createdAt = now(),
            )
        insert(row)
        audit.record(
            "room.signoff",
            "meeting",
            meetingId.toString(),
            after =
                mapOf(
                    "itemId" to itemId.toString(),
                    "choice" to row.choice.name,
                    "revision" to row.revision,
                    "commentSha256" to comment?.let(::sha256),
                    "supersedes" to row.supersedesId?.toString(),
                    "stepUpAt" to row.stepUpAt?.toString(),
                ),
        )
        events.publishEvent(RoomSignedOff(TenantContext.current().value, meetingId, itemId, me, row.id))
        return row
    }

    /**
     * The actor's view of the open [room] if they may sign off on [itemId]. Those who knew the room (its officers, its
     * invitees) learn it is not open; anyone else that there is none. A matter they do not see at all is not there for
     * them; one they see without being able to review it is refused.
     */
    private fun reviewer(
        room: MeetingRef,
        itemId: UUID,
        me: UUID,
    ): MeetingView {
        // Open until its closing time, whether or not the close has run (review S3).
        val open = rooms.isOpen(room)
        val view = viewers.find(room.id)
        // A draft is invisible to its invitees (review N1): they learn nothing of it, not even that it is not open.
        val knew = view != null || (room.status != MeetingStatus.DRAFT && rooms.invited(room.id, me))
        if (!open && knew) throw notOpen()
        val seen = view?.takeIf { open }
        val problem =
            when {
                seen == null -> RoomNotFoundException()
                seen.agenda.item(itemId)?.published != true || itemId !in seen.lines -> RoomNotFoundException("matter")
                !rooms.eligible(seen, itemId, rooms.invited(room.id, me)) -> SignOffNotEligibleException()
                else -> null
            }
        if (problem != null) throw problem
        return checkNotNull(seen)
    }

    /** Inserts [row]; a sign-off by the same person on the same matter at the same moment is a 409 (the unique indexes). */
    private fun insert(row: SignOffRow) {
        try {
            store.insert(row)
        } catch (_: DuplicateKeyException) {
            throw RefusedException("SIGNOFF_CONFLICT", "Your sign-off on this matter changed at the same time: look again and retry.")
        }
    }

    /** The pinned type version's room policy (the defaults when it has none). */
    fun policy(room: MeetingRef): RoomPolicy {
        val forum = directory.forum(room.forumId) ?: return RoomPolicy()
        return policies.version(forum.typeId, room.typeVersion)?.rooms ?: RoomPolicy()
    }

    private fun notOpen() = RefusedException("ROOM_NOT_OPEN", "This review room is not open: sign-offs are taken only while it is.")

    private fun window(): Duration = Duration.ofMinutes(security.int(SecurityLimit.APPROVAL_STEP_UP_MINUTES).toLong())

    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)

    companion object {
        const val MAX_COMMENT = 4000

        fun sha256(text: String): String =
            MessageDigest
                .getInstance("SHA-256")
                .digest(text.toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
    }
}
