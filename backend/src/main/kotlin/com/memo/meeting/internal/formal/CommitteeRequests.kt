package com.memo.meeting.internal.formal

import com.memo.common.authz.ForbiddenException
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.id.IdGenerator
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.identity.UserSummaries
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.AgendaGuard
import com.memo.meeting.internal.MeetingFields
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingNotFoundException
import com.memo.meeting.internal.MeetingNotifier
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.TimesInput
import com.memo.meeting.internal.actorOrNull
import com.memo.meeting.internal.requireNoProblems
import com.memo.notification.NotificationKind
import org.springframework.stereotype.Service
import java.util.UUID

/** What an organiser asks a committee: to hold their meeting, or one that carries on from it with [itemIds]. */
data class CommitteeAsk(
    val forumId: UUID,
    val message: String?,
    val itemIds: List<UUID> = emptyList(),
    /** The new meeting's, when the asker is the committee's secretary and it is a new one. */
    val times: TimesInput? = null,
)

/** What a committee would be asked about [meeting] as it stands: a draft becomes its own, after that a new one carries on. */
internal fun kindFor(meeting: MeetingRow): CommitteeRequestKind {
    refuseIf(meeting.status == MeetingStatus.CANCELLED, "WRONG_STATE") { "This meeting was cancelled." }
    return if (meeting.status == MeetingStatus.DRAFT) CommitteeRequestKind.BECOME else CommitteeRequestKind.CONTINUE
}

/**
 * Making a meeting without a committee formal (ADR-0088): its organiser asks a committee, whose secretary accepts or
 * declines; an organiser who is that secretary has the answer at once. Before the invitation went out the meeting itself
 * becomes the committee's; after it, the committee holds a new one that carries on from it and the first stays as it is.
 *
 * Every write takes the meeting's row first, so an answer, a withdrawal and the invitation follow each other. Inside a
 * tenant transaction.
 */
