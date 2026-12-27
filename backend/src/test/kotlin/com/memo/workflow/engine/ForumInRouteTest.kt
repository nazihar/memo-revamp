package com.memo.workflow.engine

import com.memo.workflow.ActionKind
import com.memo.workflow.BlockedReason
import com.memo.workflow.ForumOutcome
import com.memo.workflow.GroupMode
import com.memo.workflow.InstanceStatus
import com.memo.workflow.RouteEntry
import com.memo.workflow.RouteGroup
import com.memo.workflow.definition.Assignee
import com.memo.workflow.definition.AssigneeKind
import com.memo.workflow.definition.Definition
import com.memo.workflow.definition.DefinitionCompiler
import com.memo.workflow.definition.ParallelMode
import com.memo.workflow.definition.ResubmitPolicy
import com.memo.workflow.definition.StepAction
import com.memo.workflow.definition.StepDef
import com.memo.workflow.definition.StepType
import com.memo.workflow.engine.EngineFixtures.named
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * A committee in an approval route (ADR-0086): planned by the author as an entry of the route, or asked by the approver
 * whose turn it is, who still decides afterwards.
 */
class ForumInRouteTest {
    private val initiator = UUID(0, 1)
    private val head = UUID(0, 2)
    private val finance = UUID(0, 3)
    private val director = UUID(0, 4)
    private val secretary = UUID(0, 9)
    private val credit = RouteEntry.forum("credit")

    private fun transition(
        definition: Definition = DefinitionCompiler.SEQUENTIAL,
        blocked: () -> Set<UUID> = { emptySet() },
        ids: () -> UUID = EngineFixtures.ids(),
    ) = Transition(TransitionContext(ids, { if (it in blocked()) BlockedReason.INACTIVE else null }, maxApprovers = 5), definition)

    private fun people(vararg ids: UUID) = ids.map(RouteEntry::person)

    private fun Transition.started(route: List<RouteEntry>) = start(initiator, emptyList(), entries = route).accepted()

    private fun Transition.approve(
        state: InstanceState,
        person: UUID,
    ) = apply(state, Approve(person, state.openTaskOf(person).id)).accepted()

    private fun Transition.ask(
        state: InstanceState,
        person: UUID,
        remark: String? = "May we sign?",
    ) = apply(state, AskForum(person, state.openTaskOf(person).id, "credit", remark))

    private fun Transition.decide(
        state: InstanceState,
        outcome: ForumOutcome = ForumOutcome.APPROVED,
    ) = apply(state, ForumDecided(secretary, state.waitingFor().id, outcome, "Agreed")).accepted()

    private fun InstanceState.waitingFor() = round.steps.single { it.kind == StepKind.FORUM && it.state == StepState.ACTIVE }

    @Test
    fun `a committee planned in the route is waited for between the approvers, then the route goes on`() {
        val transition = transition()
        val started = transition.started(people(head) + credit + people(director)).state
        assertThat(started.round.steps.map { it.kind to it.state }).containsExactly(
            StepKind.APPROVE to StepState.ACTIVE,
            StepKind.FORUM to StepState.PENDING,
            StepKind.APPROVE to StepState.PENDING,
        )
        val reached = transition.approve(started, head)
        val step = reached.state.waitingFor()
        assertThat(reached.state.openTasks).isEmpty()
        assertThat(reached.effects).contains(Effect.EscalateToForum(Step.ROUTE_NODE, "credit", step.id))
        assertThat(reached.followUps.map { it.kind }).containsExactly(ActionKind.ESCALATE_TO_FORUM)
        assertThat(reached.state.round.steps).hasSize(3)

        val decided = transition.decide(reached.state)
        assertThat(decided.action.details).containsEntry("stepId", step.id.toString()).containsEntry("forum", "credit")
        assertThat(transition.approve(decided.state, director).state.status).isEqualTo(InstanceStatus.APPROVED)
    }

