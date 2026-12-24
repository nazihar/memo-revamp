package com.memo.memo.internal

import com.memo.audit.AuditLog
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.MarkBody
import com.memo.common.marks.MarkContent
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.files.Files
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * A person's own marks on a memo's document (feature updates, item 2): highlights, notes and drawings, theirs alone. Whoever
 * may open the memo may mark it, whatever its state; the memo is read first with the reader's rule, so a memo they cannot
 * see answers 404 and their marks come back only with their access. Nothing here takes or returns another person's id: an
 * operation on somebody else's mark answers as for an unknown one. Audited by counts, never by words or place.
 */
@Service
class MemoMarks(
    private val memos: Memos,
    private val store: MemoMarkStore,
    private val sent: MemoSentCommentStore,
    private val files: Files,
    private val audit: AuditLog,
    private val limiter: RateLimiter,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) {
    /** The caller's live marks on [memoId], on every version of its document. */
    fun list(memoId: UUID): MemoMarksView {
        val memo = memos.get(memoId)
        val user = signedIn()
        val ops = sent.sentOps(memo.id, user)
        return MemoMarksView(store.live(memo.id, user).map { view(it, ops) })
    }

    /** Applies [request] to the caller's marks on [memoId], in a transaction of its own. */
    fun apply(
        memoId: UUID,
        request: MemoMarkOpsRequest,
    ): MemoMarkOpsResponse {
        if (request.ops.size !in 1..MAX_BATCH) {
            throw MemoRejectedException(listOf(FieldProblem("ops", "BATCH", "Send 1 to $MAX_BATCH operations at a time.")))
        }
        val tenant = TenantContext.current()
        transactions.readInTenant(tenant) { memos.get(memoId) }
        limiter.consume(RateLimit.MEMO_MARK_OPS_PER_USER, "$tenant:${signedIn()}")
        return transactions.inTenant(tenant) {
            val memo = memos.get(memoId)
            val user = signedIn()
            store.lock(user)
            val at = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)
            val batch =
                MarkBatch(
                    memo.id,
                    user,
                    store.byIds(user, request.ops.map { it.markId }.toSet()),
                    store.use(memo.id, user),
                    at.toInstant(),
                ) {
                    versionOf(memo, it)
                }
            val results = request.ops.map(batch::apply)
            batch.changed().forEach { (mark, new) -> if (new) store.insert(mark, at) else store.update(mark, at) }
            if (batch.grew && store.use(memo.id, user).bytes > QUOTA_BYTES) {
                throw MemoRejectedException(
                    listOf(FieldProblem("ops", "QUOTA", "Your notes on this memo are at their limit: delete some first.")),
                )
            }
            if (batch.counts.isNotEmpty()) {
                audit.record("memo.marks.changed", Memos.OBJECT_TYPE, memo.id.toString(), after = batch.counts)
            }
            val ops = sent.sentOps(memo.id, user)
            MemoMarkOpsResponse(results, batch.touched().map { view(it, ops) })
        }
    }

    /** The number of version [versionId] when it is a version of [memo]'s own document, else null. */
    private fun versionOf(
        memo: Memo,
        versionId: UUID,
    ): Int? = memo.documentFileId?.let { file -> files.version(versionId)?.takeIf { it.fileId == file }?.number }

    private fun view(
        mark: MemoMark,
        sentOps: Set<UUID>,
    ) = MemoMarkView(
        id = mark.id,
        type = mark.type,
        colour = mark.colour,
        versionId = mark.place.versionId,
        version = mark.place.version,
        page = mark.place.page,
        body = mark.content?.let { MemoMarkBodyView(it.rects, it.point, it.strokes, it.text, it.quote) },
        deleted = mark.deleted,
        sent = mark.head.op in sentOps,
        updatedAt = mark.updatedAt,
    )

    private fun signedIn(): UUID =
        checkNotNull((ActorContext.currentOrNull()?.actor as? Actor.User)?.userId) { "marks need a signed-in user" }

    companion object {
        /** The most operations one batch carries. */
        const val MAX_BATCH = 100

        /** The bytes one person's marks may take on one memo. */
        const val QUOTA_BYTES: Long = 2L * 1024 * 1024
    }
}

