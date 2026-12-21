package com.memo.forum

import com.memo.testsupport.PropertyRuns
import com.memo.testsupport.subsetOf
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.choice
import io.kotest.property.arbitrary.constant
import io.kotest.property.arbitrary.enum
import io.kotest.property.arbitrary.flatMap
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.of
import io.kotest.property.arbitrary.orNull
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigInteger
import java.util.UUID

/** ADR-0057: the quorum evaluator's arithmetic and invariants over random rosters, rules and attendance. */
class QuorumProperties {
    @Test
    fun majorityIsMoreThanHalf() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, Arb.int(0..500)) { n ->
                val needed = Quorum.threshold(QuorumThreshold(ThresholdKind.MAJORITY), n)
                assertThat(needed * 2).isGreaterThan(n)
                assertThat((needed - 1) * 2).isLessThanOrEqualTo(n)
            }
        }

    @Test
    fun fractionIsTheExactFractionRoundedUp() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, Arb.int(0..500), Arb.int(1..10), Arb.int(1..10)) { n, denominator, numeratorSeed ->
                val numerator = (numeratorSeed - 1) % denominator + 1
                val needed = Quorum.threshold(QuorumThreshold(ThresholdKind.FRACTION, numerator, denominator), n)
                // needed is the smallest integer with needed * denominator >= n * numerator.
                val product = BigInteger.valueOf(n.toLong() * numerator)
                assertThat(BigInteger.valueOf(needed.toLong() * denominator)).isGreaterThanOrEqualTo(product)
                assertThat(BigInteger.valueOf((needed - 1L) * denominator)).isLessThan(product.max(BigInteger.ONE))
            }
        }

    @Test
    fun neededNeverFallsAsTheBasisGrows() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, thresholds, Arb.int(0..200)) { threshold, n ->
                assertThat(Quorum.threshold(threshold, n + 1)).isGreaterThanOrEqualTo(Quorum.threshold(threshold, n))
            }
        }

    @Test
    fun oneMoreAttendeeNeverBreaksQuorumWithoutAMajorityCondition() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { rule, meeting ->
                val before = Quorum.evaluate(rule, meeting.roster, meeting.attendance)
                val absent = meeting.roster.firstOrNull { it.memberId !in meeting.attendance } ?: return@checkAll
                val after = Quorum.evaluate(rule, meeting.roster, meeting.attendance + (absent.memberId to QuorumPresence()))
                if (before.quorate) assertThat(after.quorate).isTrue()
                assertThat(after.present).isGreaterThanOrEqualTo(before.present)
            }
        }

    @Test
    fun resultDoesNotDependOnRosterOrder() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { rule, meeting ->
                val forward = Quorum.evaluate(rule, meeting.roster, meeting.attendance)
                val backward = Quorum.evaluate(rule, meeting.roster.reversed(), meeting.attendance)
                assertThat(backward.copy(unmet = backward.unmet.sortedBy { it.toString() }))
                    .isEqualTo(forward.copy(unmet = forward.unmet.sortedBy { it.toString() }))
            }
        }

    @Test
    fun quorateExactlyWhenNothingIsUnmet() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { rule, meeting ->
                val result = Quorum.evaluate(rule, meeting.roster, meeting.attendance)
                assertThat(result.quorate).isEqualTo(result.unmet.isEmpty())
                assertThat(result.present).isLessThanOrEqualTo(meeting.roster.size)
                assertThat(result.needed).isGreaterThanOrEqualTo(rule.minimum)
            }
        }

    // ADR-0064 (Phase 4 E05 T4): alternates, departures and recusals.

    @Test
    fun alternatesNeverMeetARequiredRoleOrAnAttribute() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { rule, meeting ->
                val withAlternates = Quorum.evaluate(rule, meeting.roster, meeting.attendance)
                val holdersOnly = Quorum.evaluate(rule, meeting.roster, meeting.attendance.filterValues { !it.byAlternate })
                // The roles and the attributes met are those of the holders present; the alternates only add to the number.
                assertThat(withAlternates.unmet.filter { it.kind == UnmetKind.ROLE })
                    .isEqualTo(holdersOnly.unmet.filter { it.kind == UnmetKind.ROLE })
                assertThat(withAlternates.unmet.filter { it.kind == UnmetKind.COMPOSITION }.map { it.attribute to it.actual })
                    .isEqualTo(holdersOnly.unmet.filter { it.kind == UnmetKind.COMPOSITION }.map { it.attribute to it.actual })
                val alternates =
                    meeting.attendance.count { (member, presence) -> presence.byAlternate && meeting.counts(rule, member, presence) }
                assertThat(withAlternates.present).isEqualTo(holdersOnly.present + if (rule.alternatesCount) alternates else 0)
            }
        }

    @Test
    fun aDepartureNeverMakesAMeetingQuorate() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { rule, meeting ->
                val before = Quorum.evaluate(rule, meeting.roster, meeting.attendance)
                val leaving = meeting.attendance.keys.firstOrNull() ?: return@checkAll
                val after = Quorum.evaluate(rule, meeting.roster, meeting.attendance - leaving)
                if (!before.quorate) assertThat(after.quorate).isFalse()
                assertThat(after.present).isLessThanOrEqualTo(before.present)
            }
        }

    @Test
    fun aRecusalNeverMakesAnItemQuorate() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { rule, meeting ->
                val before = Quorum.evaluate(rule, meeting.roster, meeting.attendance)
                val (member, presence) = meeting.attendance.entries.firstOrNull { !it.value.recused } ?: return@checkAll
                val after = Quorum.evaluate(rule, meeting.roster, meeting.attendance + (member to presence.copy(recused = true)))
                if (!before.quorate) assertThat(after.quorate).isFalse()
            }
        }

    @Test
    fun remoteAttendanceCountsOnlyWhenTheRuleSaysSo() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { rule, meeting ->
                val inRoom = meeting.attendance.mapValues { it.value.copy(remote = false) }
                val remote = meeting.attendance.mapValues { it.value.copy(remote = true) }
                val all = Quorum.evaluate(rule.copy(remoteCounts = false), meeting.roster, remote)
                assertThat(all.present).isZero()
                assertThat(Quorum.evaluate(rule.copy(remoteCounts = true), meeting.roster, remote).present)
                    .isEqualTo(Quorum.evaluate(rule, meeting.roster, inRoom).present)
            }
        }

    // Phase 5 E05 T2 (ADR-0064 amended): a member present for the item but not voting on it.

    @Test
    fun aNotVotingSeatNeverAddsToAnItemsQuorum() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { base, meeting ->
                val rule = base.copy(recusedCount = false)
                val (member, presence) = meeting.attendance.entries.firstOrNull() ?: return@checkAll
                val silent = meeting.attendance + (member to presence.copy(notVoting = true))
                val withSeat = Quorum.evaluate(rule, meeting.roster, silent)
                // Without recusedCount the seat counts for nothing: as if it were empty.
                assertThat(withSeat).isEqualTo(Quorum.evaluate(rule, meeting.roster, meeting.attendance - member))
                val before = Quorum.evaluate(rule, meeting.roster, meeting.attendance)
                assertThat(withSeat.present).isLessThanOrEqualTo(before.present)
                if (!before.quorate) assertThat(withSeat.quorate).isFalse()
            }
        }

    @Test
    fun aNotVotingSeatCountsExactlyAsARecusedSeat() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, meetings) { rule, meeting ->
                val (member, presence) = meeting.attendance.entries.firstOrNull() ?: return@checkAll
                val silent = meeting.attendance + (member to presence.copy(recused = false, notVoting = true))
                val recused = meeting.attendance + (member to presence.copy(recused = true, notVoting = false))
                assertThat(Quorum.evaluate(rule, meeting.roster, silent)).isEqualTo(Quorum.evaluate(rule, meeting.roster, recused))
            }
        }

    data class Meeting(
        val roster: List<QuorumSeat>,
        val attendance: Map<UUID, QuorumPresence>,
    ) {
        /** Whether [member] present as [presence] counts towards the number under [rule] (alternates aside). */
        fun counts(
            rule: QuorumRule,
            member: UUID,
            presence: QuorumPresence,
        ): Boolean {
            val seat = roster.single { it.memberId == member }
            return seat.role.countable &&
                (rule.counts == QuorumCounts.ALL || seat.voting) &&
                (rule.remoteCounts || !presence.remote) &&
                (rule.recusedCount || (!presence.recused && !presence.notVoting))
        }
    }

    private val thresholds: Arb<QuorumThreshold> =
        Arb.choice(
            Arb.constant(QuorumThreshold(ThresholdKind.MAJORITY)),
            Arb.int(1..10).flatMap { d -> Arb.int(1..d).map { n -> QuorumThreshold(ThresholdKind.FRACTION, n, d) } },
            Arb.int(1..20).map { QuorumThreshold(ThresholdKind.COUNT, count = it) },
        )

    private val rules: Arb<QuorumRule> =
        run {
            val roles = Arb.subsetOf(ForumRole.entries, 1..2).map { it.toList() }
            val composition =
                Arb.of("independent", "management").flatMap { a -> Arb.int(1..4).map { QuorumComposition(a, atLeast = it) } }
            Arb.bind(
                thresholds,
                Arb.int(1..5),
                Arb.list(roles, 0..2),
                Arb.list(composition, 0..2),
                Arb.of(QuorumCounts.VOTING, QuorumCounts.ALL),
                Arb.boolean(),
                Arb.boolean(),
                Arb.boolean(),
            ) { threshold, minimum, required, comp, counts, remote, alternates, recused ->
                QuorumRule(
                    counts = counts,
                    threshold = threshold,
                    minimum = minimum,
                    required = required,
                    composition = comp,
                    remoteCounts = remote,
                    alternatesCount = alternates,
                    recusedCount = recused,
                )
            }
        }

    private val meetings: Arb<Meeting> =
        run {
            val attributeSets = Arb.subsetOf(listOf("independent", "management"))
            val seat = Arb.bind(Arb.enum<ForumRole>(), Arb.boolean(), attributeSets) { role, voting, a -> Triple(role, voting, a) }
            val presence =
                Arb.bind(Arb.boolean(), Arb.boolean(), Arb.boolean(), Arb.boolean()) { r, a, x, n ->
                    QuorumPresence(remote = r, byAlternate = a, recused = x, notVoting = n)
                }
            Arb.list(seat, 1..15).flatMap { seats ->
                val roster = seats.mapIndexed { i, (role, voting, attributes) -> QuorumSeat(UUID(0, i.toLong()), role, voting, attributes) }
                Arb.list(presence.orNull(0.5), roster.size..roster.size).map { presences ->
                    Meeting(roster, roster.zip(presences).mapNotNull { (s, p) -> p?.let { s.memberId to it } }.toMap())
                }
            }
        }
}