    @Test
    fun `a committee can come first or last, and its last word approves the item`() {
        val transition = transition()
        val first = transition.started(listOf(credit) + people(head))
        assertThat(first.effects.filterIsInstance<Effect.EscalateToForum>()).hasSize(1)
        assertThat(first.followUps.map { it.kind }).containsExactly(ActionKind.ESCALATE_TO_FORUM)
        val afterFirst = transition.decide(first.state).state
        // The committee has acted, so the initiator can no longer pull it back.
        assertThat(transition.apply(afterFirst, Recall(initiator)).refusal()).isEqualTo(Refusal.NOT_RECALLABLE)

        val last = transition.approve(transition.started(people(head) + credit).state, head)
        assertThat(transition.decide(last.state).state.status).isEqualTo(InstanceStatus.APPROVED)
        assertThat(transition.decide(last.state, ForumOutcome.REJECTED).state.status).isEqualTo(InstanceStatus.REJECTED)
        assertThat(transition.decide(last.state, ForumOutcome.RETURNED).state.status).isEqualTo(InstanceStatus.RETURNED)
    }

    @Test
    fun `the approver whose turn it is asks a committee, and still decides afterwards`() {
        val transition = transition()
        val started = transition.started(people(head, director)).state
        val asked = transition.ask(started, head).accepted()
        assertThat(asked.action.kind).isEqualTo(ActionKind.ESCALATE_TO_FORUM)
        assertThat(asked.action.remark).isEqualTo("May we sign?")
        assertThat(asked.state.openTasks).isEmpty()
        assertThat(asked.state.activeStep).isEqualTo(asked.state.waitingFor())
        assertThat(asked.state.status).isEqualTo(InstanceStatus.RUNNING)

        val back = transition.decide(asked.state)
        assertThat(back.state.status).isEqualTo(InstanceStatus.RUNNING)
        assertThat(back.state.currentAssignees).containsExactly(head)
        val next = transition.approve(back.state, head).state
        assertThat(next.currentAssignees).containsExactly(director)
        assertThat(transition.approve(next, director).state.status).isEqualTo(InstanceStatus.APPROVED)
    }

    @Test
    fun `rejected or returned by the asked committee ends the round, as when an approver does it`() {
        val transition = transition()
        val asked = transition.ask(transition.started(people(head, director)).state, head).accepted().state
        val rejected = transition.decide(asked, ForumOutcome.REJECTED).state
        assertThat(rejected.status).isEqualTo(InstanceStatus.REJECTED)
        assertThat(rejected.round.steps.map { it.state }).doesNotContain(StepState.ACTIVE, StepState.PENDING)
        val returned = transition.decide(asked, ForumOutcome.RETURNED).state
        assertThat(returned.status).isEqualTo(InstanceStatus.RETURNED)
        val again = transition.apply(returned, Resubmit(initiator, listOf(head, director))).accepted().state
        assertThat(again.currentAssignees).containsExactly(head)
    }

    @Test
    fun `an approval given in a group stays while one of the others asks a committee`() {
        val transition = transition()
        val group = RouteEntry(group = RouteGroup(GroupMode.ALL, people(head, finance)))
        val one = transition.approve(transition.started(listOf(group) + people(director)).state, head).state
        val asked = transition.ask(one, finance).accepted().state
        val back = transition.decide(asked).state
        assertThat(back.currentAssignees).containsExactly(finance)
        assertThat(transition.approve(back, finance).state.currentAssignees).containsExactly(director)
    }

    @Test
    fun `everyone in the group who had not decided yet gets it back, and those who left wait for an administrator`() {
        val gone = mutableSetOf<UUID>()
        val transition = transition(blocked = { gone })
        val group = RouteEntry(group = RouteGroup(GroupMode.ALL, people(head, finance)))
        val asked = transition.ask(transition.started(listOf(group)).state, head).accepted().state
        gone += finance
        val back = transition.decide(asked).state
        assertThat(back.currentAssignees).containsExactlyInAnyOrder(head, finance)
        assertThat(back.openTaskOf(finance).blocked).isEqualTo(BlockedReason.INACTIVE)
        assertThat(back.openTaskOf(head).blocked).isNull()
    }