/**
 * One batch of [user]'s operations on their marks on [memoId], each standing alone, in memory: [existing] are their marks the
 * batch names (on any memo), [use] what they keep there. The newest change wins for the whole mark; an older one, or one on a
 * deleted mark, is taken and changes nothing, so a batch sent again does no harm.
 */
internal class MarkBatch(
    private val memoId: UUID,
    private val user: UUID,
    existing: List<MemoMark>,
    private val use: MarkUse,
    private val now: Instant,
    private val versionOf: (UUID) -> Int?,
) {
    private val marks = existing.associateBy { it.id }.toMutableMap()
    private val stored = marks.keys.toSet()
    private val altered = linkedSetOf<UUID>()
    private val named = linkedSetOf<UUID>()
    private var made = 0
    private var liveNow = use.live

    /** How many operations of each kind changed something: the audit entry. */
    val counts = sortedMapOf<String, Int>()

    /** Whether the batch may have added content. */
    var grew = false
        private set

    fun apply(op: MemoMarkOpRequest): MemoMarkOpResultView {
        val before = marks[op.markId]
        val repeated = before != null && (before.head.op == op.opId || before.createdOp == op.opId)
        val code =
            when {
                repeated -> null
                op.clock !in 0..MarkBody.MAX_CLOCK -> BODY
                op.kind == MemoMarkOpKind.CREATE -> create(op, before)
                else -> change(op, before?.takeIf { it.memoId == memoId })
            }
        if (code == null) named += op.markId
        val status =
            when {
                repeated -> MemoMarkOpStatus.DUPLICATE
                code != null -> MemoMarkOpStatus.REJECTED
                else -> MemoMarkOpStatus.APPLIED
            }
        return MemoMarkOpResultView(op.opId, status, code)
    }

    /** The marks to write, and whether each is new. */
    fun changed(): List<Pair<MemoMark, Boolean>> = altered.map { marks.getValue(it) to (it !in stored) }

    /** The marks the batch's operations were about, as they are now. */
    fun touched(): List<MemoMark> = named.map(marks::getValue)

    private fun create(
        op: MemoMarkOpRequest,
        before: MemoMark?,
    ): String? {
        val content = contentOf(op)
        val version = op.versionId?.let(versionOf)
        val code =
            when {
                before != null -> "OP_CONFLICT"
                op.type?.let { MarkBody.validCreate(it, content) } != true -> BODY
                version == null -> "VERSION"
                op.page == null || op.page !in 1..MAX_PAGE -> "PAGE_RANGE"
                liveNow >= MAX_LIVE || use.rows + made >= MAX_ROWS -> "TOO_MANY"
                else -> null
            }
        if (code != null) return code
        made++
        liveNow++
        grew = true
        put(
            MemoMark(
                op.markId,
                memoId,
                user,
                MarkPlace(checkNotNull(op.versionId), checkNotNull(version), checkNotNull(op.page)),
                checkNotNull(op.type),
                checkNotNull(op.colour),
                content,
                op.opId,
                MarkHead(op.clock, op.device, op.opId),
                now,
            ),
            op.kind,
        )
        return null
    }

    private fun change(
        op: MemoMarkOpRequest,
        before: MemoMark?,
    ): String? {
        val patch = contentOf(op)
        val code =
            when {
                before == null -> "UNKNOWN_ANNOTATION"
                op.versionId != null || op.page != null || op.type != null -> BODY
                op.kind == MemoMarkOpKind.DELETE -> BODY.takeUnless { patch.none }
                else -> BODY.takeUnless { MarkBody.validUpdate(before.type, patch) }
            }
        if (code == null && before != null) settle(op, before, patch)
        return code
    }

    /** The newest change wins; one older than the mark, or for a deleted mark, is accepted and changes nothing. */
    private fun settle(
        op: MemoMarkOpRequest,
        before: MemoMark,
        patch: MarkContent,
    ) {
        val head = MarkHead(op.clock, op.device, op.opId)
        val current = before.content
        if (current == null || head < before.head) return
        val next = patch.over(current).takeIf { op.kind == MemoMarkOpKind.UPDATE }
        if (next == null) liveNow-- else grew = true
        put(before.copy(colour = next?.colour ?: before.colour, content = next, head = head, updatedAt = now), op.kind)
    }

    private fun put(
        mark: MemoMark,
        kind: MemoMarkOpKind,
    ) {
        marks[mark.id] = mark
        altered += mark.id
        counts.merge("kind.${kind.name}", 1, Int::plus)
        counts.merge("type.${mark.type.name}", 1, Int::plus)
    }

    private fun contentOf(op: MemoMarkOpRequest) = MarkContent(op.colour, op.rects, op.point, op.strokes, op.text, op.quote)

    companion object {
        /** Live marks one person may keep on one memo. */
        const val MAX_LIVE = 2_000

        /** The same with the empty rows deleted marks leave. */
        const val MAX_ROWS = 10_000
        const val MAX_PAGE = 5_000
        private const val BODY = "BODY"
    }
}

