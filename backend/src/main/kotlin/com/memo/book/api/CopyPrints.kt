package com.memo.book.api

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.files.Files
import com.memo.forum.MemberBookUse
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import java.util.UUID

@Schema(description = "The pages of one's own current copy about to be printed (E03 design §3), recorded before they are drawn")
data class BookPrintRequest(
    @field:Schema(description = "The first page, from 1")
    val from: Int,
    @field:Schema(description = "The last page, at most the copy's pages and at most 300 pages from the first")
    val to: Int,
    @field:Schema(description = "Whether the pages carry the caller's own notes (E04 T4): recorded with the print; absent means without")
    val withNotes: Boolean = false,
)

@Schema(description = "A recorded print: the pages it covers")
data class BookPrintResponse(
    val pages: Int,
)

/** One's own current copy to download, and the fixed name it is downloaded as (no title or person, threat model I6). */
data class CopyDownload(
    val copy: ServedCopy,
    val name: String,
)

/**
 * What leaves the viewer (E03 design §1.2 invariants 2 and 3, §4.4; ADR-0080): a print recorded before its pages are drawn,
 * and a download recorded before it streams. Only the owner's own current copy ([MyBookReads.own]: 404 for anyone else's,
 * an officer's preview included), and only as the meeting's book policy allows ([BookPolicies]); an earlier version never
 * (403 `PRINT_NOT_ALLOWED`, `DOWNLOAD_NOT_ALLOWED`). A print is at most [MAX_PRINT_PAGES] pages within the copy (422
 * `PAGE_RANGE`) and is idempotent by its key. Prints and downloads are recorded in the audit only (`book.copy.printed`,
 * `book.copy.downloaded`: ids, the code and numbers), with a rate per person: 20 prints and 10 downloads an hour. A print
 * records whether its pages carry the owner's notes (`withNotes`, E04 T4); the copy with notes downloads by the download's
 * rule ([downloadable]).
 */
