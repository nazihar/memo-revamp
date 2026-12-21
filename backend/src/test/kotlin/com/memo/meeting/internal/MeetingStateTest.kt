package com.memo.meeting.internal

import com.memo.common.web.RefusedException
import com.memo.meeting.CirculationForm
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingMode
import com.memo.meeting.MeetingStatus
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/**
 * Every allowed and forbidden transition of the meeting state machine (design E03 §1.1, test plan T1), and the
 * circulation's (Phase 5 E05 T6) and the review room's (Phase 5 E09 T3): their own actions on their own kind only, a
 * meeting's on a meeting only.
 */
class MeetingStateTest {
    private val allowed: Map<Pair<MeetingAction, MeetingStatus>, MeetingStatus> =
        mapOf(
            (MeetingAction.EDIT to MeetingStatus.DRAFT) to MeetingStatus.DRAFT,
            (MeetingAction.EDIT to MeetingStatus.SCHEDULED) to MeetingStatus.SCHEDULED,
            (MeetingAction.SCHEDULE to MeetingStatus.DRAFT) to MeetingStatus.SCHEDULED,
            (MeetingAction.RESCHEDULE to MeetingStatus.DRAFT) to MeetingStatus.DRAFT,
            (MeetingAction.RESCHEDULE to MeetingStatus.SCHEDULED) to MeetingStatus.SCHEDULED,
            (MeetingAction.START to MeetingStatus.SCHEDULED) to MeetingStatus.IN_PROGRESS,
            (MeetingAction.END to MeetingStatus.IN_PROGRESS) to MeetingStatus.HELD,
            (MeetingAction.CANCEL to MeetingStatus.DRAFT) to MeetingStatus.CANCELLED,
            (MeetingAction.CANCEL to MeetingStatus.SCHEDULED) to MeetingStatus.CANCELLED,
            (MeetingAction.GUESTS to MeetingStatus.DRAFT) to MeetingStatus.DRAFT,
            (MeetingAction.GUESTS to MeetingStatus.SCHEDULED) to MeetingStatus.SCHEDULED,
            (MeetingAction.GUESTS to MeetingStatus.IN_PROGRESS) to MeetingStatus.IN_PROGRESS,
            // E06 T6: the chair confirms the minutes.
            (MeetingAction.APPROVE_MINUTES to MeetingStatus.HELD) to MeetingStatus.MINUTES_APPROVED,
            // Phase 5 E05 T6: a circulation goes out, ends when its last vote closes, and closes with its release.
            (MeetingAction.CIRCULATE to MeetingStatus.DRAFT) to MeetingStatus.SCHEDULED,
            (MeetingAction.END_CIRCULATION to MeetingStatus.SCHEDULED) to MeetingStatus.HELD,
            (MeetingAction.CLOSE_CIRCULATION to MeetingStatus.HELD) to MeetingStatus.CLOSED,
            // Phase 5 E09 T3: a review room opens, is extended, closes; invitees change while it is a draft or open.
            (MeetingAction.OPEN_ROOM to MeetingStatus.DRAFT) to MeetingStatus.SCHEDULED,
            (MeetingAction.EXTEND_ROOM to MeetingStatus.SCHEDULED) to MeetingStatus.SCHEDULED,
            (MeetingAction.CLOSE_ROOM to MeetingStatus.SCHEDULED) to MeetingStatus.CLOSED,
            (MeetingAction.INVITE to MeetingStatus.DRAFT) to MeetingStatus.DRAFT,
            (MeetingAction.INVITE to MeetingStatus.SCHEDULED) to MeetingStatus.SCHEDULED,
        )

    @Test
    fun `every allowed transition leads where the state machine says`() {
        allowed.forEach { (from, to) ->
            assertThat(from.first.allows(from.second)).describedAs("$from").isTrue()
            assertThat(from.first.next(from.second)).describedAs("$from").isEqualTo(to)
        }
    }

