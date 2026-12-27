package com.memo.meeting.internal.attendance

import com.memo.common.authz.ForbiddenException
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.meeting.AttendanceState
import com.memo.meeting.MeetingStatus
import com.memo.meeting.Recusals
import com.memo.meeting.internal.MeetingAccess
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.actorOrNull
import com.memo.meeting.internal.committee
import org.springframework.stereotype.Component
import java.util.UUID

/** In what capacity someone moved the item in progress (design E07 §1.3, §5): audited as `role`, shown as "Moved by the chair". */
enum class PresenterRole { SECRETARY, MANAGER, CHAIR, VICE_CHAIR }

/**
 * Who moves the item in progress (ADR-0064 amended by ADR-0079, design E07 §1.3), as a rule over the committee's seats in
 * office and the register:
 *  - the committee's secretaries, and holders of `forums.manage` (as before);
 *  - the presiding chair: the chair recorded PRESENT, else (when no chair is) a vice-chair recorded PRESENT.
 * Item-aware (the lead's decision on the E05/E07 review, S9): a chair or vice-chair recused from the item in progress
 * (declared and leaving, or ruled out: an effective declaration) does not preside over it; for that item the next seat
 * presides, as the casting vote passes to the vice-chair (`VoteOutcomes.presiding`). Secretaries and `forums.manage` are
 * not limited: they run the meeting and do not vote.
 */
object PresenterRule {
    /** A chair or vice-chair seat: someone who may preside, if present. */
    fun maySeat(role: ForumRole?): Boolean = role == ForumRole.CHAIR || role == ForumRole.VICE_CHAIR

    /**
     * The users presiding now: the chairs recorded [present] and not [recused] from the item in progress, else the
     * vice-chairs on the same terms.
     */
    fun presiding(
        seats: Map<UUID, ForumRole>,
        present: Set<UUID>,
        recused: Set<UUID> = emptySet(),
    ): Set<UUID> {
        val may = present - recused
        val chairs = seats.filter { it.value == ForumRole.CHAIR && it.key in may }.keys
        return chairs.ifEmpty { seats.filter { it.value == ForumRole.VICE_CHAIR && it.key in may }.keys }
    }

    /**
     * Whether [actor] would preside but for being [recused] from the item in progress (the register's `presidingRecused`:
     * a plain note in place of the presenter strip).
     */
    fun standsDown(
        actor: UUID,
        seats: Map<UUID, ForumRole>,
        present: Set<UUID>,
        recused: Set<UUID>,
    ): Boolean = actor in recused && actor in presiding(seats, present) && actor !in presiding(seats, present, recused)

    /**
     * [actor]'s capacity to move the item in progress: SECRETARY for a secretary's seat, MANAGER for `forums.manage`
     * ([managesAll]), CHAIR or VICE_CHAIR while presiding; null when they may not.
     */
    fun role(
        actor: UUID,
        managesAll: Boolean,
        seats: Map<UUID, ForumRole>,
        present: Set<UUID>,
        recused: Set<UUID> = emptySet(),
    ): PresenterRole? {
        val own = seats[actor]
        return when {
            own == ForumRole.SECRETARY -> PresenterRole.SECRETARY
            managesAll -> PresenterRole.MANAGER
            actor in presiding(seats, present, recused) -> if (own == ForumRole.CHAIR) PresenterRole.CHAIR else PresenterRole.VICE_CHAIR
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

/** The viewer's standing as a presenter: the register's `canPresent`, `presentingAs` and `presidingRecused`. */
data class Presenting(
    /** The capacity they may move the item in progress in now; null when they may not. */
    val role: PresenterRole?,
    /** They would preside but are recused from the item in progress: someone else presides for it. */
    val recused: Boolean,
) {
    companion object {
        val NONE = Presenting(null, false)
    }
}

/** [PresenterRule] over a meeting's committee today and its register, for the actor; inside a tenant transaction. */
@Component
class Presenters(
    private val access: MeetingAccess,
    private val directory: ForumDirectory,
    private val store: AttendanceStore,
    private val recusals: Recusals,
) {
    /**
     * Whether the actor could ever move [meeting]'s item in progress (a secretary, `forums.manage`, a chair or vice-chair
     * seat); 403 `NOT_PRESENTER` otherwise, before the meeting's state is looked at.
     */
    fun requireCandidate(meeting: MeetingRow) {
        if (!access.manages(meeting.committee.forumId) &&
            !PresenterRule.maySeat(access.role(meeting.committee.forumId))
        ) {
            throw notPresenter()
        }
    }

    /**
     * The actor's capacity to move [meeting]'s item in progress now, [current] being the item in progress before the move;
     * 403 `NOT_PRESENTER` when they have none.
     */
    fun require(
        meeting: MeetingRow,
        current: UUID?,
    ): PresenterRole {
        val actor = actorOrNull() ?: throw notPresenter()
        val seats = directory.membersOn(meeting.committee.forumId).associate { it.userId to it.role }
        val chairs = seats.filterValues { PresenterRule.maySeat(it) }.keys
        val present = chairs.filter { store.row(meeting.id, it)?.standing?.state == AttendanceState.PRESENT }.toSet()
        return PresenterRule.role(actor, access.managesAll(), seats, present, recusedOf(current, chairs))
            ?: throw notPresenter()
    }

    /**
     * Whether, and as what, the actor may move [meeting]'s item in progress now (the register's `canPresent` and
     * `presentingAs`): the meeting in progress and [require]'s rule, with [present] the users the register shows PRESENT
     * (no read of the register again) and [current] the item in progress.
     */
    fun may(
        meeting: MeetingRow,
        present: Set<UUID>,
        current: UUID?,
    ): Presenting {
        val actor = actorOrNull()
        // A member, an alternate or a guest: no seat read.
        val candidate =
            actor != null &&
                meeting.status == MeetingStatus.IN_PROGRESS &&
                (access.manages(meeting.committee.forumId) || PresenterRule.maySeat(access.role(meeting.committee.forumId)))
        if (!candidate) return Presenting.NONE
        val me = checkNotNull(actor)
        val managesAll = access.managesAll()
        val seats = directory.membersOn(meeting.committee.forumId).associate { it.userId to it.role }
        // Secretaries and `forums.manage` move the meeting on whoever is recused: no recusal read for them.
        val chairing = PresenterRule.maySeat(seats[me]) && !managesAll
        val recused = if (chairing) recusedOf(current, seats.filterValues { PresenterRule.maySeat(it) }.keys) else emptySet()
        val role = PresenterRule.role(me, managesAll, seats, present, recused)
        return Presenting(role, role == null && PresenterRule.standsDown(me, seats, present, recused))
    }

    /** Those of [chairs] recused from the item in progress [current]; none while no item is in progress. */
    private fun recusedOf(
        current: UUID?,
        chairs: Set<UUID>,
    ): Set<UUID> = if (current == null || chairs.isEmpty()) emptySet() else recusals.recusedFrom(current).intersect(chairs)

    /** The capacity shown for [userId], who moved [meeting]'s item: their seat in the committee today. */
    fun shown(
        meeting: MeetingRow,
        userId: UUID,
    ): PresenterRole = PresenterRule.shown(directory.membersOn(meeting.committee.forumId).lastOrNull { it.userId == userId }?.role)

    private fun notPresenter() =
        ForbiddenException(null, "NOT_PRESENTER", "The secretary or the chair presiding moves the meeting to another item.")
}
