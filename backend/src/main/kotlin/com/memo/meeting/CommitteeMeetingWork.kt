package com.memo.meeting

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEETING
import com.memo.jooq.tables.references.MEETING_AGENDA
import com.memo.jooq.tables.references.MEETING_INVITEE
import com.memo.jooq.tables.references.MEETING_ITEM
import com.memo.jooq.tables.references.MEETING_PAPER
import com.memo.notification.MailFailures
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** A committee's next meeting and the work on it that waits for its secretaries (redesign E11 T2). */
data class NextMeetingWork(
    val forumId: UUID,
    val meetingId: UUID,
    val startsAt: Instant,
    val timeZone: String,
    /** The agenda is not out as it stands: there is none yet, it is still a draft, or it changed since it was published. */
    val agendaUnpublished: Boolean,
    /** Items and papers added after the deadline that wait for the chair's agreement (`AWAITING_CHAIR`). */
    val lateAwaitingChair: Int,
    /** People holding the invitation whose last invitation mail failed (the invitations panel's "not delivered"). */
    val invitationsUndelivered: Int,
)

/**
 * The next meeting of each of a set of committees, with what waits on it, for the committee work on Home (redesign E11
 * T2): one query for the meetings and their counts, through `meeting_forum_idx`. Inside a tenant transaction.
 */
@Component
class CommitteeMeetingWork(
    private val tenantDsl: TenantDsl,
    private val mails: MailFailures,
    private val clock: Clock,
) {
    /**
     * The next meeting of each of [forumIds]: the first still to come, drafted or scheduled, as the actions' reports take it.
     * A committee with none is absent. The next meetings are picked first, so the counts are read for them only.
     */
    fun next(forumIds: Collection<UUID>): Map<UUID, NextMeetingWork> {
        if (forumIds.isEmpty()) return emptyMap()
        val m = MEETING
        val next =
            DSL
                .select(m.TENANT_ID, m.ID, m.FORUM_ID, m.STARTS_AT, m.TIME_ZONE)
                .distinctOn(m.FORUM_ID)
                .from(m)
                .where(
                    m.FORUM_ID.`in`(forumIds.toSet()),
                    m.STATUS.`in`(MeetingStatus.DRAFT.name, MeetingStatus.SCHEDULED.name),
                    m.KIND.ne(MeetingKind.CIRCULATION.name),
                    m.STARTS_AT.gt(OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)),
                ).orderBy(m.FORUM_ID, m.STARTS_AT, m.ID)
                .asTable("next")
        val tenant = next.field(m.TENANT_ID)!!
        val id = next.field(m.ID)!!
        val forum = next.field(m.FORUM_ID)!!
        val rows =
            tenantDsl
                .current()
                .select(
                    forum,
                    id,
                    next.field(m.STARTS_AT)!!,
                    next.field(m.TIME_ZONE)!!,
                    dirtyIfPublished(tenant, id),
                    late(tenant, id),
                    undelivered(tenant, id),
                ).from(next)
                .fetch()
        return rows.associate { r ->
            r.value1()!! to
                NextMeetingWork(
                    forumId = r.value1()!!,
                    meetingId = r.value2()!!,
                    startsAt = r.value3()!!.toInstant(),
                    timeZone = r.value4()!!,
                    agendaUnpublished = r.value5() != false,
                    lateAwaitingChair = r.value6() ?: 0,
                    invitationsUndelivered = r.value7() ?: 0,
                )
        }
    }

    /** The published agenda's `dirty`: false when it is out as it stands, null when there is none published. */
    private fun dirtyIfPublished(
        tenant: Field<UUID?>,
        meeting: Field<UUID?>,
    ): Field<Boolean?> {
        val a = MEETING_AGENDA
        return DSL.field(
            DSL
                .select(a.DIRTY)
                .from(a)
                .where(a.TENANT_ID.eq(tenant), a.MEETING_ID.eq(meeting), a.STATE.eq(PUBLISHED)),
        )
    }

    /** The meeting's items and papers, not removed, waiting for the chair's agreement. */
    private fun late(
        tenant: Field<UUID?>,
        meeting: Field<UUID?>,
    ): Field<Int> {
        val i = MEETING_ITEM
        val p = MEETING_PAPER
        val items =
            DSL.field(
                DSL
                    .selectCount()
                    .from(i)
                    .where(i.TENANT_ID.eq(tenant), i.MEETING_ID.eq(meeting), i.LATE.eq(AWAITING_CHAIR), i.REMOVED_AT.isNull),
            )
        val papers =
            DSL.field(
                DSL
                    .selectCount()
                    .from(p)
                    .where(p.TENANT_ID.eq(tenant), p.MEETING_ID.eq(meeting), p.LATE.eq(AWAITING_CHAIR), p.REMOVED_AT.isNull),
            )
        return items.plus(papers)
    }

    /** The people holding the invitation whose last invitation mail failed. */
    private fun undelivered(
        tenant: Field<UUID?>,
        meeting: Field<UUID?>,
    ): Field<Int> {
        val v = MEETING_INVITEE
        return DSL.field(
            DSL
                .selectCount()
                .from(v)
                .where(v.TENANT_ID.eq(tenant), v.MEETING_ID.eq(meeting), v.STATE.eq(INVITED), mails.failed(v.LAST_OUTBOX_ID)),
        )
    }

    private companion object {
        const val PUBLISHED = "PUBLISHED"
        const val AWAITING_CHAIR = "AWAITING_CHAIR"
        const val INVITED = "INVITED"
    }
}