    @Test
    fun `asking needs the approver whose turn it is, a question, and a type that lets people choose`() {
        val transition = transition()
        val state = transition.started(people(head, director)).state
        assertThat(transition.ask(state, head, " ").refusal()).isEqualTo(Refusal.REMARK_REQUIRED)
        val task = state.openTaskOf(head).id
        assertThat(transition.apply(state, AskForum(director, task, "credit", "Now?")).refusal()).isEqualTo(Refusal.NOT_ASSIGNEE)
        val asked = transition.ask(state, head).accepted().state
        assertThat(transition.apply(asked, AskForum(head, task, "credit", "Again?")).refusal()).isEqualTo(Refusal.TASK_NOT_OPEN)
        assertThat(transition.apply(asked, Approve(head, task)).refusal()).isEqualTo(Refusal.TASK_NOT_OPEN)

        val fixed = StepDef(id = "head", type = StepType.APPROVE, assignee = named(head), next = Definition.END)
        val typeDecides = transition(Definition(start = "head", steps = listOf(fixed)))
        assertThat(typeDecides.ask(typeDecides.start(initiator, emptyList()).accepted().state, head).refusal())
            .isEqualTo(Refusal.ACTION_NOT_ALLOWED)
    }

    @Test
    fun `a person asked a question first cannot ask a committee before the answer, and a recommendation is not a decision`() {
        val route = StepDef(id = "route", type = StepType.ROUTE, next = Definition.END, actions = EngineFixtures.ALL_ACTIONS)
        val review = StepDef(id = "review", type = StepType.REVIEW, assignee = named(finance), next = "route")
        val definition = Definition(start = "review", steps = listOf(review, route))
        val transition = transition(definition)
        val state = transition.started(people(head)).state
        assertThat(transition.ask(state, finance).refusal()).isEqualTo(Refusal.ACTION_NOT_ALLOWED)
        val turn = transition.approve(state, finance).state
        val task = turn.openTaskOf(head).id
        val waiting = transition.apply(turn, Ask(head, task, director, "Which building?")).accepted().state
        assertThat(transition.ask(waiting, head).refusal()).isEqualTo(Refusal.WAITING_FOR_ANSWER)
    }

    @Test
    fun `the initiator withdraws while an asked committee decides, and nothing stays open`() {
        val transition = transition()
        val asked = transition.ask(transition.started(people(head, director)).state, head).accepted().state
        val withdrawn = transition.apply(asked, Withdraw(initiator)).accepted().state
        assertThat(withdrawn.status).isEqualTo(InstanceStatus.WITHDRAWN)
        assertThat(withdrawn.round.steps.map { it.state }).containsOnly(StepState.SKIPPED)
        assertThat(transition.apply(asked, Recall(initiator)).refusal()).isEqualTo(Refusal.NOT_RECALLABLE)
    }

    @Test
    fun `a running item with a committee in its route moves to a newer version, and goes on there`() {
        val sharedIds = EngineFixtures.ids()
        val old = transition(ids = sharedIds)
        val target =
            Definition(
                start = "route",
                steps =
                    listOf(
                        StepDef(id = "route", type = StepType.ROUTE, next = "last"),
                        StepDef(id = "last", type = StepType.APPROVE, assignee = named(finance), next = Definition.END),
                    ),
            )
        val planned = old.approve(old.started(people(head) + credit).state, head).state
        val asked = old.ask(old.started(people(head)).state, head).accepted().state
        listOf(planned, asked).forEach { state ->
            val moved = old.apply(state, Migrate(UUID(0, 99), target, 1, 2)).accepted().state
            assertThat(moved.waitingFor()).isEqualTo(state.waitingFor())
        }
        val new = transition(target, ids = sharedIds)
        assertThat(new.decide(planned).state.currentAssignees).containsExactly(finance)
        val back = new.decide(asked).state
        assertThat(back.currentAssignees).containsExactly(head)
        assertThat(new.approve(back, head).state.currentAssignees).containsExactly(finance)
        // Where the route itself is gone there is nowhere to go on.
        val gone = Definition(start = "last", steps = listOf(target.step("last")))
        assertThat(old.apply(asked, Migrate(UUID(0, 99), gone, 1, 2)).refusal()).isEqualTo(Refusal.STEP_MISSING)
    }

