package com.memo.meeting.internal.formal

import com.memo.audit.AuditLog
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.refuseIf
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingKind
import com.memo.meeting.internal.AgendaGuard
import com.memo.meeting.internal.AudienceSource
import com.memo.meeting.internal.AudienceStore
import com.memo.meeting.internal.MeetingAudience
import com.memo.meeting.internal.MeetingInput
import com.memo.meeting.internal.MeetingLifecycle
import com.memo.meeting.internal.MeetingPlace
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.OpenMeetingStore
import com.memo.meeting.internal.TimesInput
import com.memo.meeting.internal.actorOrNull
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The meeting a committee accepted (ADR-0088), by its secretary, the meeting's row locked by the caller: never below the
 * committee's level, its members in it, the people invited and the organiser its guests as far as their level allows.
 */
@Component
class CommitteeMeetings(
    private val meetings: MeetingStore,
    private val open: OpenMeetingStore,
    private val lifecycle: MeetingLifecycle,
    private val hosting: CommitteeHosting,
    private val agendas: CommitteeAgendas,
    private val agendaGuard: AgendaGuard,
    private val people: AudienceStore,
    private val audience: MeetingAudience,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
) {
    /** The draft [meeting] itself becomes [host]'s: its secretary runs it, the chair agrees its agenda. */
    fun become(
        meeting: MeetingRow,
        host: Hosting,
    ): MeetingRow {
        val agenda = checkNotNull(agendas.lock(meeting)) { "agenda ${meeting.id}" }
        val kept = hosting.kept(meeting, host)
        val made = open.becomeCommittees(meeting.id, host.forum.id, host.typeVersion, host.level)
        refuseIf(!made, "WRONG_STATE") { "The meeting changed meanwhile." }
        val after = checkNotNull(meetings.find(meeting.id))
        val by = actorOrNull()
        val invited = people.guests(meeting.id).map { it.userId }
        (invited - kept.guests.toSet()).forEach { people.removeGuest(meeting.id, it, by) }
        people.replace(meeting.id, AudienceSource.ORGANISER, emptyList())
        guests(after, kept.guests - invited.toSet(), by)
        agendas.become(after, agenda, kept.audience)
        audit.record(
            "meeting.made_formal",
            MeetingLifecycle.OBJECT_TYPE,
            meeting.id.toString(),
            before = MeetingLifecycle.audited(meeting),
            after = MeetingLifecycle.audited(after) + details(kept),
        )
        events.publishEvent(MeetingChanged(TenantContext.current().value, meeting.id, MeetingChange.UPDATED))
        return after
    }

    /** A new meeting of [host]'s at [times] that carries on from [meeting], which stays as it is, with its [items]. */
    fun carryOn(
        meeting: MeetingRow,
        items: List<UUID>,
        host: Hosting,
        times: TimesInput,
    ): MeetingRow {
        val place = MeetingPlace(meeting.title, meeting.mode, meeting.location, meeting.joinUrl, meeting.joinDetails)
        val made = lifecycle.create(host.forum.id, MeetingInput(MeetingKind.ORDINARY, place, host.level), times)
        val kept = hosting.kept(meeting, host, made.date)
        guests(made, kept.guests, actorOrNull())
        val went = agendas.carryOn(made, agendaGuard.system(meeting), items, host, kept.audience)
        audit.record(
            "meeting.carried_on",
            MeetingLifecycle.OBJECT_TYPE,
            made.id.toString(),
            after = mapOf("fromMeetingId" to meeting.id.toString(), "items" to went.size, "asked" to items.size) + details(kept),
        )
        return made
    }

    private fun guests(
        meeting: MeetingRow,
        added: Collection<UUID>,
        by: UUID?,
    ) {
        added.forEach { people.addGuest(ids.next(), meeting.id, it, null, by) }
        audience.recompute(meeting)
    }

    private fun details(kept: KeptPeople): Map<String, Any?> =
        mapOf("guests" to kept.guests.map { it.toString() }, "notKept" to kept.gone.map { it.toString() })
}
