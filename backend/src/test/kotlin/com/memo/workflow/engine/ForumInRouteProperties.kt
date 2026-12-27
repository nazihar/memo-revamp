package com.memo.workflow.engine

import com.memo.testsupport.subsetOf
import com.memo.workflow.ActionKind
import com.memo.workflow.ForumOutcome
import com.memo.workflow.GroupMode
import com.memo.workflow.InstanceStatus
import com.memo.workflow.RouteEntry
import com.memo.workflow.RouteGroup
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.choose
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * Committees in a route and asked by approvers, in random routes and orders (ADR-0086): no approval given is ever lost or
 * asked for again, nobody is skipped, one step runs at a time, and the item is approved only when every entry of its route
 * has had its say.
 */
class ForumInRouteProperties {
    private val initiator = UUID(0, 0)
    private val secretary = UUID(0, 99)
    private val people = (1L..6L).map { UUID(0, it) }

    @Test
    fun `no approval is lost and nobody is skipped, whoever asks a committee and when`() =
        runBlocking<Unit> {
            var approved = 0
            checkAll(1_000, routes, moves) { route, script -> if (run(route, script) == InstanceStatus.APPROVED) approved++ }
            assertThat(approved).describedAs("routes that reached the end").isGreaterThanOrEqualTo(100)
        }

    private fun run(
        route: List<RouteEntry>,
        script: List<Int>,
    ): InstanceStatus {
        val transition = Transition(TransitionContext(EngineFixtures.ids(), { null }, maxApprovers = 6))
        var state = transition.start(initiator, emptyList(), entries = route).accepted().state
        check(route, state, emptySet())
        for (move in script) {
            if (state.status != InstanceStatus.RUNNING) break
            val given = state.approvals()
            state = transition.apply(state, command(state, move)).accepted().state
            check(route, state, given)
        }
        return state.status
    }

    /** Moves 0 to 5 approve, by one of those whose turn it is; 6 to 8 ask a committee; a committee asked always approves. */
    private fun command(
        state: InstanceState,
        move: Int,
    ): Command {
        val waiting = state.activeStep?.takeIf { it.kind == StepKind.FORUM }
        if (waiting != null) return ForumDecided(secretary, waiting.id, ForumOutcome.APPROVED)
        val task = state.openDecisions[move % state.openDecisions.size]
        val holder = checkNotNull(task.assignee)
        return if (move < ASKS) Approve(holder, task.id) else AskForum(holder, task.id, "asked", "Shall we?")
    }

    private fun InstanceState.approvals(): Set<UUID> =
        round.steps
            .flatMap { it.tasks }
            .filter { it.outcome == ActionKind.APPROVE }
            .map { it.id }
            .toSet()

    private fun check(
        route: List<RouteEntry>,
        state: InstanceState,
        given: Set<UUID>,
    ) {
        assertThat(state.approvals()).describedAs("approvals given stay").containsAll(given)
        val approvers =
            state.round.steps
                .flatMap { it.tasks }
                .filter { it.outcome == ActionKind.APPROVE }
                .map { it.assignee }
        assertThat(approvers).describedAs("nobody approves twice").doesNotHaveDuplicates()
        if (state.status == InstanceStatus.RUNNING) {
            val active = state.round.steps.single { it.state == StepState.ACTIVE }
            assertThat(state.openTasks).isEqualTo(active.tasks.filter { it.state == TaskState.OPEN })
            assertThat(state.openTasks.isEmpty()).describedAs("someone has it, or a committee").isEqualTo(active.kind == StepKind.FORUM)
        } else {
            assertThat(state.status).isEqualTo(InstanceStatus.APPROVED)
            route.forEachIndexed { index, entry -> assertHeard(entry, state.round.steps.filter { it.routeIndex == index }, approvers) }
        }
    }

    private fun assertHeard(
        entry: RouteEntry,
        steps: List<Step>,
        approvers: List<UUID?>,
    ) {
        assertThat(steps.single().state).isEqualTo(StepState.DONE)
        val group = entry.group
        when {
            entry.forumKey != null -> assertThat(steps.single().kind).isEqualTo(StepKind.FORUM)
            group?.mode == GroupMode.ANY -> assertThat(approvers).containsAnyElementsOf(entry.people)
            else -> assertThat(approvers).containsAll(entry.people)
        }
    }

    /** One to six people split over the route: alone or in groups, with committees among them. */
    private val routes: Arb<List<RouteEntry>> =
        Arb.bind(Arb.subsetOf(people, 1..6), Arb.list(Arb.int(0..4), 6..6)) { chosen, shapes ->
            val left = ArrayDeque(chosen.toList())
            val route = mutableListOf<RouteEntry>()
            shapes.forEachIndexed { index, shape ->
                when {
                    shape == 0 && route.size < MAX_ENTRIES -> {
                        route += RouteEntry.forum("planned-$index")
                    }

                    shape in 1..2 && left.size >= 2 -> {
                        val members = listOf(left.removeFirst(), left.removeFirst()).map(RouteEntry::person)
                        route += RouteEntry(group = RouteGroup(if (shape == 1) GroupMode.ALL else GroupMode.ANY, members))
                    }

                    left.isNotEmpty() -> {
                        route += RouteEntry.person(left.removeFirst())
                    }
                }
            }
            route.ifEmpty { listOf(RouteEntry.person(people.first())) }
        }

    private val moves: Arb<List<Int>> =
        Arb.list(Arb.choose(3 to 0, 2 to 1, 1 to 2, 1 to 6, 1 to 7), 5..40)

    private companion object {
        const val ASKS = 6
        const val MAX_ENTRIES = 6
    }
}
