package com.memo.meeting.internal.formal

import com.memo.audit.AuditLog
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.internal.MeetingLifecycle
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.actorOrNull
import com.memo.meeting.internal.auditable
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.util.UUID

/** How a request to a committee ends, and what the audit keeps of it: ids, and every text as a hash (ADR-0085, ADR-0088). */
@Component
class CommitteeRequestLog(
    private val store: CommitteeRequestStore,
    private val meetings: MeetingStore,
    private val audit: AuditLog,
) {
    fun pending(meetingId: UUID): CommitteeRequestRow? = store.of(meetingId).firstOrNull { it.status == CommitteeRequestStatus.PENDING }

    fun answer(row: CommitteeRequestRow) {
        if (!store.answer(row)) throw ConcurrentModificationException("committee request ${row.id}", row.version)
    }

    fun withdraw(
        meeting: MeetingRow,
        row: CommitteeRequestRow,
    ) {
        answer(row.copy(status = CommitteeRequestStatus.WITHDRAWN, answeredBy = actorOrNull()))
        record("meeting.committee_request_withdrawn", meeting, row)
    }

    /**
     * A question about a draft is over once its invitation went out or it was discarded, and any question once the meeting
     * was called off or has a new organiser, who did not ask it.
     */
    @EventListener
    fun onMeetingChanged(event: MeetingChanged) {
        if (event.change !in ENDS_A_DRAFTS && event.change !in ENDS_ANY) return
        val row = pending(event.meetingId) ?: return
        if (row.kind == CommitteeRequestKind.BECOME || event.change in ENDS_ANY) {
            withdraw(checkNotNull(meetings.find(event.meetingId)), row)
        }
    }

    fun record(
        action: String,
        meeting: MeetingRow,
        row: CommitteeRequestRow,
        extra: Map<String, Any?> = emptyMap(),
    ) = audit.record(
        action,
        MeetingLifecycle.OBJECT_TYPE,
        meeting.id.toString(),
        after =
            meeting.auditable(
                mapOf("requestId" to row.id.toString(), "forumId" to row.forumId.toString(), "kind" to row.kind.name) + extra,
            ),
    )

    private companion object {
        val ENDS_ANY = setOf(MeetingChange.CANCELLED, MeetingChange.ORGANISER)
        val ENDS_A_DRAFTS = setOf(MeetingChange.SCHEDULED)
    }
}
