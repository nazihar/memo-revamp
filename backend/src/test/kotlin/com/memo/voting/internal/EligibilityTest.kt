package com.memo.voting.internal

import com.memo.forum.ForumRole
import com.memo.forum.PassBase
import com.memo.meeting.FilledSeat
import com.memo.meeting.ItemElectorate
import com.memo.meeting.VoterSeat
import com.memo.testsupport.PropertyRuns
import io.kotest.property.Arb
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.int
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * Who may vote on an item (design §1.2; test plan T3 `EligibilityTest`): the holder present, or the alternate counted for an
 * absent holder, on a voting seat; never the recused or those staying without a vote, recusal first; each refusal with its
 * reason; the base at close. A Kotest property checks over random electorates that at most one person votes per seat,
 * exactly for the seats that may vote now, and nobody recused or not voting ever does.
 */
class EligibilityTest {
    private val a = id()
    private val alternateOfA = id()
    private val b = id()
    private val c = id()
    private val secretary = id()
    private val observer = id()

    private val roster =
        listOf(
            VoterSeat(id(), a, ForumRole.CHAIR, true, alternateOfA),
            VoterSeat(id(), b, ForumRole.MEMBER, true, null),
            VoterSeat(id(), c, ForumRole.MEMBER, true, null),
            VoterSeat(id(), secretary, ForumRole.SECRETARY, false, null),
            VoterSeat(id(), observer, ForumRole.OBSERVER, false, null),
        )

    private fun seat(holder: UUID) = roster.single { it.holderId == holder }.memberId

    private fun electorate(
        filled: List<FilledSeat>,
        steppedOut: Set<UUID> = emptySet(),
        recused: Set<UUID> = emptySet(),
        notVoting: Set<UUID> = emptySet(),
    ) = ItemElectorate(UUID.randomUUID(), UUID.randomUUID(), roster, filled, steppedOut, recused, notVoting, true, 2, filled.size)

    private fun filledBy(
        holder: UUID,
        by: UUID = holder,
        recused: Boolean = false,
        notVoting: Boolean = false,
    ) = FilledSeat(seat(holder), by, by != holder, false, recused, notVoting)

    @Test
    fun `the holder present votes for their seat, the alternate for an absent holder's`() {
        val present = electorate(listOf(filledBy(a), filledBy(b)))
        assertThat(Eligibility.of(a, present)).isEqualTo(Standing(seat(a), null, null))
        assertThat(Eligibility.of(alternateOfA, present).reason).isEqualTo(Ineligible.SEAT_TAKEN)

        val standingIn = electorate(listOf(filledBy(a, alternateOfA), filledBy(b)))
        assertThat(Eligibility.of(alternateOfA, standingIn)).isEqualTo(Standing(seat(a), a, null))
        assertThat(Eligibility.of(a, standingIn).reason).isEqualTo(Ineligible.NOT_PRESENT)
        assertThat(Eligibility.of(c, standingIn).reason).isEqualTo(Ineligible.NOT_PRESENT)
    }

    @Test
    fun `each refusal says why, recusal first`() {
        val e =
            electorate(
                listOf(filledBy(a, recused = true), filledBy(b, notVoting = true), filledBy(secretary)),
                steppedOut = setOf(c),
                recused = setOf(a),
                notVoting = setOf(b),
            )
        assertThat(Eligibility.of(a, e).reason).isEqualTo(Ineligible.RECUSED)
        assertThat(Eligibility.of(b, e).reason).isEqualTo(Ineligible.NOT_VOTING)
        assertThat(Eligibility.of(c, e).reason).isEqualTo(Ineligible.STEPPED_OUT)
        assertThat(Eligibility.of(secretary, e).reason).isEqualTo(Ineligible.NON_VOTING_SEAT)
        assertThat(Eligibility.of(observer, e).reason).isEqualTo(Ineligible.NON_VOTING_SEAT)
        assertThat(Eligibility.of(id(), e).reason).isEqualTo(Ineligible.NO_SEAT)
        // Recused and staying without a vote at once: recused.
        assertThat(Eligibility.of(a, e.copy(notVoting = setOf(a, b))).reason).isEqualTo(Ineligible.RECUSED)
        assertThat(Eligibility.seatsNow(e)).isEmpty()
    }

