package com.memo.meeting

import com.memo.meeting.internal.CirculationLifecycle
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Circulations for other modules (Phase 5 E05 T6, design §2): a circulation is a meeting of kind CIRCULATION; the voting
 * module ends it when its last vote closes, and the minutes module closes it once its decisions are numbered, released and
 * final. Inside the caller's tenant transaction; no access check (system steps). Created, circulated and withdrawn through
 * the meeting endpoints.
 */
@Component
class Circulations(
    private val lifecycle: CirculationLifecycle,
) {
    /**
     * [meetingId]'s last vote closed: SCHEDULED → HELD (409 `NOT_CIRCULATION`, `WRONG_STATE`, `VOTE_OPEN`), audited
     * `circulation.ended`; [MeetingChange.ENDED] schedules the release of its decisions.
     */
    fun end(meetingId: UUID): MeetingRef = lifecycle.end(meetingId).ref()

    /**
     * [meetingId]'s decisions were numbered, released and made final: HELD → CLOSED, audited `circulation.closed`. Call it
     * after locking the decisions' rows.
     */
    fun closed(meetingId: UUID): MeetingRef = lifecycle.close(meetingId).ref()
}
