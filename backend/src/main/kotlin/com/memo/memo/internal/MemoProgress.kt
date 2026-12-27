package com.memo.memo.internal

import com.memo.identity.UserSummaries
import com.memo.org.OrgDirectory
import com.memo.workflow.GroupMode
import com.memo.workflow.RouteEntry
import com.memo.workflow.StepOutcome
import com.memo.workflow.StepProgress
import com.memo.workflow.StepProgressState
import com.memo.workflow.WorkflowForums
import com.memo.workflow.WorkflowQueries
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/**
 * One step of the memo's route as the Approvers card shows it (design E05 §6, §13): step [ordinal] of [of] in [round],
 * its [title] (the person, the position, the group's members or the definition step's name), who holds it (empty for a
 * vacant position: "Position holder"), and where it stands. [actedBy], acting for [actingFor], decided [outcome] at
 * [actedAt]; for STOPPED they say who withdrew or cancelled it, and when. A committee step names its [forum]; the meeting
 * date comes from the committee submissions the page reads (research Q1).
 */
data class StepProgressView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val ordinal: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val of: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val round: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val title: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val who: List<Named>,
    /** How several holders decide: any one of them, or all. */
    val mode: GroupMode?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: StepProgressState,
    val outcome: StepOutcome?,
    val actedBy: Named?,
    val actingFor: Named?,
    val actedAt: Instant?,
    /** When the step was reached. */
    val since: Instant?,
    /** When the current step is due, from its SLA. */
    val dueAt: Instant?,
    val forum: StepForumView?,
    /** The approver who asked the [forum] to decide before they do (ADR-0086). */
    val askedBy: Named? = null,
)

/**
 * The committee of a committee step: its id (as the committee's submissions name it, when known), its name, and whether
 * the memo waits for its decision.
 */
data class StepForumView(
    val id: UUID?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val key: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val waits: Boolean,
)

/**
 * The memo's route progress (X4): the workflow's progress of its current round, or of its last one once it ended, with
 * the route entries' names; for a draft or a discarded memo, the initiator's route as planned. A draft whose type's
 * definition has steps of its own (`FIXED`, `BOTH`) shows every step the workflow would take if it were submitted now,
 * from a dry run of the definition on the memo's details; when that cannot be planned, the route as planned. Reads the
 * workflow through [WorkflowQueries] only. Inside a tenant transaction.
 */
