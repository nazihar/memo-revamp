package com.memo.meeting.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.forum.SubmissionPurpose
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import com.memo.org.OrgDirectory
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * A first agenda item of a new meeting, by its title or a memo (ADR-0086); without a [purpose], what its section's items are
 * usually for.
 */
data class FirstItem(
    val title: String?,
    val purpose: SubmissionPurpose? = null,
    val memoId: UUID? = null,
)

/** A new meeting without a committee: who is invited and the first agenda items, in one step (ADR-0085, board 2). */
data class OpenMeetingInput(
    val place: MeetingPlace,
    val times: TimesInput,
    /** Null: the organisation's lowest level. */
    val classificationId: UUID?,
    val people: List<UUID> = emptyList(),
    /** The first agenda items, in order. */
    val items: List<FirstItem> = emptyList(),
)

/**
 * A meeting without a committee (ADR-0085): anyone creates one and is its organiser. It has no chair to agree its agenda,
 * so sending the invitation schedules it and publishes the agenda in one step. Its other changes (editing, rescheduling,
 * starting, ending, cancelling, its agenda and papers) are the ones every meeting has. Inside a tenant transaction.
 */
@Service
class OpenMeetingLifecycle(
    private val store: MeetingStore,
    private val guard: MeetingGuard,
    private val lifecycle: MeetingLifecycle,
    private val guests: MeetingGuests,
    private val people: AudienceStore,
    private val audience: MeetingAudience,
    private val start: AgendaStart,
    private val agendas: AgendaStore,
    private val items: AgendaItems,
    private val publisher: AgendaPublisher,
    private val org: OrgDirectory,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
) {
    /** The actor's new meeting, a draft nobody else sees, with its agenda started. */
    fun create(input: OpenMeetingInput): MeetingRow {
        val organiser = actorOrNull() ?: throw ForbiddenException(null)
        val (place, placeProblems) = MeetingFields.place(input.place)
        val (resolved, timeProblems) = MeetingTimes.resolve(input.times.local(), org.zone())
        val level = input.classificationId ?: guard.openLevel()
        requireNoProblems(
            placeProblems + timeProblems +
                listOfNotNull(
                    MeetingFields.titled(place.title),
                    guard.classification(level, null),
                    FieldProblem("people", "TOO_MANY", "At most $MAX_PEOPLE people.").takeIf { input.people.size > MAX_PEOPLE },
                    AgendaRules.capProblem(1, input.items.size),
                ),
        )
        val at = checkNotNull(resolved)
        val row =
            MeetingRow(
                id = ids.next(),
                forumId = null,
                typeVersion = null,
                organiserId = organiser,
                kind = MeetingKind.ORDINARY,
                title = place.title,
                startsAt = at.startsAt,
                endsAt = at.endsAt,
                zone = at.zone,
                mode = place.mode,
                location = place.location,
                joinUrl = place.joinUrl,
                joinDetails = place.joinDetails,
                classificationId = level,
                number = null,
                numberYear = null,
                label = null,
                status = MeetingStatus.DRAFT,
                statusReason = null,
                createdBy = organiser,
                createdAt = store.now().toInstant(),
                version = 0,
            )
        val invited = input.people.distinct()
        guests.check(row, invited)
        store.insert(row)
        val created = checkNotNull(store.find(row.id))
        audit.record(
            "meeting.created",
            MeetingLifecycle.OBJECT_TYPE,
            row.id.toString(),
            after = MeetingLifecycle.audited(created),
        )
        events.publishEvent(MeetingChanged(TenantContext.current().value, row.id, MeetingChange.CREATED))
        audience.recompute(created)
        invited.forEach { guests.add(row.id, it, null) }
        start.start(row.id, AgendaOrigin.TEMPLATE, null)
        input.items.forEach {
            items.add(row.id, agendaVersion(row.id), ItemInput(ItemKind.ITEM, title = it.title, purpose = it.purpose, memoId = it.memoId))
        }
        return created
    }

    /** Sends the invitation: the draft [id] is scheduled and its agenda published as it stands, or neither. */
    fun send(
        id: UUID,
        version: Long,
    ): MeetingRow {
        val meeting = guard.requireOrganised(id)
        MeetingAction.SCHEDULE.next(meeting)
        refuseIf(people.guests(id).isEmpty(), "NOBODY_INVITED") { "Invite at least one person first." }
        lifecycle.schedule(id, version)
        // The invitation tells them: no second notice for the first agenda.
        publisher.publish(id, agendaVersion(id), note = null, notify = false)
        return checkNotNull(store.find(id))
    }

    private fun agendaVersion(id: UUID): Long = checkNotNull(agendas.find(id)) { "agenda $id" }.version

    companion object {
        /** As many as a review room takes; a larger circle is a committee's or an announcement. */
        const val MAX_PEOPLE = 100
    }
}
