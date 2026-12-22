package com.memo.meeting.internal.attendance

import com.memo.forum.ForumRole
import com.memo.testsupport.PropertyRuns
import io.kotest.property.Arb
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.enum
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.orNull
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * The presenter rule (design E07 §1.3, test plan T2 "unit: the presenter rule"): role × presence × recusal from the item in
 * progress (the lead's decision on review S9: a recused chair does not preside over that item).
 */
class PresenterRuleTest {
    private val secretary = UUID.randomUUID()
    private val chair = UUID.randomUUID()
    private val vice = UUID.randomUUID()
    private val member = UUID.randomUUID()
    private val manager = UUID.randomUUID()
    private val seats =
        mapOf(secretary to ForumRole.SECRETARY, chair to ForumRole.CHAIR, vice to ForumRole.VICE_CHAIR, member to ForumRole.MEMBER)

    private fun role(
        actor: UUID,
        vararg present: UUID,
        managesAll: Boolean = false,
    ) = PresenterRule.role(actor, managesAll, seats, present.toSet())

    @Test
    fun `secretaries and forums manage move whoever is present, absent themselves or not`() {
        assertThat(role(secretary)).isEqualTo(PresenterRole.SECRETARY)
        assertThat(role(secretary, chair, vice)).isEqualTo(PresenterRole.SECRETARY)
        assertThat(role(manager, managesAll = true)).isEqualTo(PresenterRole.MANAGER)
        // A chair who also holds forums.manage moves as the manager when not presiding.
        assertThat(role(chair, managesAll = true)).isEqualTo(PresenterRole.MANAGER)
    }

    @Test
    fun `the chair presides when present, and the vice-chair only when no chair is`() {
        assertThat(role(chair, chair)).isEqualTo(PresenterRole.CHAIR)
        assertThat(role(chair)).describedAs("the chair absent").isNull()
        assertThat(role(chair, vice)).describedAs("the chair absent, the vice-chair present").isNull()
        assertThat(role(vice, chair, vice)).describedAs("the vice-chair while the chair is present").isNull()
        assertThat(role(vice, vice)).describedAs("the vice-chair while the chair is absent").isEqualTo(PresenterRole.VICE_CHAIR)
        assertThat(role(vice)).describedAs("the vice-chair absent").isNull()
        assertThat(role(member, member, chair)).describedAs("a member present").isNull()
        assertThat(role(UUID.randomUUID(), chair)).describedAs("someone without a seat").isNull()
    }

    @Test
    fun `a chair recused from the item in progress does not preside over it, the vice-chair does, the chair reads a note`() {
        val recused = setOf(chair)
        assertThat(PresenterRule.role(chair, false, seats, setOf(chair, vice), recused)).isNull()
        assertThat(PresenterRule.role(vice, false, seats, setOf(chair, vice), recused)).isEqualTo(PresenterRole.VICE_CHAIR)
        assertThat(PresenterRule.standsDown(chair, seats, setOf(chair, vice), recused)).isTrue()
        assertThat(PresenterRule.standsDown(vice, seats, setOf(chair, vice), recused)).isFalse()
        // Both recused: nobody presides over the item; the secretary still moves the meeting on.
        assertThat(PresenterRule.presiding(seats, setOf(chair, vice), setOf(chair, vice))).isEmpty()
        assertThat(PresenterRule.role(secretary, false, seats, setOf(chair, vice), setOf(chair, vice, secretary)))
            .isEqualTo(PresenterRole.SECRETARY)
        // A chair absent and recused would not preside anyway: no note.
        assertThat(PresenterRule.standsDown(chair, seats, setOf(vice), recused)).isFalse()
        // A chair who also holds forums.manage still moves the meeting on, as the manager.
        assertThat(PresenterRule.role(chair, true, seats, setOf(chair), recused)).isEqualTo(PresenterRole.MANAGER)
    }

    @Test
    fun `with no chair seat at all, a vice-chair present presides`() {
        val noChair = seats - chair
        assertThat(PresenterRule.role(vice, false, noChair, setOf(vice))).isEqualTo(PresenterRole.VICE_CHAIR)
        assertThat(PresenterRule.presiding(noChair, emptySet())).isEmpty()
    }

    @Test
    fun `what is shown is the seat held today, else the manager`() {
        assertThat(PresenterRule.shown(ForumRole.SECRETARY)).isEqualTo(PresenterRole.SECRETARY)
        assertThat(PresenterRule.shown(ForumRole.CHAIR)).isEqualTo(PresenterRole.CHAIR)
        assertThat(PresenterRule.shown(ForumRole.VICE_CHAIR)).isEqualTo(PresenterRole.VICE_CHAIR)
        assertThat(PresenterRule.shown(ForumRole.MEMBER)).isEqualTo(PresenterRole.MANAGER)
        assertThat(PresenterRule.shown(null)).isEqualTo(PresenterRole.MANAGER)
    }

    /** Any committee and register: whoever presides is present in a chair's seat, and never a vice-chair beside a chair present. */
    @Test
    fun `nobody absent and no one without a chair's seat presides, a present chair excludes every vice-chair`() =
        runBlocking<Unit> {
            val seat = Arb.enum<ForumRole>().orNull(0.2)
            checkAll(PropertyRuns.iterations, Arb.list(seat, 0..8), Arb.list(Arb.boolean(), 8..8), Arb.boolean()) { roles, here, manages ->
                val people = roles.indices.map { UUID.randomUUID() }
                val committee = people.zip(roles).mapNotNull { (p, r) -> r?.let { p to it } }.toMap()
                val present = people.filterIndexed { i, _ -> here[i] }.toSet()
                val recused = people.filterIndexed { i, _ -> !here[(i + 3) % 8] }.toSet()
                assertThat(PresenterRule.presiding(committee, present, recused).intersect(recused)).isEmpty()
                val presiding = PresenterRule.presiding(committee, present)
                assertThat(present).containsAll(presiding)
                assertThat(presiding.map { committee[it] }).allMatch { PresenterRule.maySeat(it) }
                if (committee.any { it.value == ForumRole.CHAIR && it.key in present }) {
                    assertThat(presiding.map { committee[it] }).containsOnly(ForumRole.CHAIR)
                }
                people.forEach { person ->
                    val role = PresenterRule.role(person, manages, committee, present)
                    val expected =
                        when {
                            committee[person] == ForumRole.SECRETARY -> PresenterRole.SECRETARY
                            manages -> PresenterRole.MANAGER
                            person in presiding -> PresenterRule.shown(committee[person])
                            else -> null
                        }
                    assertThat(role).isEqualTo(expected)
                }
            }
        }
}