    @Test
    fun `the base is the seats eligible now, or in office, plus every seat that voted`() {
        val e = electorate(listOf(filledBy(a), filledBy(b)), recused = setOf(c))
        val voted = setOf(seat(c))
        assertThat(Eligibility.base(PassBase.ELIGIBLE_PRESENT, e, voted)).containsExactlyInAnyOrder(seat(a), seat(b), seat(c))
        assertThat(Eligibility.base(PassBase.VOTES_CAST, e, emptySet())).containsExactlyInAnyOrder(seat(a), seat(b))
        assertThat(Eligibility.seatsInOffice(e)).containsExactlyInAnyOrder(seat(a), seat(b))
        assertThat(Eligibility.base(PassBase.ELIGIBLE_IN_OFFICE, electorate(listOf(filledBy(a))), emptySet()))
            .containsExactlyInAnyOrder(seat(a), seat(b), seat(c))
    }

    /** A random committee and who fills its seats for the item, as the live quorum would answer it. */
    private val electorates =
        arbitrary {
            val seats =
                List(Arb.int(1..SEATS).bind()) {
                    VoterSeat(id(), id(), ForumRole.MEMBER, Arb.boolean().bind(), id().takeIf { Arb.boolean().bind() })
                }
            val recused = seats.map { it.holderId }.filter { Arb.int(0..4).bind() == 0 }.toSet()
            val notVoting = seats.map { it.holderId }.filter { it !in recused && Arb.int(0..4).bind() == 0 }.toSet()
            val steppedOut = mutableSetOf<UUID>()
            val filled =
                seats.mapNotNull { s ->
                    val out = s.holderId in recused || s.holderId in notVoting
                    when (Arb.int(0..3).bind()) {
                        0 -> null
                        1 -> if (s.alternateId != null && !out) FilledSeat(s.memberId, s.alternateId, true, false, false, false) else null
                        2 -> null.also { steppedOut += s.holderId }
                        else -> FilledSeat(s.memberId, s.holderId, false, false, s.holderId in recused, s.holderId in notVoting)
                    }
                }
            ItemElectorate(id(), id(), seats, filled, steppedOut, recused, notVoting, true, 1, filled.size)
        }

    @Test
    fun `at most one person votes per seat, for exactly the seats that may vote now, never the recused or not voting`() {
        runBlocking {
            checkAll(PropertyRuns.iterations, electorates) { e ->
                val people = (e.roster.map { it.holderId } + e.roster.mapNotNull { it.alternateId } + id()).distinct()
                val standings = people.associateWith { Eligibility.of(it, e) }
                val voters = standings.filterValues { it.eligible }
                assertThat(voters.values.map { it.seat }).doesNotHaveDuplicates()
                assertThat(voters.values.map { it.seat }.toSet()).isEqualTo(Eligibility.seatsNow(e))
                voters.forEach { (person, standing) ->
                    assertThat(person).isNotIn(e.recused).isNotIn(e.notVoting)
                    val filled = e.filled.single { it.memberId == standing.seat }
                    assertThat(filled.userId).isEqualTo(person)
                    assertThat(
                        standing.forUserId,
                    ).isEqualTo(
                        e.roster
                            .single { it.memberId == standing.seat }
                            .holderId
                            .takeIf { filled.byAlternate },
                    )
                }
                standings.filterValues { !it.eligible }.values.forEach { assertThat(it.reason).isNotNull() }
                e.recused.forEach { assertThat(standings.getValue(it).reason).isEqualTo(Ineligible.RECUSED) }
            }
        }
    }

    private fun id(): UUID = UUID.randomUUID()

    private companion object {
        const val SEATS = 9
    }
}
