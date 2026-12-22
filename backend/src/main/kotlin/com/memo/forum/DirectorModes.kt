package com.memo.forum

import com.memo.audit.AuditLog
import com.memo.common.authz.BuiltInRole
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Policy
import com.memo.common.authz.ScopedPermission
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.FieldProblem
import com.memo.forum.internal.DirectorModeStore
import com.memo.forum.internal.ForumRejectedException
import com.memo.org.OrgDirectory
import org.springframework.stereotype.Service
import java.time.LocalDate
import java.util.UUID

/** What a person chose for how memo looks for them (ADR-0082). No choice is [AUTO]: the rule decides. */
enum class DirectorModeChoice { AUTO, ON, OFF }

/** A person's director mode as the shell reads it (design E08 §3): never the rule's inputs (threat model I4). */
data class DirectorMode(
    val choice: DirectorModeChoice,
    /** Whether the shell shows director mode now. */
    val on: Boolean,
    /** Whether the person may choose director mode: a seat in office on some committee. */
    val available: Boolean,
    /** What [DirectorModeChoice.AUTO] gives. */
    val byDefault: Boolean,
)

/** A committee seat of the person as the rule sees it: their own, their position's, or one they are the alternate on. */
data class DirectorSeat(
    val role: ForumRole,
    /** The person is the seat's alternate, not its holder. */
    val alternate: Boolean,
    val startsOn: LocalDate,
    /** The seat's last day (the earlier of its end and its planned term end); null when open-ended. */
    val lastDay: LocalDate?,
) {
    /** As a forum member row's `inOffice` (ADR-0056). */
    fun inOffice(date: LocalDate): Boolean = !startsOn.isAfter(date) && (lastDay == null || !lastDay.isBefore(date))
}

/**
 * The director-mode rule (design E08 §1.2), pure. Director mode is a way of showing the same app; nothing here is ever an
 * access input (ADR-0082 §2).
 */
object DirectorModeRule {
    /** The roles of a person who sits on the committee as one of its members. */
    private val SITTING = setOf(ForumRole.CHAIR, ForumRole.VICE_CHAIR, ForumRole.MEMBER)

    /**
     * - available: a seat in office on [today] in any role, or as the alternate on one;
     * - byDefault: one of them sitting (chair, vice-chair or member, or their alternate), no SECRETARY seat of their own,
     *   no org position held today and no permission from a role beyond everyone's;
     * - on: ON, or AUTO and byDefault; never without a seat in office.
     *
     * [holdsPosition] and [holdsRolePermission] are asked only when the seats leave the answer open.
     */
    fun resolve(
        choice: DirectorModeChoice,
        seats: List<DirectorSeat>,
        today: LocalDate,
        holdsPosition: () -> Boolean,
        holdsRolePermission: () -> Boolean,
    ): DirectorMode {
        val inOffice = seats.filter { it.inOffice(today) }
        val available = inOffice.isNotEmpty()
        val sits = inOffice.any { it.role in SITTING }
        val secretary = inOffice.any { !it.alternate && it.role == ForumRole.SECRETARY }
        val byDefault = sits && !secretary && !holdsPosition() && !holdsRolePermission()
        val on =
            available &&
                when (choice) {
                    DirectorModeChoice.ON -> true
                    DirectorModeChoice.OFF -> false
                    DirectorModeChoice.AUTO -> byDefault
                }
        return DirectorMode(choice, on, available, byDefault)
    }

    /** Whether [grants] hold a permission beyond the user role everyone holds implicitly (an administrator, an auditor). */
    fun beyondEveryone(grants: Collection<ScopedPermission>): Boolean = grants.any { it.permission !in BuiltInRole.USER.permissions }
}

/**
 * The signed-in user's director mode (ADR-0082, design E08 §1–§4): read and chosen by the person only, inside a tenant
 * transaction. Published so the rule has one home; only the forum module's controller calls it (DirectorModeArchTest),
 * because the mode is never an input to access.
 */
@Service
class DirectorModes(
    private val store: DirectorModeStore,
    private val org: OrgDirectory,
    private val policy: Policy,
    private val audit: AuditLog,
) {
    /** The actor's mode: their row by key, the position they hold today, their seats; grants from the policy's cache. */
    fun resolve(): DirectorMode = resolve(actor(), store.choiceOf(actor()) ?: DirectorModeChoice.AUTO)

    /**
     * Sets the actor's choice. ON without a seat in office is refused (422 `NOT_AVAILABLE`). The same choice again writes
     * and audits nothing; a change is audited once as `user.director_mode.changed {from, to}`.
     */
    fun choose(choice: DirectorModeChoice): DirectorMode {
        val user = actor()
        val current = store.choiceOf(user) ?: DirectorModeChoice.AUTO
        val now = resolve(user, choice)
        if (choice == DirectorModeChoice.ON && !now.available) {
            throw ForumRejectedException(listOf(FieldProblem("choice", "NOT_AVAILABLE", "Director mode is for members of a committee.")))
        }
        if (choice != current) {
            // A concurrent request that made the same change first leaves nothing to write or audit.
            store.change(user, choice)?.let { from ->
                val before = mapOf("from" to from.name)
                audit.record(AUDIT_ACTION, OBJECT_TYPE, user.toString(), before = before, after = mapOf("to" to choice.name))
            }
        }
        return now
    }

    private fun resolve(
        user: UUID,
        choice: DirectorModeChoice,
    ): DirectorMode {
        val today = org.today()
        val position = org.positionsOf(listOf(user), today)[user]
        val seats = store.seatsOf(user, setOfNotNull(position?.id))
        return DirectorModeRule.resolve(choice, seats, today, { position != null }, { DirectorModeRule.beyondEveryone(policy.grants()) })
    }

    /** The signed-in person; any other actor (a service, the platform) has no mode of its own: 403, not a 500. */
    private fun actor(): UUID =
        (ActorContext.current().actor as? Actor.User)?.userId
            ?: throw ForbiddenException(null, detail = "Director mode is a signed-in person's own.")

    companion object {
        const val AUDIT_ACTION = "user.director_mode.changed"
        const val OBJECT_TYPE = "identity.user"
    }
}
