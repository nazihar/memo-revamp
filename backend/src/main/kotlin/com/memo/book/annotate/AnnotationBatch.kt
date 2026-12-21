package com.memo.book.annotate

import java.time.Instant
import java.util.UUID

/** One annotation as a batch works on it: its row (null when the batch made it), fold and operations. */
internal class Working(
    val row: AnnotationRow?,
    val id: UUID,
    val type: AnnotationType,
    val anchor: Anchor,
    val createdAt: Instant,
    val createdClock: Long,
    var folded: Folded,
    var ops: Int,
) {
    /** The operations applied in this batch, in arrival order. */
    val pending = mutableListOf<FoldOp>()

    /** The stored operations, read once when one arrives out of order. */
    var stored: List<FoldOp>? = null

    /** Whether its folded state changed in this batch. */
    var changed = row == null

    /** Its row once the batch is done, [now] the time of any change. */
    fun toRow(
        author: AnnotationAuthor,
        now: Instant,
    ): AnnotationRow {
        val fields = folded.fields
        val audience = fields.audience ?: AnnotationAudience.PRIVATE
        return AnnotationRow(
            id = id,
            meetingId = author.meetingId,
            userId = author.userId,
            type = type,
            anchor = anchor,
            colour = checkNotNull(fields.colour),
            body = if (folded.deleted) null else AnnotationJson.body(fields),
            shared = !folded.deleted && !audience.empty,
            shareSecretary = !folded.deleted && audience.secretary,
            deletedAt = if (folded.deleted) row?.deletedAt ?: now else null,
            head = folded.head,
            createdClock = createdClock,
            createdAt = createdAt,
            updatedAt = if (changed) now else row?.updatedAt ?: now,
            version = row?.version?.let { if (changed) it + 1 else it } ?: 0,
        )
    }

    companion object {
        /** [row] to work on, with [ops] operations stored. */
        fun of(
            row: AnnotationRow,
            ops: Int,
        ): Working = Working(row, row.id, row.type, row.anchor, row.createdAt, row.createdClock, row.folded(), ops)
    }
}

/** What a batch did: each operation's outcome, the annotations it touched and its counts for the audit. */
internal data class BatchOutcome(
    val results: List<AnnotationOpResultResponse>,
    val touched: List<AnnotationRow>,
    val counts: Map<String, Any?>,
    val applied: Int,
)

/**
 * One batch of an author's operations (E04 design §1.1, §3, §4), inside the tenant transaction that holds their log row
 * `FOR UPDATE` ([log]; null when the meeting has no book yet, so nothing can be applied). Each operation stands alone, in
 * order: a received id is DUPLICATE with the same body, else `OP_CONFLICT`; a CREATE resolves its anchor from its served
 * copy's page; any other operation is on the author's own annotation within their view now, else `UNKNOWN_ANNOTATION`
 * (no hint that it exists), and clocked after its CREATE. The fold runs in memory; the rows and operations are written
 * once at the end, set-based, and a deleted annotation's payloads are cleared (lead's Q2).
 */