@Service
class CommitteeRequests(
    private val store: CommitteeRequestStore,
    private val meetings: MeetingStore,
    private val guard: MeetingGuard,
    private val hosting: CommitteeHosting,
    private val agendas: AgendaGuard,
    private val making: CommitteeMeetings,
    private val log: CommitteeRequestLog,
    private val notifier: MeetingNotifier,
    private val users: UserSummaries,
    private val ids: IdGenerator,
) {
    /** The actor asks for the meeting [meetingId] they organise; the request, answered already when they are its secretary. */
    fun ask(
        meetingId: UUID,
        ask: CommitteeAsk,
    ): UUID {
        val me = checkNotNull(actorOrNull())
        val meeting = organised(meetingId, me)
        val kind = kindFor(meeting)
        val host = hosting.asked(ask.forumId, meeting)
        val text = ask.message?.trim()?.ifEmpty { null }
        val items = if (kind == CommitteeRequestKind.CONTINUE) ask.itemIds.distinct() else emptyList()
        requireNoProblems(
            listOfNotNull(
                FieldProblem("forumId", "unknown", "No such active committee.").takeIf { host == null },
                MeetingFields.tooLong("message", text, MAX_MESSAGE),
                FieldProblem("itemIds", "unknown", "Not items of this meeting.").takeIf { !onAgenda(meetingId, items) },
            ),
        )
        checkNotNull(host)
        val secretaries = hosting.secretaries(host)
        refuseIf(secretaries.isEmpty(), "NO_SECRETARY") { "This committee has no secretary who could take the meeting." }
        refuseIf(log.pending(meetingId) != null, "ALREADY_ASKED") { "A committee has been asked already: withdraw that first." }
        val chosen = items + subItems(meetingId, items)
        val row = CommitteeRequestRow(ids.next(), meetingId, host.forum.id, kind, text, chosen, askedBy = me, askedAt = meeting.createdAt)
        store.insert(row)
        log.record("meeting.committee_asked", meeting, row, mapOf("message" to text, "items" to items.size))
        if (me in secretaries) {
            accept(meeting, row, host, ask.times)
        } else {
            val asker = mapOf("member" to users.of(me)?.displayName.orEmpty())
            secretaries.forEach { notifier.person(it, NotificationKind.MEETING_COMMITTEE_ASKED, meeting, host.forum, asker, MEETINGS) }
        }
        return row.id
    }

    /** The actor takes back what they asked of a committee for the meeting [meetingId]. */
    fun withdraw(meetingId: UUID) {
        val meeting = organised(meetingId, checkNotNull(actorOrNull()))
        val row = log.pending(meetingId)
        refuseIf(row == null, "NOT_ASKED") { "No committee is being asked: it was answered meanwhile." }
        log.withdraw(meeting, checkNotNull(row))
    }

    /** The committee's secretary takes the meeting of request [id], with [times] for a new one; the committee's meeting. */
    fun accept(
        id: UUID,
        version: Long,
        times: TimesInput?,
    ): UUID {
        val (meeting, row, host) = answering(id, version)
        val made = accept(meeting, row, host, times)
        val organiser = checkNotNull(meeting.organiserId)
        // The organiser is a guest now and sees it once its agenda goes out.
        notifier.person(organiser, NotificationKind.MEETING_COMMITTEE_ACCEPTED, made, host.forum, emptyMap(), MEETINGS)
        return made.id
    }

    /** The committee's secretary declines request [id] for a [reason] the organiser reads: the meeting stays as it was. */
    fun decline(
        id: UUID,
        version: Long,
        reason: String?,
    ) {
        val (meeting, row, host) = answering(id, version)
        val (text, problem) = MeetingFields.reason(reason)
        requireNoProblems(listOfNotNull(problem))
        log.answer(row.copy(status = CommitteeRequestStatus.DECLINED, answeredBy = actorOrNull(), reason = text))
        log.record("meeting.committee_declined", meeting, row, mapOf("reason" to text))
        val organiser = checkNotNull(meeting.organiserId)
        notifier.person(organiser, NotificationKind.MEETING_COMMITTEE_DECLINED, meeting, host.forum, emptyMap())
    }

    /** What waits for the actor's answer: requests to the committees they are a secretary of, cleared for the meeting. */
    fun waiting(forumIds: Collection<UUID>): List<Triple<MeetingRow, CommitteeRequestRow, Hosting>> {
        val rows = store.pending(forumIds)
        val asked = meetings.findAll(rows.map { it.meetingId }).associateBy { it.id }
        return rows.mapNotNull { row ->
            val meeting = asked.getValue(row.meetingId)
            hosting.now(row.forumId, meeting)?.takeIf { actorOrNull() in hosting.secretaries(it) }?.let { Triple(meeting, row, it) }
        }
    }

    private fun accept(
        meeting: MeetingRow,
        row: CommitteeRequestRow,
        host: Hosting,
        times: TimesInput?,
    ): MeetingRow {
        val made =
            if (row.kind == CommitteeRequestKind.BECOME) {
                refuseIf(meeting.status != MeetingStatus.DRAFT, "WRONG_STATE") { "The invitation went out meanwhile." }
                making.become(meeting, host, row.askedBy)
            } else {
                requireNoProblems(listOfNotNull(FieldProblem("startsAt", "REQUIRED", "Set the date.").takeIf { times == null }))
                making.carryOn(meeting, row, host, checkNotNull(times))
            }
        log.answer(row.copy(status = CommitteeRequestStatus.ACCEPTED, answeredBy = actorOrNull(), resultMeetingId = made.id))
        log.record("meeting.committee_accepted", meeting, row, mapOf("resultMeetingId" to made.id.toString()))
        return made
    }

    /** The request [id] at [version] with its meeting locked, for a secretary of its committee; 404 for anyone else. */
    private fun answering(
        id: UUID,
        version: Long,
    ): Triple<MeetingRow, CommitteeRequestRow, Hosting> {
        val asked = store.find(id)
        val meeting = asked?.let { meetings.lock(it.meetingId) }
        val host = meeting?.let { hosting.now(asked.forumId, it) }?.takeIf { actorOrNull() in hosting.secretaries(it) }
        if (host == null) throw MeetingNotFoundException("request")
        val row = checkNotNull(store.find(id))
        refuseIf(row.status != CommitteeRequestStatus.PENDING, "ANSWERED") { "This request was answered or withdrawn already." }
        if (row.version != version) throw ConcurrentModificationException("committee request $id", version)
        return Triple(meeting, row, host)
    }

    private fun organised(
        id: UUID,
        me: UUID,
    ): MeetingRow {
        guard.requireOrganised(id)
        val meeting = meetings.lock(id) ?: throw MeetingNotFoundException()
        if (meeting.organiserId != me) throw ForbiddenException(null)
        return meeting
    }

    private fun onAgenda(
        meetingId: UUID,
        items: List<UUID>,
    ): Boolean {
        val top =
            agendas
                .rows(meetingId)
                ?.items
                ?.filter { it.parentId == null }
                ?.map { it.id }
        return top.orEmpty().containsAll(items)
    }

    /** What is under [items] now: the request says exactly what goes, so nothing put there later goes along unasked. */
    private fun subItems(
        meetingId: UUID,
        items: List<UUID>,
    ): List<UUID> =
        agendas
            .rows(meetingId)
            ?.items
            .orEmpty()
            .filter { it.parentId in items }
            .map { it.id }

    private companion object {
        const val MAX_MESSAGE = 500

        /** Where a notice leads someone who does not see the meeting itself, or not yet. */
        const val MEETINGS = "/me/meetings"
    }
}
