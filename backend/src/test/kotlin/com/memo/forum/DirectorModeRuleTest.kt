package com.memo.forum

import com.memo.common.authz.Permission
import com.memo.common.authz.ScopedPermission
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.UUID

/**
 * The director-mode rule (test plan E08 T2 `DirectorModeRuleTest`, design §1.2): every combination of seat role (chair,
 * vice-chair, member, alternate, secretary, none), seat state (in office, ended, future), position (none, held today, held
 * only in the past) and grant (none, one) gives `available` and `byDefault`; each choice then gives `on`, and ON without
 * a seat in office resolves off.
 */
class DirectorModeRuleTest {
    private val today = LocalDate.of(2026, 12, 21)

    private enum class Seat(
        val role: ForumRole?,
        val alternate: Boolean = false,
    ) {
        CHAIR(ForumRole.CHAIR),
        VICE_CHAIR(ForumRole.VICE_CHAIR),
        MEMBER(ForumRole.MEMBER),
        ALTERNATE(ForumRole.MEMBER, alternate = true),
        SECRETARY(ForumRole.SECRETARY),
        NONE(null),
    }

    private enum class State { IN_OFFICE, ENDED, FUTURE }

    /** A position held only in the past is not held today: the org directory answers for today. */
    private enum class Position(
        val heldToday: Boolean,
    ) {
        NONE(false),
        TODAY(true),
        PAST(false),
    }

    private fun seat(
        role: ForumRole,
        state: State,
        alternate: Boolean = false,
    ): DirectorSeat =
        when (state) {
            State.IN_OFFICE -> DirectorSeat(role, alternate, today.minusYears(1), null)
            State.ENDED -> DirectorSeat(role, alternate, today.minusYears(1), today.minusDays(1))
            State.FUTURE -> DirectorSeat(role, alternate, today.plusDays(1), null)
        }

    private fun resolve(
        choice: DirectorModeChoice,
        seats: List<DirectorSeat>,
        position: Boolean = false,
        grant: Boolean = false,
    ) = DirectorModeRule.resolve(choice, seats, today, { position }, { grant })

    private data class Case(
        val seat: Seat,
        val state: State,
        val position: Position,
        val grant: Boolean,
        val choice: DirectorModeChoice,
    ) {
        /** What the rule must answer, written from design §1.2 rather than from the code. */
        fun expected(): DirectorMode {
            val available = seat != Seat.NONE && state == State.IN_OFFICE
            val byDefault = available && seat != Seat.SECRETARY && !position.heldToday && !grant
            val on =
                when (choice) {
                    DirectorModeChoice.AUTO -> byDefault
                    DirectorModeChoice.ON -> available
                    DirectorModeChoice.OFF -> false
                }
            return DirectorMode(choice, on, available, byDefault)
        }
    }

    private val cases: List<Case> =
        Seat.entries.flatMap { seat ->
            State.entries.flatMap { state ->
                Position.entries.flatMap { position ->
                    listOf(false, true).flatMap { grant -> DirectorModeChoice.entries.map { Case(seat, state, position, grant, it) } }
                }
            }
        }

    @Test
    fun `every combination of seat, state, position and grant`() {
        assertThat(cases).hasSize(Seat.entries.size * State.entries.size * Position.entries.size * 2 * DirectorModeChoice.entries.size)
        cases.forEach { case ->
            val seats = listOfNotNull(case.seat.role?.let { seat(it, case.state, case.seat.alternate) })
            val mode = resolve(case.choice, seats, case.position.heldToday, case.grant)
            assertThat(mode).describedAs(case.toString()).isEqualTo(case.expected())
        }
    }

    @Test
    fun `a secretary seat anywhere keeps the full app by default, even beside a chair's seat`() {
        val seats = listOf(seat(ForumRole.CHAIR, State.IN_OFFICE), seat(ForumRole.SECRETARY, State.IN_OFFICE))
        assertThat(resolve(DirectorModeChoice.AUTO, seats)).isEqualTo(DirectorMode(DirectorModeChoice.AUTO, false, true, false))
        assertThat(resolve(DirectorModeChoice.ON, seats).on).isTrue()
        // A secretary's seat that ended no longer counts.
        val former = listOf(seat(ForumRole.CHAIR, State.IN_OFFICE), seat(ForumRole.SECRETARY, State.ENDED))
        assertThat(resolve(DirectorModeChoice.AUTO, former).on).isTrue()
    }

    @Test
    fun `standing invitees and observers may choose director mode but do not get it by default`() {
        for (role in listOf(ForumRole.STANDING_INVITEE, ForumRole.OBSERVER)) {
            val mode = resolve(DirectorModeChoice.AUTO, listOf(seat(role, State.IN_OFFICE)))
            assertThat(mode).describedAs(role.name).isEqualTo(DirectorMode(DirectorModeChoice.AUTO, false, true, false))
        }
        // The alternate on a secretary's seat is not a secretary, and does not sit either.
        val alternate = resolve(DirectorModeChoice.AUTO, listOf(seat(ForumRole.SECRETARY, State.IN_OFFICE, alternate = true)))
        assertThat(alternate).isEqualTo(DirectorMode(DirectorModeChoice.AUTO, false, true, false))
    }

    @Test
    fun `ON after the last seat ended resolves off`() {
        val ended = listOf(seat(ForumRole.MEMBER, State.ENDED), seat(ForumRole.CHAIR, State.ENDED))
        assertThat(resolve(DirectorModeChoice.ON, ended)).isEqualTo(DirectorMode(DirectorModeChoice.ON, false, false, false))
        // The seat's last day is still in office; the day it starts too.
        val lastDay = DirectorSeat(ForumRole.MEMBER, false, today.minusYears(1), today)
        val firstDay = DirectorSeat(ForumRole.MEMBER, false, today, null)
        assertThat(resolve(DirectorModeChoice.AUTO, listOf(lastDay)).on).isTrue()
        assertThat(resolve(DirectorModeChoice.AUTO, listOf(firstDay)).on).isTrue()
    }

    @Test
    fun `the position and the grants are not asked when the seats already decide`() {
        var asked = 0
        DirectorModeRule.resolve(DirectorModeChoice.AUTO, emptyList(), today, { asked++ > 0 }, { asked++ > 0 })
        DirectorModeRule.resolve(
            DirectorModeChoice.AUTO,
            listOf(seat(ForumRole.SECRETARY, State.IN_OFFICE)),
            today,
            { asked++ > 0 },
            { asked++ > 0 },
        )
        assertThat(asked).isZero()
    }

    @Test
    fun `only a permission beyond everyone's user role counts as a grant`() {
        val everyone = listOf(ScopedPermission(Permission.DIRECTORY_READ, null), ScopedPermission(Permission.MEMO_CREATE, null))
        assertThat(DirectorModeRule.beyondEveryone(everyone)).isFalse()
        assertThat(DirectorModeRule.beyondEveryone(everyone + ScopedPermission(Permission.AUDIT_READ, null))).isTrue()
        assertThat(DirectorModeRule.beyondEveryone(listOf(ScopedPermission(Permission.ORG_MANAGE, UUID.randomUUID())))).isTrue()
    }
}
