package com.memo.memo.internal

import com.memo.common.authz.Policy
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantDsl
import com.memo.files.Files
import com.memo.identity.UserSummaries
import com.memo.jooq.tables.references.MEMO_NOTE
import com.memo.workflow.ActionEntry
import com.memo.workflow.ActionKind
import com.memo.workflow.WorkflowQueries
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

data class MemoVisitRequest(
    /** Made once per page visit by the client: the visit's idempotency key. The same id again changes nothing. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val visitId: UUID,
)

/**
 * A visit (ADR-0073, design E05 §9): when the reader last looked before this visit and what others changed since then.
 * Both are null on a first visit; [changes] is also null when nothing changed.
 */
data class MemoVisitView(
    val previousSeenAt: Instant? = null,
    val changes: SinceChanges? = null,
)

/**
 * What changed since the reader's previous visit, by others (design E05 §13). Restricted attachments are counted, never
 * named; notes give only their count and authors.
 */
data class SinceChanges(
    /** The reader's own latest workflow action and its remark, for the card's header ("when you returned it"). */
    val mine: SinceMine? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val resubmissions: List<SinceResubmission>,
    /** Every other workflow action that is news ([MemoNewsRule.ACTIONS]), oldest first. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val decisions: List<SinceDecision>,
    val document: SinceDocument? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val attachments: List<SinceAttachment>,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val restrictedAttachments: Int,
    val notes: SinceNotes? = null,
    /** When the memo was closed, if that happened since. */
    val closedAt: Instant? = null,
)

data class SinceMine(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: ActionKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
    val remark: String? = null,
)

data class SinceResubmission(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val by: Named,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
    val remark: String? = null,
)

data class SinceDecision(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val by: Named,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: ActionKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
)

/** The memo's document moved from version [from] (null: it had none then) to version [to]. */
data class SinceDocument(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val fileId: UUID,
    val from: Int? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val to: Int,
)

data class SinceAttachment(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val title: String,
)

data class SinceNotes(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val count: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val authors: List<Named>,
)

/**
 * Visits (ADR-0073): one upsert on the reader's own row, then the changes in the window (previous visit, this visit],
 * read under the same rules as the memo's lists. Not audited: a visit changes no business record, and the memo's
 * document opens are audited where they happen. Inside a read-write tenant transaction.
 */
@Service
class MemoVisits(
    private val memos: Memos,
    private val lastSeen: MemoLastSeenStore,
    private val news: MemoNews,
    private val queries: WorkflowQueries,
    private val attachments: MemoAttachmentStore,
    private val files: Files,
    private val users: UserSummaries,
    private val policy: Policy,
    private val tenantDsl: TenantDsl,
) {
    /** Records [visitId] for the signed-in reader of [memoId] (404 for anyone else, writing nothing) and answers it. */
    fun visit(
        memoId: UUID,
        visitId: UUID,
    ): MemoVisitView {
        val reader = checkNotNull((ActorContext.current().actor as? Actor.User)?.userId) { "a visit needs a signed-in user" }
        val memo = memos.get(memoId)
        val row = lastSeen.visit(memo.id, reader, visitId, news.now())
        val previous = row.previousSeenAt ?: return MemoVisitView()
        return MemoVisitView(previous, changes(memo, reader, previous, row.seenAt))
    }

    private fun changes(
        memo: Memo,
        reader: UUID,
        after: Instant,
        upTo: Instant,
    ): SinceChanges? {
        fun inWindow(
            by: UUID?,
            at: Instant,
        ) = MemoNewsRule.inWindow(by, at, reader, after, upTo)
        val actions =
            memo.workflowInstanceId
                ?.let(queries::history)
                .orEmpty()
                .filter { MemoNewsRule.isNews(it.kind) }
        val theirs = actions.filter { inWindow(it.actorId, it.occurredAt) }
        val added = attachments.present(memo.id).filter { inWindow(it.addedBy, it.addedAt) }.sortedBy { it.addedAt }
        val clearance = policy.clearanceRank()
        val (shown, restricted) = added.partition { it.effectiveRank(memo.classificationRank) <= clearance }
        val notes = notesBy(memo.id, after, upTo).filter { (author, at) -> inWindow(author, at) }
        val document = document(memo, reader, after, upTo)
        val closed = memo.closedAt?.takeIf { inWindow(null, it) }
        val listed = listOf(theirs, added, notes, listOfNotNull(document), listOfNotNull(closed))
        if (listed.all { it.isEmpty() }) return null
        val names =
            users
                .of((theirs.map { it.actorId } + notes.map { it.first }).toSet())
                .mapValues { it.value.displayName }
        val named = { id: UUID -> Named(id, names[id].orEmpty()) }
        val (resubmissions, decisions) = theirs.partition { it.kind == ActionKind.RESUBMIT }
        return SinceChanges(
            mine = actions.lastOrNull { it.actorId == reader && !it.occurredAt.isAfter(upTo) }?.let(::mine),
            resubmissions = resubmissions.map { SinceResubmission(named(it.actorId), it.occurredAt, it.remark) },
            decisions = decisions.map { SinceDecision(named(it.actorId), it.kind, it.occurredAt) },
            document = document,
            attachments = shown.map { SinceAttachment(it.id, it.title) },
            restrictedAttachments = restricted.size,
            notes = notes.takeIf { it.isNotEmpty() }?.let { SinceNotes(it.size, it.map { n -> n.first }.distinct().map(named)) },
            closedAt = closed,
        )
    }

    private fun mine(action: ActionEntry) = SinceMine(action.kind, action.occurredAt, action.remark)

    /** The document's versions since [after] by others: from the version current then to the latest up to [upTo]. */
    private fun document(
        memo: Memo,
        reader: UUID,
        after: Instant,
        upTo: Instant,
    ): SinceDocument? {
        val fileId = memo.documentFileId ?: return null
        val versions = files.versions(fileId, MAX_VERSIONS).filter { !it.uploadedAt.isAfter(upTo) }
        return versions
            .takeIf { all -> all.any { MemoNewsRule.inWindow(it.uploadedBy, it.uploadedAt, reader, after, upTo) } }
            ?.let { all ->
                SinceDocument(fileId, all.filter { !it.uploadedAt.isAfter(after) }.maxOfOrNull { it.number }, all.maxOf { it.number })
            }
    }

    /** Author and time of each note in the window: an index range on `(tenant_id, memo_id, created_at)`, no bodies. */
    private fun notesBy(
        memoId: UUID,
        after: Instant,
        upTo: Instant,
    ): List<Pair<UUID, Instant>> =
        tenantDsl
            .current()
            .select(MEMO_NOTE.AUTHOR_ID, MEMO_NOTE.CREATED_AT)
            .from(MEMO_NOTE)
            .where(MEMO_NOTE.MEMO_ID.eq(memoId), MEMO_NOTE.CREATED_AT.gt(after.utc()), MEMO_NOTE.CREATED_AT.le(upTo.utc()))
            .orderBy(MEMO_NOTE.CREATED_AT)
            .fetch { it.value1()!! to it.value2()!!.toInstant() }

    private companion object {
        /** Newest versions read for the document line; a memo's document has far fewer (design E05 §14: 20). */
        const val MAX_VERSIONS = 200
    }
}
