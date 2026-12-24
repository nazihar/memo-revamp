package com.memo.memo.internal.signing

import com.memo.testsupport.PropertyRuns
import com.memo.workflow.GroupMode
import com.memo.workflow.RouteEntry
import com.memo.workflow.StepApproval
import com.memo.workflow.StepProgress
import com.memo.workflow.StepProgressState
import io.kotest.property.Arb
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.list
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** Which signatures a route asks for, who has which, and how places follow their steps when the route changes. */
class SigningSlotsTest {
    private val a = UUID.randomUUID()
    private val b = UUID.randomUUID()
    private val c = UUID.randomUUID()

    private fun step(
        index: Int?,
        who: List<UUID>,
        seats: Int = 1,
        approves: Boolean = true,
        mode: GroupMode? = null,
        approvals: List<StepApproval> = emptyList(),
    ) = StepProgress(
        round = 1,
        nodeId = if (index == null) "cfo" else "route",
        name = null,
        routeIndex = index,
        routeEntry = null,
        doaGroup = null,
        who = who,
        mode = mode,
        state = StepProgressState.PLANNED,
        approves = approves,
        seats = seats,
        approvals = approvals,
    )

    private fun approval(
        by: UUID,
        actingFor: UUID? = null,
    ) = StepApproval(by, actingFor, 1, Instant.EPOCH, false)

    @Test
    fun `a review step signs nothing, each person of a group of all has a seat, a group of any one`() {
        val slots =
            SigningSlots.of(
                listOf(
                    step(0, listOf(a), approves = false),
                    step(1, listOf(b)),
                    step(2, listOf(a, b, c), seats = 3, mode = GroupMode.ALL),
                    step(3, listOf(a, b), seats = 1, mode = GroupMode.ANY),
                    step(null, listOf(c)),
                ),
            )
        assertThat(slots.map { it.key }).containsExactly("route:1", "route:2#0", "route:2#1", "route:2#2", "route:3", "step:cfo")
        assertThat(slots.map { it.order }).containsExactly(1, 2, 3, 4, 5, 6)
        assertThat(slots.map { it.holders }).containsExactly(listOf(b), listOf(a), listOf(b), listOf(c), listOf(a, b), listOf(c))
    }

    @Test
    fun `an approval sits in its person's seat, one acting for them in theirs, anyone else in a free one`() {
        val stranger = UUID.randomUUID()
        val approvals = listOf(approval(c), approval(stranger), approval(UUID.randomUUID(), actingFor = b))
        val slots = SigningSlots.of(listOf(step(0, listOf(a, b, c), seats = 3, approvals = approvals)))
        assertThat(slots.map { it.approval }).containsExactly(approvals[1], approvals[2], approvals[0])
    }

    @Test
    fun `a place follows its step when the route changes`() {
        val (x, y, z) = listOf(a, b, c).map { RouteEntry(userId = it) }
        assertThat(SigningSlots.moved(listOf(x, y), listOf(y, x))).isEqualTo(mapOf(0 to 1, 1 to 0))
        assertThat(SigningSlots.moved(listOf(x, y), listOf(x, z)))
            .describedAs("the new approver signs there")
            .isEqualTo(mapOf(0 to 0, 1 to 1))
        assertThat(SigningSlots.moved(listOf(x, y), listOf(y))).describedAs("the step taken out").isEqualTo(mapOf(1 to 0))
        assertThat(SigningSlots.moved(listOf(x), listOf(z, x))).isEqualTo(mapOf(0 to 1))
        assertThat(SigningSlots.withRouteIndex("route:2#1", 5)).isEqualTo("route:5#1")
        assertThat(SigningSlots.routeIndex("step:cfo")).isNull()
    }

    @Test
    fun `no two steps ever share a place, and an unchanged step keeps its own`() {
        val people = (0..5).map { RouteEntry(userId = UUID(0, it.toLong())) }
        val route = Arb.list(Arb.element(people), 0..6)
        runBlocking {
            checkAll(PropertyRuns.iterations, route, route) { before, after ->
                val moved = SigningSlots.moved(before, after)
                assertThat(moved.values).doesNotHaveDuplicates()
                assertThat(after.indices.toList()).containsAll(moved.values)
                assertThat(SigningSlots.moved(before, before)).isEqualTo(before.indices.associateWith { it })
            }
        }
    }
}