    @Test
    fun `a committee is not a place to send an item back to`() {
        val route =
            StepDef(id = "route", type = StepType.ROUTE, next = Definition.END, actions = listOf(StepAction.APPROVE, StepAction.SEND_BACK))
        val transition = transition(Definition(start = "route", steps = listOf(route)))
        val reached = transition.started(people(head) + credit + people(director)).state.let { transition.approve(it, head).state }
        val state = transition.decide(reached).state
        val task = state.openTaskOf(director).id
        val (first, committee) = state.round.steps
        assertThat(
            transition.apply(state, SendBack(director, task, committee.id, "Again")).refusal(),
        ).isEqualTo(Refusal.NOT_AN_EARLIER_STEP)
        val back = transition.apply(state, SendBack(director, task, first.id, "Again")).accepted().state
        assertThat(
            transition
                .approve(back, head)
                .state
                .waitingFor()
                .routeIndex,
        ).isEqualTo(1)
    }

    private val cfo = UUID(0, 50)
    private val holders = mutableMapOf<UUID, List<UUID>>()

    /** A transition that knows who holds each position, and [substitutes]; the tests change both while an item runs. */
    private fun staffed(
        definition: Definition = DefinitionCompiler.SEQUENTIAL,
        substitutes: Map<UUID, UUID> = emptyMap(),
    ) = Transition(
        TransitionContext(
            EngineFixtures.ids(),
            { null },
            maxApprovers = 5,
            resolver =
                Resolver { assignee, owner ->
                    assignee.positionId?.let { Resolution(holders[it].orEmpty(), mapOf("positionId" to "$it")) }
                        ?: Resolver.NAMED.resolve(assignee, owner)
                },
            substituteOf = { substitutes[it] },
        ),
        definition,
    )

    @Test
    fun `whoever holds the position when the committee has decided gets the approval back, not who asked`() {
        holders[cfo] = listOf(head)
        val transition = staffed()
        val asked = transition.ask(transition.started(listOf(RouteEntry(positionId = cfo)) + people(director)).state, head).accepted().state
        assertThat(transition.decide(asked).state.currentAssignees).containsExactly(head)

        holders[cfo] = listOf(finance)
        val back = transition.decide(asked).state
        assertThat(back.currentAssignees).containsExactly(finance)
        assertThat(back.activeStep?.assignee).isEqualTo(finance)
        assertThat(transition.approve(back, finance).state.currentAssignees).containsExactly(director)

        holders[cfo] = emptyList()
        val vacant = transition.decide(asked).state
        assertThat(vacant.openTasks.single().blocked).describedAs("an administrator assigns it").isEqualTo(BlockedReason.UNRESOLVED)
        assertThat(vacant.openTasks.single().assignee).isNull()
    }

    @Test
    fun `a new holder takes the place of one who had not decided, and never adds to an approval already given`() {
        holders[cfo] = listOf(head)
        val transition = staffed()
        val route =
            listOf(RouteEntry(group = RouteGroup(GroupMode.ALL, listOf(RouteEntry(positionId = cfo)) + people(finance)))) + people(director)
        val started = transition.started(route).state

        // The position's holder approved before they left: only the other one is still to decide.
        val decided = transition.ask(transition.approve(started, head).state, finance).accepted().state
        holders[cfo] = listOf(UUID(0, 7))
        val back = transition.decide(decided).state
        assertThat(back.currentAssignees).containsExactly(finance)
        assertThat(transition.approve(back, finance).state.currentAssignees).containsExactly(director)

        // The holder asked: the other approval stays, and the new holder is needed.
        holders[cfo] = listOf(head)
        val asked = transition.ask(transition.approve(started, finance).state, head).accepted().state
        holders[cfo] = listOf(UUID(0, 7))
        val moved = transition.decide(asked).state
        assertThat(moved.currentAssignees).containsExactly(UUID(0, 7))
        assertThat(transition.approve(moved, UUID(0, 7)).state.currentAssignees).containsExactly(director)
    }