    @Test
    fun `every other transition is refused with WRONG_STATE`() {
        val forbidden =
            MeetingAction.entries.flatMap { action -> MeetingStatus.entries.map { action to it } }.filterNot { it in allowed.keys }
        assertThat(forbidden).contains(
            MeetingAction.START to MeetingStatus.DRAFT,
            MeetingAction.RESCHEDULE to MeetingStatus.HELD,
            MeetingAction.CANCEL to MeetingStatus.IN_PROGRESS,
            MeetingAction.END to MeetingStatus.SCHEDULED,
            MeetingAction.SCHEDULE to MeetingStatus.CANCELLED,
        )
        forbidden.forEach { (action, status) ->
            assertThat(action.allows(status)).describedAs("$action from $status").isFalse()
            assertThatThrownBy { action.next(status) }
                .describedAs("$action from $status")
                .isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo("WRONG_STATE") }
        }
    }

    @Test
    fun `nothing moves a meeting out of HELD but the minutes' approval or a circulation's close, nor out of the last states`() {
        val terminal = setOf(MeetingStatus.HELD, MeetingStatus.CANCELLED, MeetingStatus.MINUTES_APPROVED, MeetingStatus.CLOSED)
        val out = setOf(MeetingAction.APPROVE_MINUTES, MeetingAction.CLOSE_CIRCULATION)
        MeetingAction.entries.filter { it !in out }.forEach { action ->
            terminal.forEach { assertThat(action.allows(it)).isFalse() }
        }
        assertThat(terminal.filter { MeetingAction.APPROVE_MINUTES.allows(it) }).containsExactly(MeetingStatus.HELD)
    }

    @Test
    fun `a circulation is circulated, ended and closed by its own actions and withdrawn by either's, and takes none of a meeting's`() {
        val circulation = row(MeetingKind.CIRCULATION)
        val meeting = row(MeetingKind.ORDINARY)
        // DRAFT → SCHEDULED circulated; DRAFT or SCHEDULED → CANCELLED withdrawn; SCHEDULED → HELD ended; HELD → CLOSED.
        assertThat(MeetingAction.CIRCULATE.next(circulation)).isEqualTo(MeetingStatus.SCHEDULED)
        assertThat(MeetingAction.CANCEL.next(circulation)).isEqualTo(MeetingStatus.CANCELLED)
        assertThat(MeetingAction.CANCEL.next(circulation.copy(status = MeetingStatus.SCHEDULED))).isEqualTo(MeetingStatus.CANCELLED)
        assertThat(MeetingAction.END_CIRCULATION.next(circulation.copy(status = MeetingStatus.SCHEDULED))).isEqualTo(MeetingStatus.HELD)
        assertThat(MeetingAction.CLOSE_CIRCULATION.next(circulation.copy(status = MeetingStatus.HELD))).isEqualTo(MeetingStatus.CLOSED)
        assertThat(MeetingAction.CANCEL.next(meeting)).isEqualTo(MeetingStatus.CANCELLED)

        val circulations = setOf(MeetingAction.CIRCULATE, MeetingAction.END_CIRCULATION, MeetingAction.CLOSE_CIRCULATION)
        MeetingAction.entries.filter { it.scope == ActionScope.MEETING || it.scope == ActionScope.CIRCULATION }.forEach { action ->
            val (refused, code) = if (action in circulations) meeting to "NOT_CIRCULATION" else circulation to "CIRCULATION"
            MeetingStatus.entries.forEach { status ->
                assertThatThrownBy { action.next(refused.copy(status = status)) }
                    .describedAs("$action on a ${refused.kind} $status")
                    .isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo(code) }
            }
        }
        // A circulation in a state its action does not start from: WRONG_STATE, as a meeting.
        assertThatThrownBy { MeetingAction.CIRCULATE.next(circulation.copy(status = MeetingStatus.SCHEDULED)) }
            .isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo("WRONG_STATE") }
        assertThatThrownBy { circulation.requireMeeting("replies") }
            .isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo("CIRCULATION") }
        meeting.requireMeeting("replies")
    }

    @Test
    fun `a review room takes only its own actions and the withdrawal, and its actions refuse every other kind`() {
        val room = row(MeetingKind.REVIEW)
        assertThat(MeetingAction.OPEN_ROOM.next(room)).isEqualTo(MeetingStatus.SCHEDULED)
        assertThat(MeetingAction.CANCEL.next(room)).isEqualTo(MeetingStatus.CANCELLED)
        assertThat(MeetingAction.CLOSE_ROOM.next(room.copy(status = MeetingStatus.SCHEDULED))).isEqualTo(MeetingStatus.CLOSED)
        val own = MeetingAction.entries.filter { it.scope == ActionScope.ROOM }
        assertThat(own).containsExactlyInAnyOrder(
            MeetingAction.OPEN_ROOM,
            MeetingAction.EXTEND_ROOM,
            MeetingAction.CLOSE_ROOM,
            MeetingAction.INVITE,
        )
        MeetingAction.entries.filter { it.scope == ActionScope.MEETING }.forEach { action ->
            MeetingStatus.entries.forEach { status ->
                assertThatThrownBy { action.next(room.copy(status = status)) }
                    .describedAs("$action on a room $status")
                    .isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo("REVIEW_ROOM") }
            }
        }
        listOf(MeetingKind.ORDINARY, MeetingKind.SPECIAL, MeetingKind.CIRCULATION).forEach { kind ->
            own.forEach { action ->
                assertThatThrownBy { action.next(row(kind)) }
                    .describedAs("$action on a $kind")
                    .isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo("NOT_REVIEW_ROOM") }
            }
        }
        // Closed or withdrawn, nothing moves it again: reopening included.
        listOf(MeetingStatus.CLOSED, MeetingStatus.CANCELLED).forEach { status ->
            (own + MeetingAction.CANCEL).forEach { action ->
                assertThatThrownBy { action.next(room.copy(status = status)) }
                    .isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo("WRONG_STATE") }
            }
        }
        assertThatThrownBy { room.requireMeeting("replies") }
            .isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo("REVIEW_ROOM") }
    }

    private fun row(kind: MeetingKind) =
        MeetingRow(
            id = UUID.randomUUID(),
            forumId = UUID.randomUUID(),
            typeVersion = 1,
            kind = kind,
            title = null,
            startsAt = Instant.EPOCH,
            endsAt = Instant.EPOCH.plusSeconds(3600),
            zone = ZoneOffset.UTC,
            mode = MeetingMode.ONLINE,
            location = null,
            joinUrl = null,
            joinDetails = null,
            classificationId = UUID.randomUUID(),
            number = null,
            numberYear = null,
            label = null,
            status = MeetingStatus.DRAFT,
            statusReason = null,
            createdBy = null,
            createdAt = Instant.EPOCH,
            version = 0,
            form = CirculationForm.CIRCULAR_RESOLUTION.takeIf { kind == MeetingKind.CIRCULATION },
        )
}
