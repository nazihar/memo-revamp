package com.memo.memo.internal

import com.memo.common.authz.Policy
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.Cursors
import com.memo.identity.UserSummaries
import com.memo.workflow.Involvement
import com.memo.workflow.TaskSummaries
import com.memo.workflow.WorkflowForums
import com.memo.workflow.WorkflowInvolvement
import com.memo.workflow.WorkflowQueries
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/**
 * The Inbox's memo lists (2026-12-14): Drafts, the author's memos sent back, Ongoing and Ended, each a page of the memos
 * the reader has a part in under the query, with their part, where the memo is now, and the bell. A fixed number of
 * queries a page: the memos (and their total on the first page), the reader's part in their workflows, the holders, the
 * returns, the committees waited on, and the names. Inside a tenant transaction.
 */
@Service
class MyMemos(
    private val store: MyMemoStore,
    private val policy: Policy,
    private val involvement: WorkflowInvolvement,
    private val queries: WorkflowQueries,
    private val taskSummaries: TaskSummaries,
    private val forumWaits: WorkflowForums,
    private val users: UserSummaries,
) {
    fun page(
        query: CheckedMemoListQuery,
        now: Instant,
    ): MyMemoPage {
        val user = currentUser()
        val clearance = policy.clearanceRank()
        val rows = store.page(user, clearance, query, now, query.limit + 1)
        val page = rows.take(query.limit)
        val next = if (rows.size > query.limit) page.last().let { Cursors.encode(it.at, it.id) } else null
        val total =
            when {
                query.after != null -> null
                next == null -> page.size
                else -> store.count(user, clearance, query, now)
            }
        return MyMemoPage(items(user, page), next, total)
    }

    private fun items(
        user: UUID,
        page: List<MyMemoRow>,
    ): List<MyMemoItem> {
        if (page.isEmpty()) return emptyList()
        val moving = page.filter { it.status == MemoStatus.IN_REVIEW }.map { it.id }
        val parts = involvement.of(user, MemoWorkflowSubject.TYPE, page.filter { it.instanceId != null }.map { it.id })
        val holders = queries.holders(MemoWorkflowSubject.TYPE, moving)
        val returns = taskSummaries.lastReturns(page.filter { it.status == MemoStatus.RETURNED }.mapNotNull { it.instanceId })
        val waiting = forumWaits.waitingOn(MemoWorkflowSubject.TYPE, moving)
        val names =
            users
                .of(holders.values.flatten().toSet() + returns.values.map { it.actorId } + page.mapNotNull { it.initiatorId })
                .mapValues { it.value.displayName }
        val named = { id: UUID -> Named(id, names[id].orEmpty()) }
        return page.map { row ->
            val mine = parts[row.id]
            val part = partOf(row.kind, mine)
            val authored = part == MemoPart.INITIATOR || part == MemoPart.COAUTHOR
            MyMemoItem(
                id = row.id,
                reference = row.reference,
                subject = row.subject,
                type = Named(row.typeId, row.typeName),
                status = row.status,
                round = row.round,
                part = part,
                waiting = mine?.openRole != null || (authored && row.status == MemoStatus.RETURNED),
                lastAction = mine?.lastAction,
                lastActionAt = mine?.lastActionAt,
                mentioned = row.mentioned,
                initiator = row.initiatorId?.takeIf { part != MemoPart.INITIATOR }?.let(named),
                holders = holders[row.id].orEmpty().map(named),
                stepName = mine?.stepName?.takeIf { row.status == MemoStatus.IN_REVIEW },
                withForum = waiting[row.id]?.name,
                returned =
                    row.instanceId
                        ?.takeIf { row.status == MemoStatus.RETURNED }
                        ?.let(returns::get)
                        ?.let { BoxReturn(it.at, named(it.actorId), it.remark) },
                updatedAt = row.updatedAt,
                endedAt = row.at.takeIf { row.status in MyMemoView.ENDED.statuses },
                watching = row.watch != null,
                authored = authored,
                unread = row.unread,
            )
        }
    }

    /** The part a row shows: the participant row's kind; an approver who was only asked for an opinion or an answer gave one. */
    private fun partOf(
        kind: ParticipantKind,
        mine: Involvement?,
    ): MemoPart =
        when (kind) {
            ParticipantKind.INITIATOR -> MemoPart.INITIATOR
            ParticipantKind.COAUTHOR -> MemoPart.COAUTHOR
            ParticipantKind.APPROVER -> if (mine == null || mine.decides) MemoPart.APPROVER else MemoPart.OPINION
            ParticipantKind.COPY -> MemoPart.COPY
            ParticipantKind.SHARED -> MemoPart.SHARED
            ParticipantKind.NOTIFIED -> MemoPart.NOTIFIED
            ParticipantKind.FORUM -> MemoPart.COMMITTEE
        }

    private fun currentUser(): UUID =
        (ActorContext.current().actor as? Actor.User)?.userId ?: throw IllegalStateException("the inbox needs a signed-in user")
}