    @Test
    fun `an approval handed to somebody stays with them after the committee, and a substitute takes what comes back`() {
        holders[cfo] = listOf(head)
        val transition = staffed()
        val started = transition.started(listOf(RouteEntry(positionId = cfo))).state
        val handed = transition.apply(started, Reassign(UUID(0, 99), started.openTaskOf(head).id, director, "away")).accepted().state
        val asked = transition.ask(handed, director).accepted().state
        assertThat(transition.decide(asked).state.currentAssignees).containsExactly(director)

        val waiting = transition().let { t -> t.ask(t.started(people(head)).state, head).accepted().state }
        val back = staffed(substitutes = mapOf(head to finance)).decide(waiting).state
        assertThat(back.openTaskOf(finance).onBehalfOf).isEqualTo(head)
    }

    @Test
    fun `a parallel step that everyone decides is still approved after one of them asked`() {
        val route = StepDef(id = "route", type = StepType.ROUTE, next = "both")
        val both =
            StepDef(
                id = "both",
                type = StepType.PARALLEL,
                assignees = listOf(named(head), Assignee(AssigneeKind.PERSON, userId = finance)),
                mode = ParallelMode.ALL,
                next = Definition.END,
            )
        val transition = transition(Definition(start = "route", steps = listOf(route, both)))
        val reached = transition.approve(transition.started(people(director)).state, director).state
        val back = transition.decide(transition.ask(reached, head).accepted().state).state
        assertThat(back.currentAssignees).containsExactlyInAnyOrder(head, finance)
        val one = transition.approve(back, head).state
        assertThat(one.status).isEqualTo(InstanceStatus.RUNNING)
        assertThat(transition.approve(one, finance).state.status).isEqualTo(InstanceStatus.APPROVED)
    }

    @Test
    fun `resumed where it was returned, a committee added before that place is asked first, one that decided is not`() {
        val route = StepDef(id = "route", type = StepType.ROUTE, next = "last", actions = EngineFixtures.ALL_ACTIONS)
        val last =
            StepDef(
                id = "last",
                type = StepType.APPROVE,
                assignee = named(finance),
                next = Definition.END,
                actions = EngineFixtures.ALL_ACTIONS,
            )
        val transition = transition(Definition(start = "route", steps = listOf(route, last), resubmit = ResubmitPolicy.RESUME))

        fun returned(
            state: InstanceState,
            by: UUID,
        ) = transition.apply(state, Return(by, state.openTaskOf(by).id, "Again")).accepted().state

        fun again(
            state: InstanceState,
            entries: List<RouteEntry>,
        ) = transition.apply(state, Resubmit(initiator, emptyList(), entries = entries)).accepted().state

        val atDirector = transition.approve(transition.started(people(head, director)).state, head).state
        val added = again(returned(atDirector, director), people(head) + credit + people(director))
        assertThat(added.waitingFor().routeIndex).isEqualTo(1)
        val decided = transition.decide(added).state
        assertThat(decided.currentAssignees).containsExactly(director)
        // It has decided by now, so a second return goes straight back to who returned it.
        assertThat(again(returned(decided, director), people(head) + credit + people(director)).currentAssignees).containsExactly(director)

        // Returned by a step after the route: the same.
        val atLast = transition.approve(transition.started(people(head)).state, head).state
        assertThat(again(returned(atLast, finance), people(head)).currentAssignees).containsExactly(finance)
        assertThat(again(returned(atLast, finance), people(head) + credit).waitingFor().routeIndex).isEqualTo(1)
    }

    @Test
    fun `a route entry is one thing, and a committee is no member of a group`() {
        assertThat(RouteEntry(userId = head, forumKey = "credit").wellFormed).isFalse()
        assertThat(credit.wellFormed).isTrue()
        assertThat(RouteEntry(group = RouteGroup(GroupMode.ANY, people(head) + credit)).wellFormed).isFalse()
    }
}
