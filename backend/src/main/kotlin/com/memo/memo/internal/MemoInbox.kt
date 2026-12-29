package com.memo.memo.internal

import com.memo.common.authz.Policy
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.Cursors
import com.memo.identity.UserSummaries
import com.memo.workflow.ActionEntry
import com.memo.workflow.ActionKind
import com.memo.workflow.BlockedReason
import com.memo.workflow.MyTaskQueries
import com.memo.workflow.TaskAction
import com.memo.workflow.TaskItem
import com.memo.workflow.TaskRole
import com.memo.workflow.TaskSummaries
import com.memo.workflow.WorkflowForums
import com.memo.workflow.WorkflowQueries
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/** A memo as an inbox row shows it; a memo the reader may no longer see is a restricted placeholder (no subject). */
data class InboxMemo(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    val reference: String?,
    val subject: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val restricted: Boolean,
    /** The memo's type (NOTES 3); null when restricted. */
    val type: Named? = null,
)

data class InboxItem(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val taskId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val memo: InboxMemo,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val round: Int,
    val blocked: BlockedReason?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val assignedAt: Instant,
    /** A decision, an opinion asked for, or a question to answer (design E03 §12). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: TaskRole = TaskRole.DECIDE,
    /** The step the memo is at, by name. */
    val stepName: String? = null,
    /** Whom the holder acts for (a delegator, or the principal of a substitution). */
    val actingFor: Named? = null,
    /** Offered to several people: the first decision completes the step (design E04 §4.2). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val shared: Boolean = false,
    /** Who claimed the shared task, if anyone has. */
    val claimedBy: Named? = null,
    /** When the decision is due (design E05 §4.4); the inbox flags it once past. */
    val dueAt: Instant? = null,
    /** What the holder is asked to do, in the decision dialog's word (NOTES 2). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val action: TaskAction = TaskAction.APPROVE,
    /** Who handed the memo on to the holder (NOTES 4): null for a task the workflow made alone, and when restricted. */
    val from: Named? = null,
    /** Whether the holder follows the memo; false when restricted. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val watching: Boolean = false,
    /** News on the memo since the holder last looked (ADR-0073, NOTES 11); false when restricted. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val unread: Boolean = false,
)

data class InboxPage(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<InboxItem>,
    val nextCursor: String?,
    /** Every task the query matches, on its first page only (`queryMyTasks`; never from `listMyTasks`). */
    val total: Int? = null,
    /** When "due soon" ends: the end of the next working day (`queryMyTasks` only). */
    val dueSoonBefore: Instant? = null,
)

data class BoxItem(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    /** Null until the memo is numbered (ADR-0044). */
    val reference: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: MemoStatus,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val round: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val holders: List<Named>,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val updatedAt: Instant,
    /** The committee the memo waits on (ADR-0058), by name: "With the Credit Committee". */
    val withForum: String? = null,
    /** For a returned memo: who sent it back, when, and their remark (redesign E04 design §9.3). */
    val returned: BoxReturn? = null,
    /** For a memo in review: since when it is with its holders, or with the committee it waits on (item 37). */
    val waitingSince: Instant? = null,
)

/** The latest action that sent a memo back to its initiator, as the memo's note sheet shows it. */
data class BoxReturn(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val by: Named,
    val remark: String?,
)

/** The sent box's filter (redesign E04 design §9.3): only the memos in review, or only those returned. */
enum class SentStatus(
    val status: MemoStatus,
) {
    IN_REVIEW(MemoStatus.IN_REVIEW),
    RETURNED(MemoStatus.RETURNED),
}

data class BoxPage(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<BoxItem>,
    val nextCursor: String?,
)

/** The initiator's boxes (design E01 §5). Discarded drafts are closed. */
enum class MemoBox(
    val statuses: Set<MemoStatus>,
) {
    DRAFTS(setOf(MemoStatus.DRAFT)),
    SENT(setOf(MemoStatus.IN_REVIEW, MemoStatus.RETURNED)),
    CLOSED(
        setOf(
            MemoStatus.APPROVED,
            MemoStatus.REJECTED,
            MemoStatus.WITHDRAWN,
            MemoStatus.DISCARDED,
            MemoStatus.CANCELLED,
            MemoStatus.CLOSED,
        ),
    ),
}

