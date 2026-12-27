package com.memo.meeting.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.Clearances
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.identity.UserStatus
import com.memo.identity.UserSummaries
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Guests (design E03 §1.1): people in attendance for the whole meeting who are not on the roster, for example the CFO at
 * ALCO. Added and removed by the meeting's secretaries until it is held; a removal records its time, never a deletion.
 * Each change locks the meeting, recomputes the audience and is audited on the meeting.
 */
@Service
class MeetingGuests(
    private val store: AudienceStore,
    private val guard: MeetingGuard,
    private val audience: MeetingAudience,
    private val users: UserSummaries,
    private val clearances: Clearances,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
) {
    /** Everyone in [people] who cannot be a guest of [meeting], each at their place in the list ("people[2]"). */
    fun check(
        meeting: MeetingRow,
        people: List<UUID>,
    ) = requireNoProblems(people.flatMapIndexed { at, person -> problems(meeting, person, "people[$at]") })

    private fun problems(
        meeting: MeetingRow,
        userId: UUID,
        field: String,
    ): List<FieldProblem> {
        val user = users.of(userId)?.takeIf { it.status == UserStatus.ACTIVE }
        val rank = clearances.rankOf(listOf(userId))[userId] ?: 0
        val level = clearances.level(meeting.classificationId)?.rank ?: 0
        return listOfNotNull(
            FieldProblem(field, "unknown", "No such active user.").takeIf { user == null },
            FieldProblem(field, "ORGANISER", "The organiser is always at their own meeting.").takeIf { userId == meeting.organiserId },
            FieldProblem(field, "CLASSIFICATION", "Not cleared for this meeting's classification.")
                .takeIf { user != null && rank < level },
        )
    }

    fun add(
        meetingId: UUID,
        userId: UUID,
        note: String?,
    ): MeetingRow {
        val meeting = guard.lockManaged(meetingId)
        MeetingAction.GUESTS.next(meeting)
        val text = note?.trim()?.ifEmpty { null }
        requireNoProblems(problems(meeting, userId, "userId") + listOfNotNull(MeetingFields.tooLong("note", text, MeetingFields.MAX_NOTE)))
        // As many as may be named when it is made (ADR-0085); a committee's guests have no such limit.
        val full = meeting.open && store.guests(meeting.id).size >= OpenMeetingLifecycle.MAX_PEOPLE
        requireNoProblems(
            listOfNotNull(FieldProblem("userId", "TOO_MANY", "At most ${OpenMeetingLifecycle.MAX_PEOPLE} people.").takeIf { full }),
        )
        val added = store.addGuest(ids.next(), meeting.id, userId, text, actorOrNull())
        refuseIf(!added, "ALREADY_GUEST") { "This person is already a guest of the meeting." }
        audit.record(
            "meeting.guest_added",
            MeetingLifecycle.OBJECT_TYPE,
            meeting.id.toString(),
            after = meeting.auditable(mapOf("userId" to userId.toString(), "note" to text)),
        )
        audience.recompute(meeting)
        events.publishEvent(MeetingChanged(TenantContext.current().value, meeting.id, MeetingChange.GUESTS))
        return meeting
    }

    fun remove(
        meetingId: UUID,
        userId: UUID,
    ): MeetingRow {
        val meeting = guard.lockManaged(meetingId)
        MeetingAction.GUESTS.next(meeting)
        if (!store.removeGuest(meeting.id, userId, actorOrNull())) throw MeetingNotFoundException("guest")
        audit.record(
            "meeting.guest_removed",
            MeetingLifecycle.OBJECT_TYPE,
            meeting.id.toString(),
            before =
                mapOf("userId" to userId.toString()),
        )
        audience.recompute(meeting)
        events.publishEvent(MeetingChanged(TenantContext.current().value, meeting.id, MeetingChange.GUESTS))
        return meeting
    }
}
