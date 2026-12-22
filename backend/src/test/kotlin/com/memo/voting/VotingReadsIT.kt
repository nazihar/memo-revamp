package com.memo.voting

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.meeting.CirculationFixture
import com.memo.meeting.ItemVoters
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.SqlRecorder
import com.memo.voting.internal.CircularReminders
import com.memo.voting.internal.VoteReads
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Duration
import java.time.Instant

/**
 * The two N+1 reads of the E05/E07 review (S7), as `RegisterReadsIT` guards the register: "Votes waiting for you" and the
 * circulation sweep's reminder pass read in a number of statements that does not grow with the votes of a circulation,
 * and a pass with nothing new to remind reads one. Before the fix (the same scenario on the old code): `/me/votes` 29, 73
 * and 95 statements with one, two and three circulations out (one, three and one votes); the pass with nothing due 5,
 * 11 and 15; a pass inside the reminder window with everyone reminded 95. After: 24, 42 and 60 (18 a circulation,
 * whatever its votes); 4, 4 and 4; 1. The counts are printed for the epic log.
 */
class VotingReadsIT : CirculationFixture() {
    @Autowired lateinit var sql: SqlRecorder

    @Autowired lateinit var voteReads: VoteReads

    @Autowired lateinit var reminders: CircularReminders

    @Autowired lateinit var itemVoters: ItemVoters

    /** The statements of the director's "Votes waiting for you", and how many it lists. */
    private fun mine(): Pair<Int, Int> =
        asUser(director.account) { sql.record { voteReads.mine(null, PAGE) } }.let { (page, sql) -> page.items.size to sql.size }

    /** The statements of one reminder pass at [now], as the sweep runs it: in the tenant, in a transaction of its own. */
    private fun pass(now: Instant): Int =
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("voting-circulation-sweep") {
                transactions.inTenant(tenant.id) { sql.record { reminders.due(now) }.second.size }
            }
        }

    private fun out(vararg subjects: String): MeetingRow {
        val (draft, _) = circulation(*subjects)
        assertThat(circulate(draft)).hasStatusOk()
        return row(draft.id)
    }

    @Test
    fun `votes waiting and the reminder pass read per circulation, not per vote`() {
        val first = out("Waiting reads, first")
        val one = mine()
        val idleOne = pass(Instant.now())
        out("Waiting reads, second A", "Waiting reads, second B", "Waiting reads, second C")
        val two = mine()
        val idleTwo = pass(Instant.now())
        out("Waiting reads, third")
        val three = mine()
        val idleThree = pass(Instant.now())
        val window = first.endsAt.minus(Duration.ofHours(23))
        pass(window) // the reminders go out once
        val again = pass(window)
        println(
            "VotingReadsIT statements: /me/votes ${listOf(one, two, three)} (listed to statements); " +
                "reminder pass, nothing due ${listOf(idleOne, idleTwo, idleThree)}; again inside the window $again",
        )

        assertThat(listOf(two.first - one.first, three.first - two.first)).containsExactly(3, 1)
        // A circulation of three votes costs what one of one vote does.
        assertThat(three.second - two.second).isEqualTo(two.second - one.second)
        assertThat(two.second - one.second).isLessThanOrEqualTo(MAX_PER_CIRCULATION)
        // Outside the window: the votes, their meetings and each committee type's hours, whatever their number.
        assertThat(listOf(idleTwo, idleThree)).containsOnly(idleOne)
        assertThat(idleOne).isLessThanOrEqualTo(MAX_IDLE)
        // Every vote reminded already: the one query that finds none.
        assertThat(again).isEqualTo(1)
    }

    @Test
    fun `the electorates read together are those read one by one`() {
        val c = out("Electorate, credit", "Electorate, liquidity")
        val items = transactions.readInTenant(tenant.id) { voteStore.ofMeetings(listOf(c.id)) }.map { it.itemId }
        declare(director, c, items.first())
        val together = transactions.readInTenant(tenant.id) { itemVoters.nowAll(c.id, items) }
        val alone = transactions.readInTenant(tenant.id) { items.associateWith { itemVoters.now(c.id, it) } }
        assertThat(together).isEqualTo(alone)
        assertThat(together.getValue(items.first()).recused).contains(director.id)
    }

    private companion object {
        const val PAGE = 50
        const val MAX_PER_CIRCULATION = 20
        const val MAX_IDLE = 4
    }
}