/**
 * The comments a person sends with a decision or a note (feature updates, item 2). Only their own marks that say something may
 * be sent: a drawing, a highlight without words, a deleted mark, one on another memo, another person's and an unknown id all
 * give the same 422 before anything is decided or posted, and so does one already sent as it stands. Each is copied to the
 * record; the mark stays private and its later changes do not touch the copy. Inside the decision's or note's transaction.
 */
@Service
class MemoComments(
    private val marks: MemoMarkStore,
    private val sent: MemoSentCommentStore,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    /**
     * Holds [author]'s marks until the transaction ends, when [ids] are to be sent: what is sent is what was checked, and the
     * same comment pressed in two places at once goes once. Before any other lock, as a decision takes them in that order.
     */
    fun hold(
        author: UUID,
        ids: List<UUID>,
    ) {
        if (ids.isNotEmpty()) marks.lock(author)
    }

    /** The marks [ids] of [author] on [memo] to send, in the order of the document. */
    fun pick(
        memo: Memo,
        author: UUID,
        ids: List<UUID>,
    ): List<MemoMark> {
        if (ids.isEmpty()) return emptyList()
        if (ids.size > MAX_SENT || ids.toSet().size != ids.size) {
            throw MemoRejectedException(listOf(FieldProblem(FIELD, "TOO_MANY", "Send at most $MAX_SENT comments, once each.")))
        }
        hold(author, ids)
        val before = sent.sentOps(memo.id, author)
        val sendable =
            marks
                .byIds(author, ids)
                .filter {
                    it.memoId == memo.id && it.type != AnnotationType.INK && !it.content?.text.isNullOrBlank() &&
                        it.head.op !in before
                }.associateBy { it.id }
        val problems =
            ids.mapIndexedNotNull { i, id ->
                FieldProblem("$FIELD[$i]", "NOT_SENDABLE", "This comment cannot be sent. Look at your notes again.").takeIf {
                    id !in
                        sendable
                }
            }
        if (problems.isNotEmpty()) throw MemoRejectedException(problems)
        return sendable.values.sortedWith(compareBy({ it.place.version }, { it.place.page }, { it.id.toString() }))
    }

    /** Writes [picked] on [memoId]'s record, sent with the note [noteId] or the action [actionSeq]. */
    fun send(
        memoId: UUID,
        author: UUID,
        picked: List<MemoMark>,
        noteId: UUID?,
        actionSeq: Long?,
    ) {
        if (picked.isEmpty()) return
        val at = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)
        sent.insert(picked.map { NewSentComment(memoId, author, noteId, actionSeq, it) }, at)
        audit.record(
            "memo.comments.sent",
            Memos.OBJECT_TYPE,
            memoId.toString(),
            after = mapOf("count" to picked.size, "note" to noteId?.toString(), "action" to actionSeq),
        )
    }

    companion object {
        /** The most comments sent with one decision or note. */
        const val MAX_SENT = 50
        private const val FIELD = "commentIds"
    }
}
