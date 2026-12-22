package com.memo.room

import com.memo.room.internal.RoomReads
import com.memo.testsupport.Person
import com.memo.testsupport.SqlRecorder
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * The room reads' budgets (review S6, design §3 and §5: 150 ms each): a room's summary, "My review rooms" and the
 * committee's rooms run a number of statements that does not grow with the matters of a room or the rooms listed (before
 * the fix: one invitee query per matter in the summary, one per room and matter in "My review rooms", and two per room in
 * the committee's list after the paper rule ran over every room of the committee), and each answers within its budget
 * here. The counts and times are printed for the epic log.
 */
class RoomReadsIT : RoomFixture() {
    @Autowired lateinit var sql: SqlRecorder

    @Autowired lateinit var roomReads: RoomReads

    /** The statements [block] runs as [person], and the median of its times over [RUNS] runs, in ms. */
    private fun <T> measured(
        person: Person,
        block: () -> T,
    ): Pair<Int, Long> {
        // Once to warm the caches (the committee, its type), then recorded, then timed.
        asUser(person.account) { block() }
        val statements = asUser(person.account) { sql.record(block) }.second.size
        val times =
            (0 until RUNS).map {
                val start = System.nanoTime()
                asUser(person.account) { block() }
                (System.nanoTime() - start) / NANOS_PER_MS
            }
        return statements to times.sorted()[RUNS / 2]
    }

    private fun summary(
        person: Person,
        room: UUID,
    ) = measured(person) { roomReads.summary(room) }

    private fun mine(person: Person) = measured(person) { roomReads.mine() }

    private fun listed(person: Person) = measured(person) { roomReads.ofForum(brc, emptySet()) }

    @Test
    fun `the summary, my rooms and the committee's rooms read in statements that do not grow, within 150 ms`() {
        val (one, oneMatters) = openRoom(CREDIT)
        assertThat(signOff(d1, one, oneMatters.single())).hasStatus(HttpStatus.CREATED)
        val summaryOne = listOf(summary(secretary, one.id), summary(d1, one.id))
        val mineOne = mine(d1)
        val listedOne = listOf(listed(secretary), listed(d1))

        val (five, fiveMatters) = openRoom(*MATTERS)
        fiveMatters.take(2).forEach { assertThat(signOff(d1, five, it)).hasStatus(HttpStatus.CREATED) }
        openRoom(CREDIT, LIQUIDITY)
        val summaryFive = listOf(summary(secretary, five.id), summary(d1, five.id))
        val mineThree = mine(d1)
        val listedThree = listOf(listed(secretary), listed(d1))
        println(
            "RoomReadsIT statements and median ms: summary (secretary, invitee) one matter $summaryOne, five $summaryFive; " +
                "my rooms one room $mineOne, three $mineThree; committee's rooms (secretary, invitee) one $listedOne, three $listedThree",
        )

        assertThat(summaryFive.map { it.first }).isEqualTo(summaryOne.map { it.first })
        assertThat(mineThree.first).isEqualTo(mineOne.first)
        assertThat(listedThree.map { it.first }).isEqualTo(listedOne.map { it.first })
        (summaryFive + mineThree + listedThree).forEach { (_, ms) -> assertThat(ms).isLessThan(BUDGET_MS) }
    }

    private companion object {
        val MATTERS = arrayOf(CREDIT, LIQUIDITY, "Capital plan", "Credit policy exceptions", "Large exposures report")
        const val RUNS = 5
        const val NANOS_PER_MS = 1_000_000L
        const val BUDGET_MS = 150L
    }
}
