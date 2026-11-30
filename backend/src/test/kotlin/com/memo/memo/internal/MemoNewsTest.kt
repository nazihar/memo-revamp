package com.memo.memo.internal

import com.memo.workflow.ActionKind
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** ADR-0073: which workflow actions are news, unread, and the visit's state change as a pure function over the row. */
class MemoNewsTest {
    private val t0 = Instant.parse("2026-11-30T09:00:00Z")

    @Test
    fun `every action kind is either news or not, as the ADR lists them`() {
        val notNews =
            setOf(
                ActionKind.CLAIM,
                ActionKind.RELEASE,
                ActionKind.NOTIFY,
                ActionKind.ROUTE,
                ActionKind.REASSIGN,
                ActionKind.CARRY,
                ActionKind.MIGRATE,
                ActionKind.ESCALATE,
            )
        // A new kind must be placed on one side on purpose: the two sets cover every kind and do not overlap.
        assertThat(MemoNewsRule.ACTIONS + notNews).containsExactlyInAnyOrder(*ActionKind.entries.toTypedArray())
        assertThat(MemoNewsRule.ACTIONS.intersect(notNews)).isEmpty()
        notNews.forEach { assertThat(MemoNewsRule.isNews(it)).describedAs(it.name).isFalse() }
        MemoNewsRule.ACTIONS.forEach { assertThat(MemoNewsRule.isNews(it)).describedAs(it.name).isTrue() }
    }

    @Test
    fun `unread is news after the marker, and a memo without news since the release is never unread`() {
        assertThat(MemoNewsRule.unread(null, null)).isFalse()
        assertThat(MemoNewsRule.unread(null, t0)).isFalse()
        assertThat(MemoNewsRule.unread(t0, null)).isTrue()
        assertThat(MemoNewsRule.unread(t0.plusSeconds(1), t0)).isTrue()
        assertThat(MemoNewsRule.unread(t0, t0)).isFalse()
        assertThat(MemoNewsRule.unread(t0, t0.plusSeconds(1))).isFalse()
    }

    @Test
    fun `a first visit has no previous one, a repeat changes nothing, a new visit moves the marker`() {
        val first = UUID.randomUUID()
        val row = LastSeen.firstVisit(first, t0)
        assertThat(row).isEqualTo(LastSeen(t0, null, first))
        assertThat(row.visit(first, t0.plusSeconds(60))).isEqualTo(row)
        val next = UUID.randomUUID()
        assertThat(row.visit(next, t0.plusSeconds(60))).isEqualTo(LastSeen(t0.plusSeconds(60), t0, next))
        // The marker never moves back, even on a clock behind the row's.
        assertThat(row.visit(next, t0.minusSeconds(5))).isEqualTo(LastSeen(t0, t0, next))
    }

    @Test
    fun `one's own change moves only the marker, and a first visit after it starts from that change`() {
        val row = LastSeen.firstChange(t0)
        assertThat(row).isEqualTo(LastSeen(t0, null, null))
        val visited = row.visit(UUID.randomUUID(), t0.plusSeconds(10))
        assertThat(visited.previousSeenAt).isEqualTo(t0)
        val changed = visited.ownChange(t0.plusSeconds(20))
        assertThat(changed).isEqualTo(visited.copy(seenAt = t0.plusSeconds(20)))
        assertThat(changed.ownChange(t0)).isEqualTo(changed)
    }

    @Test
    fun `the window holds others' changes after the previous visit, up to this one`() {
        val reader = UUID.randomUUID()
        val other = UUID.randomUUID()
        val upTo = t0.plusSeconds(100)
        assertThat(MemoNewsRule.inWindow(other, t0.plusSeconds(1), reader, t0, upTo)).isTrue()
        assertThat(MemoNewsRule.inWindow(null, t0.plusSeconds(1), reader, t0, upTo)).isTrue()
        assertThat(MemoNewsRule.inWindow(other, upTo, reader, t0, upTo)).isTrue()
        assertThat(MemoNewsRule.inWindow(reader, t0.plusSeconds(1), reader, t0, upTo)).isFalse()
        assertThat(MemoNewsRule.inWindow(other, t0, reader, t0, upTo)).isFalse()
        assertThat(MemoNewsRule.inWindow(other, upTo.plusNanos(1000), reader, t0, upTo)).isFalse()
    }
}