data class HistoryAction(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val seq: Long,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: ActionKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val actor: Named,
    val actingFor: Named?,
    val remark: String?,
    val documentNumber: Int?,
    val sha256: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val occurredAt: Instant,
    /** The step the action concerns, by name (design E03 §12). */
    val step: String? = null,
    /** Who the task was handed to: forwarded, delegated, asked or referred. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val to: List<Named> = emptyList(),
    /**
     * What an automatic action was based on: `taken` and `inputs` of a branch (`ROUTE`), `message` of a notification,
     * `forum` of an escalation, `from` and `to` versions of a migration.
     */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val details: Map<String, Any?> = emptyMap(),
)

/** One round of a memo's history; [current] is false for earlier rounds, whose approvals no longer count. */
data class HistoryRound(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val round: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val current: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val actions: List<HistoryAction>,
    /** The reminders the initiator sent in this round (owner's update 25), oldest first. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val reminders: List<HistoryReminder> = emptyList(),
)

/**
 * The inbox, the initiator's boxes and a memo's history (design E01 §5, §10). Each page is a fixed number of queries:
 * the tasks or memos, one batch of summaries or holders, one batch of names. Inside a tenant transaction.
 */
@Service
class MemoInbox(
    private val memos: Memos,
    private val lists: MemoListStore,
    private val queries: WorkflowQueries,
    private val forumWaits: WorkflowForums,
    private val users: UserSummaries,
    private val policy: Policy,
    private val taskSummaries: TaskSummaries,
    private val filters: InboxQueries,
    private val myTasks: MyTaskQueries,
    private val reminders: MemoReminders,
) {
    /** `GET /inbox/tasks`: newest first, or by due time; the rows carry the redesign's fields, never a total. */
    fun tasks(
        cursor: String?,
        limit: Int,
        byDue: Boolean = false,
    ): InboxPage {
        val page = queries.myTasks(cursor, limit, byDue)
        return InboxPage(rows(page.items), page.nextCursor)
    }

    /**
     * `POST /inbox/tasks/query` at [now] (redesign E04 design §9.2): the caller's own tasks under the words, types and due
     * filter, in the query's order, with the total on the first page and when "due soon" ends.
     */
    fun tasks(
        query: CheckedInboxQuery,
        now: Instant,
    ): InboxPage {
        val page = myTasks.myTasks(filters.taskQuery(query, currentUser()), query.cursor, query.limit, now)
        return InboxPage(rows(page.items), page.nextCursor, page.total, page.dueSoonBefore)
    }

    /**
     * A page of tasks as inbox rows, in a fixed number of queries: the memos the reader may read (with type and watch), who
     * handed each task on, and the names. A memo the reader may no longer read is a restricted row: no reference, subject,
     * type or sender, and not watched (threat model E04 I3).
     */
    private fun rows(tasks: List<TaskItem>): List<InboxItem> {
        val memoIds =
            tasks
                .filter { it.subject.type == MemoWorkflowSubject.TYPE }
                .map { it.subject.id }
                .toSet()
        val memos = lists.taskRows(memoIds, currentUser(), policy.clearanceRank())
        val senders = myTasks.handedBy(tasks.filter { it.subject.id in memos }.map { it.taskId })
        val names =
            users
                .of(tasks.flatMap { listOfNotNull(it.onBehalfOf, it.claimedBy) }.toSet() + senders.values)
                .mapValues { it.value.displayName }
        val named = { id: UUID? -> id?.let { Named(it, names[it].orEmpty()) } }
        return tasks.map { task ->
            val id = task.subject.id
            val memo = memos[id]
            InboxItem(
                taskId = task.taskId,
                memo = InboxMemo(id, memo?.reference, memo?.subject, memo == null, memo?.let { Named(it.typeId, it.typeName) }),
                round = task.round,
                blocked = task.blocked,
                assignedAt = task.createdAt,
                kind = task.role,
                stepName = task.stepName,
                actingFor = named(task.onBehalfOf),
                shared = task.shared,
                claimedBy = named(task.claimedBy),
                dueAt = task.dueAt,
                action = task.action,
                from = memo?.let { named(senders[task.taskId]) },
                watching = memo?.watching == true,
                unread = memo?.unread == true,
            )
        }
    }

    /**
     * A page of the initiator's [box]; the sent box only in [status] when given (redesign E04 design §9.3). Returned memos
     * carry their latest return, read for the whole page at once.
     */
    fun box(
        box: MemoBox,
        cursor: String?,
        limit: Int,
        status: SentStatus? = null,
    ): BoxPage {
        require(status == null || box == MemoBox.SENT) { "only the sent box filters by status" }
        val size = limit.coerceIn(1, MAX_LIMIT)
        val rows = lists.box(currentUser(), status?.let { setOf(it.status) } ?: box.statuses, cursor?.let(Cursors::decode), size + 1)
        val items = rows.take(size)
        val holders = queries.holders(MemoWorkflowSubject.TYPE, items.filter { it.status == MemoStatus.IN_REVIEW }.map { it.id })
        val returns = taskSummaries.lastReturns(items.filter { it.status == MemoStatus.RETURNED }.mapNotNull { it.instanceId })
        val names = users.of(holders.values.flatten().toSet() + returns.values.map { it.actorId })
        val named = { id: UUID -> Named(id, names[id]?.displayName.orEmpty()) }
        val waiting = forumWaits.waitingOn(MemoWorkflowSubject.TYPE, items.filter { it.status == MemoStatus.IN_REVIEW }.map { it.id })
        val waits = taskSummaries.waits(items.filter { it.status == MemoStatus.IN_REVIEW }.mapNotNull { it.instanceId })
        return BoxPage(
            items.map { memo ->
                val returned =
                    memo.instanceId
                        ?.takeIf { memo.status == MemoStatus.RETURNED }
                        ?.let(returns::get)
                        ?.let { BoxReturn(it.at, named(it.actorId), it.remark) }
                BoxItem(
                    memo.id,
                    memo.reference,
                    memo.subject,
                    memo.status,
                    memo.round,
                    holders[memo.id].orEmpty().map(named),
                    memo.updatedAt,
                    waiting[memo.id]?.name,
                    returned,
                    memo.instanceId?.let(waits::get)?.let { if (memo.id in waiting) it.withForum else it.withHolders },
                )
            },
            if (rows.size > size) items.last().let { Cursors.encode(it.updatedAt, it.id) } else null,
        )
    }

    /** The memo's actions by round, newest round first; visible to whoever may see the memo. */
    fun history(id: UUID): List<HistoryRound> {
        val memo = memos.get(id)
        val instance = memo.workflowInstanceId ?: return emptyList()
        val actions = queries.history(instance)
        val names = users.of(actions.flatMap { listOfNotNull(it.actorId, it.actingForId) + handedTo(it) }.toSet())

        fun named(user: UUID) = Named(user, names[user]?.displayName.orEmpty())
        val reminded = reminders.history(id)
        return actions
            .groupBy { it.round }
            .toSortedMap(compareByDescending { it })
            .map { (round, entries) ->
                HistoryRound(
                    round = round,
                    current = round == memo.currentRound,
                    reminders = reminded[round].orEmpty(),
                    actions =
                        entries.map {
                            HistoryAction(
                                seq = it.seq,
                                kind = it.kind,
                                actor = named(it.actorId),
                                actingFor = it.actingForId?.let(::named),
                                remark = it.remark,
                                documentNumber = (it.snapshot["documentNumber"] as? Number)?.toInt(),
                                sha256 = it.snapshot["sha256"] as? String,
                                occurredAt = it.occurredAt,
                                step = it.stepName,
                                to = handedTo(it).map(::named),
                                details = it.details.filterKeys { key -> key !in INTERNAL && !(key == "to" && it.kind in HANDED_ON) },
                            )
                        },
                )
            }
    }

    /** The people a hand-on gave the task to, from its details (ids, ADR-0017). */
    private fun handedTo(entry: ActionEntry): List<UUID> =
        if (entry.kind !in HANDED_ON) {
            emptyList()
        } else {
            when (val to = entry.details["to"]) {
                is String -> listOf(UUID.fromString(to))
                is List<*> -> to.filterIsInstance<String>().map(UUID::fromString)
                else -> emptyList()
            }
        }

    private fun currentUser(): UUID =
        (ActorContext.current().actor as? Actor.User)?.userId ?: throw IllegalStateException("the inbox needs a signed-in user")

    private companion object {
        const val MAX_LIMIT = 100
        val HANDED_ON = setOf(ActionKind.FORWARD, ActionKind.DELEGATE, ActionKind.ASK, ActionKind.REFER)

        /** Details the history shows otherwise (the step by name) or that only the engine needs. */
        val INTERNAL = setOf("step", "toStep", "toStepId")
    }
}
