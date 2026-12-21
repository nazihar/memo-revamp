package com.memo.meeting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEETING
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import org.springframework.stereotype.Repository
import java.time.Instant
import java.util.UUID

/** Review rooms' own reads of the meeting table (Phase 5 E09), inside a tenant transaction. */
@Repository
class RoomStore(
    private val tenantDsl: TenantDsl,
) {
    /** The meeting read with a share lock: a sign-off holds it while it writes, so closing the room waits for it. */
    fun share(id: UUID): MeetingRow? =
        tenantDsl
            .current()
            .selectFrom(MEETING)
            .where(MEETING.ID.eq(id))
            .forShare()
            .fetchOne { it.row() }

    /** Open review rooms whose closing time is at or before [at], soonest first: at most [limit]. */
    fun closingBy(
        at: Instant,
        limit: Int,
    ): List<MeetingRow> =
        tenantDsl
            .current()
            .selectFrom(MEETING)
            .where(
                MEETING.KIND.eq(MeetingKind.REVIEW.name),
                MEETING.STATUS.eq(MeetingStatus.SCHEDULED.name),
                MEETING.ENDS_AT.le(MeetingStore.utc(at)),
            ).orderBy(MEETING.ENDS_AT, MEETING.ID)
            .limit(limit)
            .fetch { it.row() }
}