@Component
class CopyPrints(
    private val access: BookAccess,
    private val reads: MyBookReads,
    private val policies: BookPolicies,
    private val files: Files,
    private val idempotency: Idempotency,
    private val audit: AuditLog,
    private val limiter: RateLimiter,
    private val transactions: TenantTransactions,
) {
    /** Records the print of pages [request] of copy [copyId] of [meetingId] (201), once for [key]. */
    fun print(
        meetingId: UUID,
        copyId: UUID,
        request: BookPrintRequest,
        key: String,
    ): BookPrintResponse {
        val tenant = TenantContext.current()
        // Refused before the rate counts: not theirs (404), not allowed (403), outside the copy (422).
        transactions.readInTenant(tenant) { pages(request, allowed(meetingId, copyId, Use.PRINT).book.pagesTotal) }
        limiter.consume(RateLimit.BOOK_PRINT_PER_USER, "$tenant:${actor()}")
        return transactions.inTenant(tenant) {
            val own = allowed(meetingId, copyId, Use.PRINT)
            val pages = pages(request, own.book.pagesTotal)
            val done =
                idempotency.once(PRINT_OPERATION, key, fingerprint(own, copyId, request)) {
                    val details =
                        details(meetingId, own) +
                            mapOf("from" to request.from, "to" to request.to, "pages" to pages, "withNotes" to request.withNotes)
                    audit.record("book.copy.printed", BookStreams.COPY_TYPE, copyId.toString(), after = details)
                    pages.toString()
                }
            BookPrintResponse(done.toInt())
        }
    }

    /** Copy [copyId] of [meetingId] to download, the download recorded first. */
    fun download(
        meetingId: UUID,
        copyId: UUID,
    ): CopyDownload {
        val tenant = TenantContext.current()
        transactions.readInTenant(tenant) { allowed(meetingId, copyId, Use.DOWNLOAD) }
        limiter.consume(RateLimit.BOOK_DOWNLOAD_PER_USER, "$tenant:${actor()}")
        return transactions.inTenant(tenant) {
            val own = allowed(meetingId, copyId, Use.DOWNLOAD)
            val served = own.served(meetingId)
            val bytes = files.version(served.fileVersionId)?.sizeBytes ?: throw BookNotFoundException("copy")
            audit.record(
                "book.copy.downloaded",
                BookStreams.COPY_TYPE,
                copyId.toString(),
                after =
                    details(meetingId, own) + ("bytes" to bytes),
            )
            CopyDownload(served, "board-book-revision-${own.copy.builtForRevision}.pdf")
        }
    }

    /**
     * The caller's own copy [copyId] of [meetingId] when they may download it (their current copy, the policy PRINT_AND_DOWNLOAD),
     * else 404 or 403 `DOWNLOAD_NOT_ALLOWED`: the rule of the download with notes too (E04 T4). In a tenant transaction.
     */
    fun downloadable(
        meetingId: UUID,
        copyId: UUID,
    ): OwnCopy = allowed(meetingId, copyId, Use.DOWNLOAD)

    /**
     * What a print's key stands for: who, which copy, the pages, and with notes (only when with them, so a key used before
     * E04 T4 stands for what it did).
     */
    private fun fingerprint(
        own: OwnCopy,
        copyId: UUID,
        request: BookPrintRequest,
    ): String = "${own.copy.userId}\n$copyId\n${request.from}\n${request.to}" + if (request.withNotes) "\nnotes" else ""

    /** The caller's own copy [copyId] when [use] is allowed on it: their current copy and the meeting's policy; else 404 or 403. */
    private fun allowed(
        meetingId: UUID,
        copyId: UUID,
        use: Use,
    ): OwnCopy {
        val own = reads.own(meetingId, access.member(meetingId), copyId)
        if (!own.current || !use.allowedBy(policies.of(meetingId).members)) {
            throw ForbiddenException(null, use.reason, if (own.current) use.off else use.earlier)
        }
        return own
    }

    /** What leaves the viewer, with its refusals' words. */
    private enum class Use(
        val reason: String,
        val off: String,
        val earlier: String,
        val allowedBy: (MemberBookUse) -> Boolean,
    ) {
        PRINT(
            PRINT_NOT_ALLOWED,
            "Printing is turned off for this committee's board books.",
            "Only your current version of the book can be printed.",
            { it.mayPrint },
        ),
        DOWNLOAD(
            DOWNLOAD_NOT_ALLOWED,
            "Downloading is turned off for this committee's board books.",
            "Only your current version of the book can be downloaded.",
            { it.mayDownload },
        ),
    }

    /** The pages from [BookPrintRequest.from] to [BookPrintRequest.to]: within 1..[total], at most [MAX_PRINT_PAGES]; else 422. */
    private fun pages(
        request: BookPrintRequest,
        total: Int,
    ): Int {
        val pages = request.to - request.from + 1
        val within = request.from >= 1 && request.to <= total
        if (!within || pages !in 1..MAX_PRINT_PAGES) {
            throw BookRejectedException(
                listOf(FieldProblem("to", PAGE_RANGE, "Print from page 1 to $total, at most $MAX_PRINT_PAGES pages at a time.")),
            )
        }
        return pages
    }

    /** What both audits name: ids and the copy's code, nothing of its content or its owner's name. */
    private fun details(
        meetingId: UUID,
        own: OwnCopy,
    ): Map<String, Any?> =
        mapOf(
            "meetingId" to meetingId.toString(),
            "bookId" to own.copy.bookId.toString(),
            "ownerId" to own.copy.userId.toString(),
            "code" to own.copy.code,
            "revision" to own.copy.builtForRevision,
        )

    private fun actor(): UUID? = (ActorContext.current().actor as? Actor.User)?.userId

    companion object {
        const val PRINT_NOT_ALLOWED = "PRINT_NOT_ALLOWED"
        const val DOWNLOAD_NOT_ALLOWED = "DOWNLOAD_NOT_ALLOWED"
        const val PAGE_RANGE = "PAGE_RANGE"

        /** The pages one print may cover (`log/plan.md` Q3). */
        const val MAX_PRINT_PAGES = 300

        private const val PRINT_OPERATION = "book.copy.print"
    }
}
