package com.memo.memo.internal

import com.memo.testsupport.PropertyRuns
import com.memo.workflow.ActionKind
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.choose
import io.kotest.property.arbitrary.constant
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.of
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/**
 * ADR-0073's one rule, over any sequence of changes by several people and their visits: for a person who looked before
 * (or changed it themselves), the memo is unread exactly when their next visit lists a change. A person's own change is
 * never news to them; claim, release, notify, route and the other non-news actions move nothing. The model runs the
 * same transitions ([LastSeen]) and the same rule ([MemoNewsRule]) the store and the visit use.
 */
class MemoNewsPropertyTest {
    private val people = List(PEOPLE) { UUID.randomUUID() }

    /** What a person did: a workflow action, or one of the other news kinds; null person is the system (auto-close). */
    data class Change(
        val person: Int?,
        val action: ActionKind?,
        val other: Other?,
    )

    enum class Other { NOTE, ATTACHMENT, DOCUMENT_VERSION, CLOSE }

    data class Visit(
        val person: Int,
        val repeat: Boolean,
    )

    @Test
    fun unreadExactlyWhenTheNextVisitListsAChange() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, histories) { steps ->
                val memo = Model(people)
                steps.forEach { step ->
                    when (step) {
                        is Change -> memo.change(step)
                        is Visit -> memo.visit(step)
                    }
                }
            }
        }

    /** One memo: its news, each person's marker, and the changes the card would list (by whom, when). */
    private class Model(
        private val people: List<UUID>,
    ) {
        private var clock = Instant.parse("2026-11-30T09:00:00Z")
        private var newsAt: Instant? = null
        private val rows = mutableMapOf<Int, LastSeen>()
        private val listed = mutableListOf<Pair<UUID?, Instant>>()

        private fun tick() = clock.plusNanos(1_000).also { clock = it }

        fun change(step: Change) {
            val at = tick()
            // Claim, release, notify, route and the other kinds that are not news: neither the memo nor any marker moves.
            if (step.action != null && !MemoNewsRule.isNews(step.action)) return
            listed += step.person?.let(people::get) to at
            // MemoNews.touch, after the change in the same transaction.
            val touched = tick()
            newsAt = touched
            val person = step.person ?: return
            rows[person] = rows[person]?.ownChange(touched) ?: LastSeen.firstChange(touched)
            assertThat(MemoNewsRule.unread(newsAt, rows.getValue(person).seenAt)).describedAs("own change").isFalse()
        }

        fun visit(step: Visit) {
            val reader = people[step.person]
            val old = rows[step.person]
            val unread = MemoNewsRule.unread(newsAt, old?.seenAt)
            val id = old?.visitId?.takeIf { step.repeat } ?: UUID.randomUUID()
            val row = old?.visit(id, tick()) ?: LastSeen.firstVisit(id, tick())
            rows[step.person] = row
            val previous = row.previousSeenAt
            when {
                old != null && old.visitId == id -> {
                    assertThat(row).isEqualTo(old)
                }

                // A true first visit lists nothing (the card shows only from the second visit on).
                previous == null -> {
                    assertThat(old).isNull()
                }

                else -> {
                    val changes = listed.filter { (by, at) -> MemoNewsRule.inWindow(by, at, reader, previous, row.seenAt) }
                    assertThat(changes.isNotEmpty()).describedAs("unread $unread, changes $changes").isEqualTo(unread)
                }
            }
        }
    }

    private val histories: Arb<List<Any>> =
        run {
            val person = Arb.int(0..PEOPLE - 1)
            val action = Arb.bind(person, Arb.of(*ActionKind.entries.toTypedArray())) { p, k -> Change(p, k, null) }
            val other = Arb.bind(person, Arb.of(*Other.entries.toTypedArray())) { p, o -> Change(p, null, o) }
            val system = Arb.constant(Change(null, null, Other.CLOSE))
            val visit = Arb.bind(person, Arb.boolean()) { p, r -> Visit(p, r) }
            Arb.list(Arb.choose<Any>(4 to action, 2 to other, 1 to system, 4 to visit), 0..MAX_STEPS)
        }

    private companion object {
        const val PEOPLE = 4
        const val MAX_STEPS = 60
    }
}
