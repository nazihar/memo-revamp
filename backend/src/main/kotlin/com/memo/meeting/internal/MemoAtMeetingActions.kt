package com.memo.meeting.internal

import com.memo.common.authz.ForbiddenException
import com.memo.common.tenant.TenantContext
import com.memo.common.web.refuseIf
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.memo.MemoAtMeetings
import com.memo.notification.NotificationKind
import com.memo.org.OrgDirectory
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.util.UUID

/** How often an organiser may remind the people who decide on a memo: once a day, on the organisation's calendar. */
@Component
class ItemMemoReminders(
    private val store: ItemMemoStore,
    private val org: OrgDirectory,
) {
    fun due(row: ItemMemoRow): Boolean {
        val zone = org.zone()
        return row.remindedAt?.let { it.atZone(zone).toLocalDate() < store.now().atZone(zone).toLocalDate() } ?: true
    }
}

/**
 * What is done about a memo on the agenda of a meeting without a committee (ADR-0086): one who may share the memo answers
 * whether the people named may read its papers there; the organiser reminds them, and tells the people of a change. Inside a
 * tenant transaction, under the agenda's lock, so two answers follow each other and the first one counts.
 */
@Service
class MemoAtMeetingActions(
    private val guard: MeetingGuard,
    private val meetings: MeetingStore,
    private val agendas: AgendaStore,
    private val store: ItemMemoStore,
    private val access: ItemMemoAccess,
    private val memos: MemoAtMeetings,
    private val reminders: ItemMemoReminders,
    private val notifier: MemoMeetingNotifier,
    private val writes: AgendaWrites,
    private val events: ApplicationEventPublisher,
) {
    /** [allow]s, or not, those of [people] (null: everyone asked for) to read [memoId]'s papers on item [itemId]. */
    fun answer(
        memoId: UUID,
        itemId: UUID,
        allow: Boolean,
        people: List<UUID>?,
    ) {
        requireSharer(memoId)
        val row = store.ofMemo(memoId)[itemId] ?: throw MeetingNotFoundException("item")
        agendas.lock(row.meetingId)
        val meeting = checkNotNull(meetings.find(row.meetingId)) { "meeting ${row.meetingId}" }
        refuseIf(AgendaChanges.of(meeting.status) == AgendaChanges.NONE, "FROZEN") { "The meeting is over." }
        val waiting = access.people(meeting, listOf(row)).getValue(itemId).waiting
        val asked = people?.toSet()?.intersect(waiting) ?: waiting
        val me = checkNotNull(actorOrNull())
        val reached = store.answer(itemId, asked, me, if (allow) MemoConsent.ALLOWED else MemoConsent.REFUSED)
        refuseIf(reached.isEmpty(), "ALREADY_ANSWERED") { "Someone has already answered." }
        access.record(if (allow) "memo.meeting.allowed" else "memo.meeting.refused", row, reached)
        notifier.meeting(NotificationKind.MEETING_MEMO_ANSWERED, meeting, setOfNotNull(meeting.organiserId))
        events.publishEvent(MeetingChanged(TenantContext.current().value, meeting.id, MeetingChange.MEMO))
    }

    /** 404 for someone who cannot read the memo, 403 for a reader who may not share it. */
    private fun requireSharer(memoId: UUID) {
        val held = memos.forAgenda(memoId) ?: throw MeetingNotFoundException("memo")
        if (!held.mayShare) throw ForbiddenException(null)
    }

    /** Asks again for those still waiting on [itemId]: its author, or everyone who may share it when the author left. */
    fun remind(
        meetingId: UUID,
        itemId: UUID,
    ) {
        val (meeting, row) = organised(meetingId, itemId)
        val standing = memos.standing(row.memoId)
        refuseIf(standing == null || standing.withdrawn, "MEMO_WITHDRAWN") { "This memo was withdrawn." }
        val waiting = access.people(meeting, listOf(row)).getValue(itemId).waiting
        refuseIf(waiting.isEmpty(), "NOBODY_WAITS") { "Nobody is waiting for an answer." }
        refuseIf(!reminders.due(row), "REMINDED") { "You have already reminded them today." }
        val sharers = memos.sharers(row.memoId)
        val author = setOfNotNull(standing?.authorId).intersect(sharers)
        store.update(row.copy(remindedAt = store.now()))
        notifier.asked(meeting, row.memoId, notifier.reachable(author).ifEmpty { sharers })
        writes.record("meeting.agenda.memo_reminded", meetingId, after = mapOf("itemId" to itemId.toString()))
    }

    /** "Tell them": the people who read the memo's papers on [itemId] hear once that they changed. */
    fun tell(
        meetingId: UUID,
        itemId: UUID,
    ) {
        val (meeting, row) = organised(meetingId, itemId)
        refuseIf(row.changedAt == null, "NOT_CHANGED") { "The memo has not changed since the agenda went out." }
        refuseIf(row.toldAt != null, "ALREADY_TOLD") { "They were already told." }
        val told = access.people(meeting, listOf(row)).getValue(itemId).reading
        store.update(row.copy(toldAt = store.now()))
        notifier.meeting(NotificationKind.MEETING_MEMO_CHANGED, meeting, told)
        writes.record("meeting.agenda.memo_told", meetingId, after = mapOf("itemId" to itemId.toString(), "people" to told.size))
    }

    /** The meeting the actor organises and the memo on its [itemId], once they may read it, under the agenda's lock. */
    private fun organised(
        meetingId: UUID,
        itemId: UUID,
    ): Pair<MeetingRow, ItemMemoRow> {
        guard.requireOrganised(meetingId)
        agendas.lock(meetingId)
        val meeting = guard.requireOrganised(meetingId)
        val row = store.ofMeetings(listOf(meetingId))[itemId] ?: throw MeetingNotFoundException("item")
        refuseIf(AgendaChanges.of(meeting.status) == AgendaChanges.NONE, "FROZEN") { "The meeting is over." }
        refuseIf(!access.openTo(checkNotNull(actorOrNull()), row), "MEMO_CLOSED") { "This item's memo is not open to you." }
        return meeting to row
    }
}
