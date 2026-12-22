package com.memo.book.annotate

import com.memo.audit.AuditLog
import com.memo.book.api.BookRejectedException
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import org.springframework.stereotype.Component
import java.time.Clock
import java.util.UUID

/**
 * An author's operations on their annotations (E04 design §3, §4; ADR-0081): 1 to 100 a batch (else 422 `BATCH`), in one
 * transaction holding their log row, each operation standing alone ([AnnotationBatch]). 404 for a meeting the caller does
 * not read; 120 batches a minute per person, counted once the meeting is known to be theirs to see. One
 * `book.annotations.changed` per batch that applied anything: the meeting and the counts by kind and type, never a page,
 * an anchor, text or geometry (invariant 6). The answer names each operation's outcome and the folded state of the
 * annotations it changed, placed in the copy the batch names. A SHARE names readers who see the item ([AnnotationShares]);
 * each change of audience is audited and its new recipients told once ([AnnotationShares.record], T3).
 */
@Component
class AnnotationOps(
    private val access: AnnotationAccess,
    private val store: AnnotationStore,
    private val logs: AnnotationLogStore,
    private val shares: AnnotationShares,
    private val audit: AuditLog,
    private val limiter: RateLimiter,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) {
    /** Applies [request] to the caller's annotations of [meetingId]. */
    fun apply(
        meetingId: UUID,
        request: AnnotationOpsRequest,
    ): AnnotationOpsResponse {
        if (request.ops.size !in 1..MAX_BATCH) {
            throw BookRejectedException(listOf(FieldProblem("ops", "BATCH", "Send 1 to $MAX_BATCH operations at a time.")))
        }
        val tenant = TenantContext.current()
        val userId = transactions.readInTenant(tenant) { access.member(meetingId) }
        limiter.consume(RateLimit.ANNOTATION_OPS_PER_USER, "$tenant:$userId")
        return transactions.inTenant(tenant) {
            val author = access.author(meetingId)
            val log = logs.lock(meetingId, author.userId)
            val readers = { users: Collection<UUID> -> shares.readers(meetingId, users) }
            val outcome = AnnotationBatch(author, store, logs, log, clock.instant(), readers).run(request.ops)
            if (outcome.applied > 0) {
                audit.record(AUDIT_ACTION, AUDIT_TYPE, meetingId.toString(), after = outcome.counts)
            }
            shares.record(author, outcome.shares)
            val copy = request.copyId?.let(author::copy)
            val entries = copy?.let { store.entries(it.copy.bookId) }.orEmpty()
            AnnotationOpsResponse(
                results = outcome.results,
                annotations =
                    outcome.touched.map { row ->
                        AnnotationViews.annotation(row, copy?.let { AnnotationPlacement.page(row.anchor, it.copy.bookId, entries) })
                    },
            )
        }
    }

    companion object {
        /** The most operations one batch carries (design §3). */
        const val MAX_BATCH = 100

        const val AUDIT_ACTION = "book.annotations.changed"
        const val AUDIT_TYPE = "meeting"
    }
}
