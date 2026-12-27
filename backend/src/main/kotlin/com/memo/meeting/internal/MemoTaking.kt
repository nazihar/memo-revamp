package com.memo.meeting.internal

import org.springframework.stereotype.Service
import java.util.UUID

/** Takes a memo to a meeting from the memo's own page (ADR-0086, board 1): the agenda is started if it was not. */
@Service
class MemoTaking(
    private val guard: MeetingGuard,
    private val agendas: AgendaStore,
    private val start: AgendaStart,
    private val items: AgendaItems,
) {
    /** Puts [memoId] on the agenda of [meetingId], as it stands now; the new item. */
    fun take(
        memoId: UUID,
        meetingId: UUID,
    ): UUID {
        guard.requireManaged(meetingId)
        if (agendas.find(meetingId) == null) start.start(meetingId, AgendaOrigin.TEMPLATE, null)
        val version = checkNotNull(agendas.find(meetingId)) { "agenda $meetingId" }.version
        return items.add(meetingId, version, ItemInput(ItemKind.ITEM, memoId = memoId))
    }
}
