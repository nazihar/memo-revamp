package com.memo.meeting.internal.attendance

import com.memo.common.authz.ForbiddenException
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.meeting.AttendanceState
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.MeetingAccess
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.actorOrNull
import org.springframework.stereotype.Component
import java.util.UUID

/** In what capacity someone moved the item in progress (design E07 §1.3, §5): audited as `role`, shown as "Moved by the chair". */
enum class PresenterRole { SECRETARY, MANAGER, CHAIR, VICE_CHAIR }

/**
 * Who moves the item in progress (ADR-0064 amended by ADR-0079, design E07 §1.3), as a rule over the committee's seats in
 * office and the register:
 *  - the committee's secretaries, and holders of `forums.manage` (as before);
 *  - the presiding chair: the chair recorded PRESENT, else (when no chair is) a vice-chair recorded PRESENT.
 * Recusal does not limit it: a recused presenter keeps the item's title (ADR-0062) and moves the meeting on.
 */
object PresenterRule {
    /** A chair or vice-chair seat: someone who may preside, if present. */
    fun maySeat(role: ForumRole?): Boolean = role == ForumRole.CHAIR || role == ForumRole.VICE_CHAIR

    /** The users presiding now: the chairs recorded [present], else the vice-chairs recorded [present]. */
    fun presiding(
        seats: Map<UUID, ForumRole>,
        present: Set<UUID>,
    ): Set<UUID> {
        val chairs = seats.filter { it.value == ForumRole.CHAIR && it.key in present }.keys
        return chairs.ifEmpty { seats.filter { it.value == ForumRole.VICE_CHAIR && it.key in present }.keys }
    }

    /**
     * [actor]'s capacity to move the item in progress: SECRETARY for a secretary's seat, MANAGER for `forums.manage`
     * ([managesAll]), CHAIR or VICE_CHAIR while presiding; null when they may not.
     */
    fun role(
        actor: UUID,
        managesAll: Boolean,
        seats: Map<UUID, ForumRole>,
        present: Set<UUID>,
    ): PresenterRole? {
        val own = seats[actor]
        return when {
            own == ForumRole.SECRETARY -> PresenterRole.SECRETARY
            managesAll -> PresenterRole.MANAGER
            actor in presiding(seats, present) -> if (own == ForumRole.CHAIR) PresenterRole.CHAIR else PresenterRole.VICE_CHAIR
            else -> null
        }
    }

    /** The capacity shown for [role], the seat its holder has today: "Moved by the chair" (MANAGER without a seat). */
    fun shown(role: ForumRole?): PresenterRole =
        when (role) {
            ForumRole.SECRETARY -> PresenterRole.SECRETARY
            ForumRole.CHAIR -> PresenterRole.CHAIR
            ForumRole.VICE_CHAIR -> PresenterRole.VICE_CHAIR
            else -> PresenterRole.MANAGER
        }
}

/** [PresenterRule] over a meeting's committee today and its register, for the actor; inside a tenant transaction. */
@Component
class Presenters(
    private val access: MeetingAccess,
    private val directory: ForumDirectory,
    private val store: AttendanceStore,
) {
    /**
     * Whether the actor could ever move [meeting]'s item in progress (a secretary, `forums.manage`, a chair or vice-chair
     * seat); 403 `NOT_PRESENTER` otherwise, before the meeting's state is looked at.
     */
    fun requireCandidate(meeting: MeetingRow) {
        if (!access.manages(meeting.forumId) && !PresenterRule.maySeat(access.role(meeting.forumId))) throw notPresenter()
    }

    /** The actor's capacity to move [meeting]'s item in progress now; 403 `NOT_PRESENTER` when they have none. */
    fun require(meeting: MeetingRow): PresenterRole {
        val actor = actorOrNull() ?: throw notPresenter()
        val seats = directory.membersOn(meeting.forumId).associate { it.userId to it.role }
        val chairs = seats.filterValues { PresenterRule.maySeat(it) }.keys
        val present = chairs.filter { store.row(meeting.id, it)?.standing?.state == AttendanceState.PRESENT }.toSet()
        return PresenterRule.role(actor, access.managesAll(), seats, present) ?: throw notPresenter()
    }

    /**
     * Whether the actor may move [meeting]'s item in progress now (the register's `canPresent`): the meeting in progress
     * and [require]'s rule, with [present] the users the register shows PRESENT (no read of the register again).
     */
    fun may(
        meeting: MeetingRow,
        present: Set<UUID>,
    ): Boolean {
        val actor = actorOrNull()
        // A member, an alternate or a guest: no seat read.
        val candidate =
            actor != null &&
                meeting.status == MeetingStatus.IN_PROGRESS &&
                (access.manages(meeting.forumId) || PresenterRule.maySeat(access.role(meeting.forumId)))
        return candidate &&
            PresenterRule.role(
                checkNotNull(actor),
                access.managesAll(),
                directory.membersOn(meeting.forumId).associate { it.userId to it.role },
                present,
            ) != null
    }

    /** The capacity shown for [userId], who moved [meeting]'s item: their seat in the committee today. */
    fun shown(
        meeting: MeetingRow,
        userId: UUID,
    ): PresenterRole = PresenterRule.shown(directory.membersOn(meeting.forumId).lastOrNull { it.userId == userId }?.role)

    private fun notPresenter() =
        ForbiddenException(null, "NOT_PRESENTER", "The secretary or the chair presiding moves the meeting to another item.")
}