@Component
class MemoProgress(
    private val workflows: WorkflowQueries,
    private val users: UserSummaries,
    private val directory: OrgDirectory,
    private val forums: WorkflowForums,
) {
    /**
     * [type] is the memo's as [MemoTypes.forMemo] gives it; [route] and [holders] (today's holder of each of its positions)
     * are the memo's, as its view already read them.
     */
    fun of(
        memo: Memo,
        type: MemoType,
        route: List<RouteEntry>,
        holders: Map<UUID, UUID>,
    ): List<StepProgressView> {
        val instance = memo.workflowInstanceId
        return when {
            memo.status == MemoStatus.DRAFT && type.routePolicy != RoutePolicy.INITIATOR_DEFINED -> {
                workflowPlanned(memo, type, route).ifEmpty { planned(route, holders) }
            }

            memo.status == MemoStatus.DRAFT || memo.status == MemoStatus.DISCARDED -> {
                planned(route, holders)
            }

            instance != null -> {
                lines(memo, workflows.progress(instance))
            }

            else -> {
                emptyList()
            }
        }
    }

    private fun workflowPlanned(
        memo: Memo,
        type: MemoType,
        route: List<RouteEntry>,
    ): List<StepProgressView> = lines(memo, plannedSteps(memo, type, route))

    /** The steps the type's workflow would take if the draft were submitted now: a `FIXED` type's without a route, as submit does. */
    fun plannedSteps(
        memo: Memo,
        type: MemoType,
        route: List<RouteEntry>,
    ): List<StepProgress> {
        val initiator = memo.initiatorId ?: return emptyList()
        val routed = if (type.routePolicy == RoutePolicy.FIXED) emptyList() else route
        return workflows.planned(MemoWorkflowSubject.TYPE, memo.id, initiator, type.definitionKey, routed)
    }

    /** The workflow's lines, as it gives them: a running or ended round's, or a draft's planned ones. */
    fun lines(
        memo: Memo,
        steps: List<StepProgress>,
    ): List<StepProgressView> {
        val entries = steps.mapNotNull { it.routeEntry }
        val titles = titles(entries)
        val names =
            users.namesOn(
                memo,
                steps.flatMap { it.who + listOfNotNull(it.actedBy, it.actingFor, it.askedBy) } + entries.flatMap { it.people },
            )
        return steps.mapIndexed { index, step ->
            StepProgressView(
                ordinal = index + 1,
                of = steps.size,
                round = step.round,
                title = title(step, names, titles),
                who = step.who.map { named(it, names) },
                mode = step.mode,
                state = step.state,
                outcome = step.outcome,
                actedBy = step.actedBy?.let { named(it, names) },
                actingFor = step.actingFor?.let { named(it, names) },
                actedAt = step.actedAt,
                since = step.since,
                dueAt = step.dueAt,
                forum = step.forum?.let { StepForumView(it.id, it.key, it.name, it.waits) },
                askedBy = step.askedBy?.let { named(it, names) },
            )
        }
    }

    /** What the line is called: a route's entry by name (a committee as the forum module names it), or the definition step. */
    private fun title(
        step: StepProgress,
        names: Map<UUID, String>,
        titles: Map<UUID, String>,
    ): String {
        val entry = step.routeEntry
        val own = if (entry?.forumKey != null) step.forum?.name else entry?.let { label(it, names, titles) }
        return own ?: step.name ?: step.forum?.name ?: step.nodeId
    }

    /** The initiator's route before it is submitted: each entry PLANNED, with today's holders of its positions. */
    private fun planned(
        route: List<RouteEntry>,
        holders: Map<UUID, UUID>,
    ): List<StepProgressView> {
        val titles = titles(route)
        val who =
            route.map { entry ->
                (listOf(entry) + entry.group?.members.orEmpty()).mapNotNull { it.userId ?: it.positionId?.let(holders::get) }.distinct()
            }
        val committees = if (route.any { it.forumKey != null }) forums.forums().associateBy { it.key } else emptyMap()
        val names = names(who.flatten() + route.flatMap { it.people })
        return route.mapIndexed { index, entry ->
            StepProgressView(
                ordinal = index + 1,
                of = route.size,
                round = 1,
                title = entry.forumKey?.let { committees[it]?.name ?: it } ?: label(entry, names, titles),
                who = who[index].map { named(it, names) },
                mode = entry.group?.mode,
                state = StepProgressState.PLANNED,
                outcome = null,
                actedBy = null,
                actingFor = null,
                actedAt = null,
                since = null,
                dueAt = null,
                forum = entry.forumKey?.let { StepForumView(committees[it]?.id, it, committees[it]?.name ?: it, waits = true) },
            )
        }
    }

    private fun titles(entries: List<RouteEntry>): Map<UUID, String> =
        entries
            .flatMap { it.positions }
            .distinct()
            .takeIf { it.isNotEmpty() }
            ?.let { ids ->
                directory.positions(ids).mapValues { it.value.title }
            }.orEmpty()

    private fun names(ids: List<UUID>): Map<UUID, String> =
        ids
            .distinct()
            .takeIf { it.isNotEmpty() }
            ?.let { users.of(it).mapValues { (_, user) -> user.displayName } }
            .orEmpty()

    private fun named(
        id: UUID,
        names: Map<UUID, String>,
    ) = Named(id, names[id].orEmpty())

    /** A route entry by name: the person, the position's title, or the group's members one after the other. */
    private fun label(
        entry: RouteEntry,
        names: Map<UUID, String>,
        titles: Map<UUID, String>,
    ): String =
        entry.userId?.let { names[it] }
            ?: entry.positionId?.let { titles[it] }
            ?: entry.group
                ?.members
                ?.joinToString(", ") { label(it, names, titles) }
                .orEmpty()
}
