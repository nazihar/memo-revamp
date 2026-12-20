package com.memo.meeting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.forum.CommitteeNextMeeting
import com.memo.forum.CommitteeNextMeetings
import com.memo.jooq.tables.references.MEETING
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID

/**
 * The next meetings of committees for a committee type draft's impact (redesign E11 T3): the first meeting still to come,
 * drafted or scheduled, as the committee work on Home takes it (`CommitteeMeetingWork`), in one query through
 * `meeting_status_start_idx`. Inside a tenant transaction.
 */
@Component
class NextMeetings(
    private val tenantDsl: TenantDsl,
    private val clock: Clock,
) : CommitteeNextMeetings {
    override fun next(forumIds: Collection<UUID>): Map<UUID, CommitteeNextMeeting> {
        if (forumIds.isEmpty()) return emptyMap()
        val m = MEETING
        return tenantDsl
            .current()
            .select(m.FORUM_ID, m.ID, m.STARTS_AT, m.TIME_ZONE, m.FORUM_TYPE_VERSION)
            .distinctOn(m.FORUM_ID)
            .from(m)
            .where(
                m.FORUM_ID.`in`(forumIds.toSet()),
                m.STATUS.`in`(MeetingStatus.DRAFT.name, MeetingStatus.SCHEDULED.name),
                m.KIND.ne(MeetingKind.CIRCULATION.name),
                m.STARTS_AT.gt(OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)),
            ).orderBy(m.FORUM_ID, m.STARTS_AT, m.ID)
            .fetch()
            .associate { r ->
                r.value1()!! to
                    CommitteeNextMeeting(
                        forumId = r.value1()!!,
                        meetingId = r.value2()!!,
                        startsAt = r.value3()!!.toInstant(),
                        zone = ZoneId.of(r.value4()!!),
                        typeVersion = r.value5()!!,
                    )
            }
    }
}
