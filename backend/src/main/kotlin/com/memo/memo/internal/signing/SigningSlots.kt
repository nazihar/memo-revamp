package com.memo.memo.internal.signing

import com.memo.workflow.RouteEntry
import com.memo.workflow.StepApproval
import com.memo.workflow.StepProgress
import java.util.UUID

/**
 * One signature a memo's approval route asks for (ADR-0084): a step, and a seat in it when several people must approve.
 * [key] names it in stored places and requests; [order] counts the signatures from 1 as the route takes them, which is what
 * a template's `{{signature.approverN}}` means.
 */
data class SigningSlot(
    val key: String,
    val order: Int,
    /** The step's index among the memo's steps, 0 first. */
    val step: Int,
    /** Who would sign there now: the seat's person when the step names one for it. */
    val holders: List<UUID>,
    /** The approval given for it, if any. */
    val approval: StepApproval?,
)

/** The signatures of a route's steps, in order; a review step and a committee's sign nothing. */
object SigningSlots {
    private const val ROUTE = "route:"
    private const val NODE = "step:"
    private const val SEAT = "#"

    fun of(steps: List<StepProgress>): List<SigningSlot> {
        var order = 0
        return steps.flatMapIndexed { index, step ->
            if (!step.approves) return@flatMapIndexed emptyList()
            val seats = maxOf(1, step.seats, step.approvals.size)
            // When all of a step's people decide, each has their own seat.
            val each = seats == step.who.size
            val seated = seated(step, seats)
            (0 until seats).map { seat ->
                order++
                SigningSlot(
                    key = keyOf(step) + if (seats > 1) "$SEAT$seat" else "",
                    order = order,
                    step = index,
                    holders = if (each) listOf(step.who[seat]) else step.who,
                    approval = seated[seat],
                )
            }
        }
    }

    private fun keyOf(step: StepProgress): String =
        step.routeIndex?.let { "$ROUTE$it" } ?: "$NODE${step.nodeId}${step.doaGroup?.let { ":$it" }.orEmpty()}"

    /** The step's approvals by seat: each in its person's own seat when they have one, the others in the first free ones. */
    private fun seated(
        step: StepProgress,
        seats: Int,
    ): Map<Int, StepApproval> {
        val taken = linkedMapOf<Int, StepApproval>()
        val rest =
            step.approvals.filter { approval ->
                val own = step.who.indexOf(approval.actingFor ?: approval.actorId)
                val free = seats == step.who.size && own >= 0 && own !in taken
                if (free) taken[own] = approval
                !free
            }
        val open = (0 until seats).filter { it !in taken }.iterator()
        rest.forEach { if (open.hasNext()) taken[open.next()] = it }
        return taken
    }

    /** The route entry a slot belongs to; null for a step the workflow names itself. */
    fun routeIndex(slot: String): Int? =
        slot
            .takeIf { it.startsWith(ROUTE) }
            ?.removePrefix(ROUTE)
            ?.substringBefore(SEAT)
            ?.toIntOrNull()

    fun withRouteIndex(
        slot: String,
        index: Int,
    ): String = "$ROUTE$index" + if (SEAT in slot) SEAT + slot.substringAfter(SEAT) else ""

    /**
     * Where each step of [before] is in [after], by index: the same entry wherever it moved to; else, for a step whose
     * approver was replaced, the new entry at its place; absent when the step was taken out.
     */
    fun moved(
        before: List<RouteEntry>,
        after: List<RouteEntry>,
    ): Map<Int, Int> {
        val same = linkedMapOf<Int, Int>()
        before.forEachIndexed { i, entry ->
            after.indices.firstOrNull { after[it] == entry && it !in same.values }?.let { same[i] = it }
        }
        val free = after.indices - same.values.toSet()
        // The steps replaced and the new ones pair up in order only when nothing was added or taken out besides.
        val replaced = before.indices - same.keys
        val pairs = if (before.size == after.size) replaced.zip(free) else replaced.filter { it in free }.map { it to it }
        return same + pairs
    }
}
