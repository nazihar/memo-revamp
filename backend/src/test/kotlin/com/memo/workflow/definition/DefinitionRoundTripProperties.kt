package com.memo.workflow.definition

import com.memo.testsupport.PropertyRuns
import com.memo.workflow.AttributeType
import io.kotest.property.Arb
import io.kotest.property.arbitrary.flatMap
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.of
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * Generated definitions (design E03 §2): valid ones survive print → parse unchanged and pass the validator; the same
 * graphs with a link turned backwards are always refused as cycles (ADR-0038: going back is an action, not an edge).
 */
class DefinitionRoundTripProperties {
    private val validator = DefinitionValidator(null) { null }

    @Test
    fun `valid definitions round-trip and validate`() =
        runBlocking<Unit> {
            checkAll(300, definitions) { definition ->
                val printed = DefinitionJson.print(definition)
                assertThat(DefinitionJson.parse(printed)).isEqualTo(definition)
                val result = validator.validate(printed)
                assertThat(result.problems).isEmpty()
                assertThat(result.definition).isEqualTo(definition)
            }
        }

    @Test
    fun `a link back to an earlier step is always refused as a cycle`() =
        runBlocking<Unit> {
            checkAll(300, definitions) { definition ->
                val linear = definition.steps.filter { it.next != null }
                if (linear.size < 2) return@checkAll
                val last = linear.last()
                val looped =
                    definition.copy(steps = definition.steps.map { if (it.id == last.id) it.copy(next = linear.first().id) else it })
                assertThat(validator.validate(DefinitionJson.print(looped)).problems.map { it.code }).contains("CYCLE")
            }
        }

    /** A chain of 1–12 steps of random runnable types, each linking to the next; branches may also skip ahead or end. */
    private val definitions: Arb<Definition> =
        Arb.int(1..12).flatMap { size ->
            Arb
                .list(
                    Arb.of(
                        StepType.REVIEW,
                        StepType.APPROVE,
                        StepType.PARALLEL,
                        StepType.BRANCH,
                        StepType.NOTIFY,
                        StepType.ESCALATE_TO_FORUM,
                    ),
                    size..size,
                ).flatMap { types ->
                    Arb.list(Arb.long(1L..50L), size * 3..size * 3).map { seeds -> build(types, seeds) }
                }
        }

    private fun build(
        types: List<StepType>,
        seeds: List<Long>,
    ): Definition {
        val ids = types.indices.map { "s$it" }
        val withRoute = (seeds.first() % 3L == 0L) && types.isNotEmpty()
        val steps = types.mapIndexed { i, type -> step(i, type, ids, seeds, i == 0 && withRoute) }
        val attributes = if (seeds.last() % 2L == 0L) listOf(Attribute("classificationRank", AttributeType.INT)) else emptyList()
        // A quarter are bound to a subject type (ADR-0068): reviews go to a slot, approvals are due when the item says.
        val bound = seeds[2 % seeds.size] % 4L == 0L
        return Definition(
            attributes = attributes,
            resubmit = ResubmitPolicy.entries[(seeds[1] % 3L).toInt()],
            start = ids.first(),
            steps = if (bound) steps.map(::bind) else steps,
            subject = "test.slots".takeIf { bound },
        )
    }

    private fun bind(step: StepDef): StepDef =
        when (step.type) {
            StepType.REVIEW -> {
                step.copy(assignee = Assignee(AssigneeKind.SUBJECT, slot = "owner"))
            }

            StepType.APPROVE -> {
                step.copy(
                    sla =
                        Sla(
                            from = SlaFrom.SUBJECT,
                            remind = Remind("P5D", listOf("P5D")),
                            escalate = Escalate("P10D", EscalateAction.NOTIFY, Assignee(AssigneeKind.SUBJECT, slot = "chair")),
                        ),
                )
            }

            else -> {
                step
            }
        }

    private fun step(
        i: Int,
        type: StepType,
        ids: List<String>,
        seeds: List<Long>,
        route: Boolean,
    ): StepDef {
        val next = ids.getOrElse(i + 1) { Definition.END }
        val person = { k: Int -> Assignee(AssigneeKind.PERSON, UUID(0, seeds[(i * 3 + k) % seeds.size] + k * 100L)) }
        return when {
            route -> {
                StepDef(id = ids[i], type = StepType.ROUTE, name = "Approvers", next = next)
            }

            type == StepType.REVIEW -> {
                StepDef(id = ids[i], type = type, name = "Review $i", assignee = person(0), next = next)
            }

            type == StepType.APPROVE -> {
                StepDef(
                    id = ids[i],
                    type = type,
                    assignee = person(0),
                    actions = listOf(StepAction.APPROVE, StepAction.RETURN, StepAction.SEND_BACK),
                    remarks = listOf(StepAction.SEND_BACK),
                    sla = Sla("P2D", true),
                    next = next,
                )
            }

            type == StepType.PARALLEL -> {
                StepDef(
                    id = ids[i],
                    type = type,
                    assignees = listOf(person(0), person(1), person(2)),
                    mode = ParallelMode.N_OF_M,
                    n = 2,
                    next = next,
                )
            }

            type == StepType.BRANCH -> {
                StepDef(
                    id = ids[i],
                    type = type,
                    branches = listOf(Branch("true", ids.getOrElse(i + 2) { Definition.END })),
                    otherwise = next,
                )
            }

            type == StepType.NOTIFY -> {
                StepDef(
                    id = ids[i],
                    type = type,
                    recipients = listOf(Assignee(AssigneeKind.INITIATOR)),
                    message = "done",
                    next = next,
                )
            }

            else -> {
                StepDef(id = ids[i], type = type, forum = "board", next = next)
            }
        }
    }
}
