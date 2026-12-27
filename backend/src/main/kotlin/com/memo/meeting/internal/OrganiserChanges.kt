package com.memo.meeting.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.identity.UserStatus
import com.memo.identity.UserSummaries
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingOrganiserChanged
import com.memo.meeting.MeetingStatus
import com.memo.notification.NotificationKind
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Service
import java.util.UUID

/** Who handed a meeting over: its organiser, or an administrator when the organiser no longer can. */
enum class HandOverBy { ORGANISER, ADMINISTRATOR }

/** A person a meeting could be handed to: someone invited to it; not [possible] when inactive or not cleared for it. */
data class HandOverPerson(
    val userId: UUID,
    val name: String,
    val possible: Boolean,
)

/** A meeting left without its organiser: its row (only the date may be shown) and the people invited to it. */
data class LeftMeeting(
    val meeting: MeetingRow,
    val people: List<HandOverPerson>,
)

/**
 * Handing a meeting without a committee over (ADR-0085): to someone already invited, active and cleared for it. The one who
 * organised it stays invited and cannot take it back. An administrator (`forums.manage`) does it only for an organiser who can
 * no longer run it, as their account is closed or they are not cleared for it any more, seeing the date and the people's names
 * and nothing else: never the title, the place or the level.
 * Inside a tenant transaction.
 */
@Service
class OrganiserChanges(
    private val guard: MeetingGuard,
    private val store: MeetingStore,
    private val open: OpenMeetingStore,
    private val people: AudienceStore,
    private val audience: MeetingAudience,
    private val cleared: AgendaPeople,
    private val users: UserSummaries,
    private val notifier: MeetingNotifier,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
) {
    /** The actor hands the meeting [id] they organise, at [version], to [to]. */
    fun handOver(
        id: UUID,
        version: Long,
        to: UUID,
    ): MeetingRow {
        guard.requireOrganised(id)
        val meeting = store.lock(id) ?: throw MeetingNotFoundException()
        val actor = actorOrNull()
        // Someone else organises it since it was read.
        if (meeting.organiserId != actor) throw ForbiddenException(null)
        return change(meeting, version, to, HandOverBy.ORGANISER)
    }

    /**
     * The meetings [userId] can no longer run, past ones too: all of theirs once their account is closed, else those above
     * their clearance as it is now. The caller holds `forums.manage`.
     */
    fun left(userId: UUID): List<LeftMeeting> {
        val closed = closed(userId)
        return open
            .organisedBy(userId)
            .filter { it.status !in NOT_HANDED && (closed || uncleared(userId, it)) }
            .map { LeftMeeting(it, candidates(it)) }
    }

    /** An administrator passes the meeting [id] that [from] left behind to [to]; 404 while [from] can run it (again). */
    fun passOn(
        from: UUID,
        id: UUID,
        version: Long,
        to: UUID,
    ): LeftMeeting {
        val meeting = store.lock(id)?.takeIf { it.organiserId == from && it.status !in NOT_HANDED && (closed(from) || uncleared(from, it)) }
        if (meeting == null) throw MeetingNotFoundException()
        val after = change(meeting, version, to, HandOverBy.ADMINISTRATOR)
        return LeftMeeting(after, candidates(after))
    }

    private fun closed(userId: UUID): Boolean = users.of(userId)?.status == UserStatus.DEACTIVATED

    private fun uncleared(
        userId: UUID,
        meeting: MeetingRow,
    ): Boolean = userId in cleared.uncleared(listOf(userId), meeting.classificationId)

    private fun candidates(meeting: MeetingRow): List<HandOverPerson> {
        val invited = people.guests(meeting.id).map { it.userId }
        val summaries = users.of(invited)
        val uncleared = cleared.uncleared(invited, meeting.classificationId)
        return invited
            .map {
                val user = summaries[it]
                HandOverPerson(it, user?.displayName.orEmpty(), user?.status == UserStatus.ACTIVE && it !in uncleared)
            }.sortedWith(compareBy({ it.name.lowercase() }, { it.userId }))
    }

    private fun change(
        meeting: MeetingRow,
        version: Long,
        to: UUID,
        how: HandOverBy,
    ): MeetingRow {
        val from = checkNotNull(meeting.organiserId)
        refuseIf(meeting.status in NOT_HANDED, "WRONG_STATE") { "Only a meeting that was sent, and not cancelled, is handed over." }
        val person = candidates(meeting).firstOrNull { it.userId == to }
        requireNoProblems(
            listOfNotNull(
                FieldProblem("userId", "NOT_INVITED", "Choose someone invited to the meeting.").takeIf { person == null },
                // Never why: an administrator does not learn the meeting's level.
                FieldProblem("userId", "NOT_POSSIBLE", "Not possible for this person.").takeIf { person != null && !person.possible },
            ),
        )
        if (meeting.version != version) throw ConcurrentModificationException("meeting ${meeting.id}", version)
        val by = checkNotNull(actorOrNull())
        check(open.handOver(meeting.id, from, to)) { "meeting ${meeting.id} is locked" }
        check(people.removeGuest(meeting.id, to, by)) { "meeting ${meeting.id} is locked, and $to was invited" }
        people.addGuest(ids.next(), meeting.id, from, null, by)
        open.changed(ids.next(), meeting.id, from, to, by, how)
        val after = checkNotNull(store.find(meeting.id))
        audience.recompute(after)
        audit.record(
            "meeting.handed_over",
            MeetingLifecycle.OBJECT_TYPE,
            meeting.id.toString(),
            before = mapOf("organiserId" to from.toString()),
            after = mapOf("organiserId" to to.toString(), "how" to how.name),
        )
        notifier.person(to, NotificationKind.MEETING_HANDED_OVER, after, null, emptyMap())
        val tenant = TenantContext.current().value
        events.publishEvent(MeetingOrganiserChanged(tenant, meeting.id, from, to))
        events.publishEvent(MeetingChanged(tenant, meeting.id, MeetingChange.ORGANISER))
        return after
    }

    private companion object {
        /** A draft was never sent to anyone; a cancelled meeting has nothing left to run. */
        val NOT_HANDED = setOf(MeetingStatus.DRAFT, MeetingStatus.CANCELLED)
    }
}