internal class AnnotationBatch(
    private val author: AnnotationAuthor,
    private val store: AnnotationStore,
    private val logs: AnnotationLogStore,
    private val log: LogRow?,
    private val now: Instant,
) {
    private var seq = log?.opSeq ?: 0
    private var live = log?.annotations ?: 0
    private val own = mutableMapOf<UUID, AnnotationRow>()
    private val existing = mutableSetOf<UUID>()
    private var stored = emptyMap<UUID, Int>()
    private val received = mutableMapOf<UUID, String>()
    private val working = linkedMapOf<UUID, Working>()
    private val newOps = mutableListOf<NewOp>()
    private val entries = mutableMapOf<UUID, List<EntryRow>>()
    private val counts = sortedMapOf<String, Int>()

    /** Applies [ops] in order and writes what they did. */
    fun run(ops: List<AnnotationOpRequest>): BatchOutcome {
        store.byIds(ops.map { it.annotationId }.toSet()).forEach { row ->
            existing += row.id
            if (row.userId == author.userId && row.meetingId == author.meetingId) own[row.id] = row
        }
        stored = logs.counts(own.keys)
        received += logs.hashes(ops.map { it.opId }.toSet())
        val results = ops.map(::one)
        write()
        val touched = working.values.filter { it.pending.isNotEmpty() }.map { it.toRow(author, now) }
        val applied = results.count { it.status == AnnotationOpStatus.APPLIED }
        val summary =
            mapOf(
                "meetingId" to author.meetingId.toString(),
                "applied" to applied,
                "duplicates" to results.count { it.status == AnnotationOpStatus.DUPLICATE },
                "rejected" to results.count { it.status == AnnotationOpStatus.REJECTED },
            ) + counts
        return BatchOutcome(results, touched, summary, applied)
    }

    /** One operation: a received id is DUPLICATE with the same body, else `OP_CONFLICT`; a new one is applied or refused. */
    private fun one(op: AnnotationOpRequest): AnnotationOpResultResponse {
        val hash = AnnotationJson.hash(author.userId, author.meetingId, op)
        val earlier = received[op.opId]
        val code = if (earlier == null) apply(op, hash) else OP_CONFLICT.takeIf { earlier != hash }
        return when {
            code != null -> {
                AnnotationOpResultResponse(op.opId, AnnotationOpStatus.REJECTED, code)
            }

            earlier != null -> {
                AnnotationOpResultResponse(op.opId, AnnotationOpStatus.DUPLICATE)
            }

            else -> {
                received[op.opId] = hash
                val type = checkNotNull(working[op.annotationId]).type
                listOf("kind.${op.kind.name}", "type.${type.name}").forEach { counts[it] = (counts[it] ?: 0) + 1 }
                AnnotationOpResultResponse(op.opId, AnnotationOpStatus.APPLIED)
            }
        }
    }

    /** Applies a new operation [op]; its refusal's code, or null. */
    private fun apply(
        op: AnnotationOpRequest,
        hash: String,
    ): String? =
        when {
            op.clock !in 0..AnnotationBody.MAX_CLOCK -> BODY
            op.kind == AnnotationOpKind.CREATE -> create(op, hash)
            else -> change(op, hash)
        }

    /** A CREATE: a new id, a well-formed body, the author's served copy and one of its pages, within the limit. */
    private fun create(
        op: AnnotationOpRequest,
        hash: String,
    ): String? {
        val type = op.type
        val fields = AnnotationJson.fieldsOf(op)
        val copy = op.copyId?.let(author::copy)
        val anchor = copy?.let { c -> op.page?.let { AnnotationPlacement.anchor(c.copy.bookId, it, entriesOf(c.copy.bookId)) } }
        val code =
            when {
                op.annotationId in existing -> OP_CONFLICT
                type?.let { AnnotationBody.validCreate(it, fields) } != true -> BODY
                copy == null -> COPY_NOT_SERVED
                anchor == null -> PAGE_RANGE
                live >= MAX_LIVE -> TOO_MANY
                else -> null
            }
        if (code != null) return code
        val fold = FoldOp(op.opId, AnnotationOpKind.CREATE, op.clock, op.device, fields)
        val made =
            Working(null, op.annotationId, checkNotNull(type), checkNotNull(anchor), now, op.clock, AnnotationFold.start(fold), ops = 1)
        made.pending += fold
        working[made.id] = made
        existing += made.id
        live++
        newOps += NewOp(op.opId, made.id, ++seq, op.kind, op.clock, op.device, AnnotationJson.payload(type, anchor, fields), hash)
        return null
    }

    /**
     * An UPDATE, SHARE or DELETE of the author's own annotation within their view now, clocked after its CREATE. One on an
     * annotation already deleted is kept, without its payload, and changes nothing.
     */
    private fun change(
        op: AnnotationOpRequest,
        hash: String,
    ): String? {
        val target = workingOf(op.annotationId)
        val fields = AnnotationJson.fieldsOf(op)
        val code = if (target == null) UNKNOWN_ANNOTATION else refusal(op, fields, target)
        if (code != null || target == null) return code
        val fold = FoldOp(op.opId, op.kind, op.clock, op.device, fields)
        val deleted = target.folded.deleted
        if (!deleted) {
            target.folded = AnnotationFold.receive(target.folded, { history(target) }, fold)
            target.changed = true
            if (target.folded.deleted) live--
        }
        target.pending += fold
        target.ops++
        val payload = if (deleted || op.kind == AnnotationOpKind.DELETE) null else AnnotationJson.payload(null, null, fields)
        newOps += NewOp(op.opId, target.id, ++seq, op.kind, op.clock, op.device, payload, hash)
        return null
    }

    /** The author's own annotation [id] while within their view now (invariant 2), else null. */
    private fun workingOf(id: UUID): Working? =
        working[id] ?: own[id]?.takeIf { author.sees(it.anchor) }?.let { row -> Working.of(row, stored[id] ?: 0).also { working[id] = it } }

    /** Every operation folded into [target] so far: the stored ones and this batch's. */
    private fun history(target: Working): List<FoldOp> {
        val before = target.row?.let { row -> target.stored ?: logs.history(row.id).also { target.stored = it } }.orEmpty()
        return before + target.pending
    }

    private fun entriesOf(bookId: UUID): List<EntryRow> = entries.getOrPut(bookId) { store.entries(bookId) }

    /** Writes the batch: new annotations, the operations (a deleted annotation's without payload), the folds, the log. */
    private fun write() {
        if (newOps.isEmpty()) return
        val all = working.values
        store.insert(all.filter { it.row == null }.map { it.toRow(author, now) })
        logs.insert(
            author.meetingId,
            author.userId,
            newOps.map {
                if (checkNotNull(working[it.annotationId]).folded.deleted) it.copy(payload = null) else it
            },
            now,
        )
        val changed = all.filter { it.row != null && it.changed }
        check(store.update(changed.map { it.toRow(author, now) })) { "an annotation changed under its author's lock" }
        logs.clear(changed.filter { it.folded.deleted }.map { it.id })
        logs.save(author.meetingId, author.userId, LogRow(seq, live))
    }

    companion object {
        const val COPY_NOT_SERVED = "COPY_NOT_SERVED"
        const val PAGE_RANGE = "PAGE_RANGE"
        const val UNKNOWN_ANNOTATION = "UNKNOWN_ANNOTATION"
        const val OP_CONFLICT = "OP_CONFLICT"
        const val CLOCK = "CLOCK"
        const val NOT_SHAREABLE = "NOT_SHAREABLE"
        const val TOO_MANY = "TOO_MANY"
        const val BODY = "BODY"

        /** Live annotations per author and meeting (design §4). */
        const val MAX_LIVE = 5_000

        /** Operations per annotation (design §4). */
        const val MAX_OPS = 1_000

        /**
         * Why change [op] setting [fields] is refused on [target], or null. Past [MAX_OPS] operations, only the DELETE of an
         * annotation not yet deleted is still taken, so a note at its limit can always be removed.
         */
        private fun refusal(
            op: AnnotationOpRequest,
            fields: AnnotationFields,
            target: Working,
        ): String? =
            when {
                op.copyId != null || op.page != null || op.type != null -> BODY

                op.kind == AnnotationOpKind.UPDATE && !AnnotationBody.validUpdate(target.type, fields) -> BODY

                op.kind == AnnotationOpKind.DELETE && !fields.none -> BODY

                // Sharing arrives with T3 (design §1.2 invariants 3, 4, 7): until then no annotation is shareable.
                op.kind == AnnotationOpKind.SHARE -> NOT_SHAREABLE

                op.clock <= target.createdClock -> CLOCK

                target.ops >= MAX_OPS && (op.kind != AnnotationOpKind.DELETE || target.folded.deleted) -> TOO_MANY

                else -> null
            }
    }
}
