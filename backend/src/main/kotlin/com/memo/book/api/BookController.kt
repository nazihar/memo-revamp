package com.memo.book.api

import com.memo.audit.AuditLog
import com.memo.common.authz.SignedIn
import com.memo.common.authz.StepUpCheck
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FileServing
import com.memo.files.OpenAudit
import com.memo.files.ServeOutcome
import com.memo.files.ServedContent
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletRequestWrapper
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.CacheControl
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.Collections
import java.util.Enumeration
import java.util.UUID

/**
 * Streams a board book to an officer the book's own rule let through (ADR-0061's `FileServing`, which skips the purpose's
 * `mayRead`: `book.file` is never served by the generic files endpoints): ranges and `If-None-Match`, the open audited
 * once (`book.opened`: the book, its key, and the reader previewed "as"). A book carries no reader's name or code, so
 * (PR #409 security review M4) every request needs a fresh step-up (401 `step-up-required` past the tenant's window), and
 * each fetch of the whole document (no range, or one open-ended from byte 0) is audited too (`book.officer.opened`: who, when,
 * which book and "as" whom). Members never reach it: they read their own watermarked copy.
 */
@Component
class BookStreams(
    private val serving: FileServing,
    private val stepUp: StepUpCheck,
    private val audit: AuditLog,
    private val limiter: RateLimiter,
    private val transactions: TenantTransactions,
) {
    fun stream(
        book: ServedBook,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        stepUp.require()
        val details =
            mapOf(
                "meetingId" to book.meetingId.toString(),
                "contentKey" to book.contentKey,
                "asUserId" to book.asUser?.toString(),
            )
        if (fetchesFromStart(request.getHeader(HttpHeaders.RANGE))) {
            transactions.inTenant(
                TenantContext.current(),
            ) { audit.record(OFFICER_OPENED, OBJECT_TYPE, book.bookId.toString(), after = details) }
        }
        val audit = OpenAudit("book.opened", OBJECT_TYPE, book.bookId.toString(), details)
        val outcome = serving.serve(book.fileVersionId, ServedContent.ORIGINAL, request, response, audit)
        if (outcome != ServeOutcome.SERVED) throw BookNotFoundException("book")
    }

    /**
     * Streams a reader's watermarked copy (E02 design §4), the open audited once (`book.copy.opened`: the copy, its book,
     * its owner and its code). With [attachment] (E03 T4, one's own current copy downloaded, [CopyPrints.download]): as an
     * attachment of that name, whole, ignoring any range or validator, so each download is the one it recorded; reading it
     * counts as opening it.
     *
     * Without [attachment], a fetch of the whole copy that is not the viewer's own read (PR #409 security review L1, E10
     * C9: [fetchesWhole]) is audited as `book.copy.fetched` before it streams, and limited to 20 an hour per person (429):
     * READ_ONLY and PRINT do not protect the bytes, so saving copies through the browser or a script leaves its own trail.
     */
    fun stream(
        copy: ServedCopy,
        request: HttpServletRequest,
        response: HttpServletResponse,
        attachment: String? = null,
    ) {
        val details =
            mapOf(
                "meetingId" to copy.meetingId.toString(),
                "bookId" to copy.bookId.toString(),
                "ownerId" to copy.ownerId.toString(),
                "code" to copy.code,
            )
        val whole = if (attachment == null) wholeFetch(request) else WholeFetch.NO
        if (whole != WholeFetch.NO) {
            val tenant = TenantContext.current()
            if (whole == WholeFetch.LIMITED) {
                limiter.consume(RateLimit.BOOK_FETCH_PER_USER, "$tenant:${(ActorContext.current().actor as? Actor.User)?.userId}")
            }
            transactions.inTenant(tenant) { audit.record(COPY_FETCHED, COPY_TYPE, copy.copyId.toString(), after = details) }
        }
        val audit = OpenAudit("book.copy.opened", COPY_TYPE, copy.copyId.toString(), details)
        val asked = if (attachment == null) request else WholeRequest(request)
        val outcome = serving.serve(copy.fileVersionId, ServedContent.ORIGINAL, asked, response, audit, attachment)
        if (outcome != ServeOutcome.SERVED) throw BookNotFoundException("copy")
    }

    /**
     * Streams the stored version [versionId] whole as an attachment named [name], its open audited as [audit] (E04 T4: one's
     * own copy with notes, `book.annotations.exported`); false when it is gone (purged, or never stored).
     */
    fun attachment(
        versionId: UUID,
        audit: OpenAudit,
        request: HttpServletRequest,
        response: HttpServletResponse,
        name: String,
    ): Boolean = serving.serve(versionId, ServedContent.ORIGINAL, WholeRequest(request), response, audit, name) == ServeOutcome.SERVED

    /** [request] without its range and validators: the whole content, every time. */
    private class WholeRequest(
        request: HttpServletRequest,
    ) : HttpServletRequestWrapper(request) {
        override fun getHeader(name: String): String? =
            if (IGNORED.any { it.equals(name, ignoreCase = true) }) null else super.getHeader(name)

        override fun getHeaders(name: String): Enumeration<String> =
            if (IGNORED.any { it.equals(name, ignoreCase = true) }) Collections.emptyEnumeration() else super.getHeaders(name)

        private companion object {
            val IGNORED = listOf(HttpHeaders.RANGE, HttpHeaders.IF_RANGE, HttpHeaders.IF_NONE_MATCH)
        }
    }

    companion object {
        const val OBJECT_TYPE = "book"
        const val COPY_TYPE = "book_copy"
        const val OFFICER_OPENED = "book.officer.opened"

        /** A request that fetches the whole document: no range, or one open-ended from byte 0 (not a range within an open). */
        fun fetchesFromStart(range: String?): Boolean = range == null || range.trim() == "bytes=0-"

        /**
         * Whether a request's first range starts at byte 0, or it has none: `bytes=0-`, `bytes=0-1048575` (a download
         * manager's first segment, or curl's `-r 0-…`) and `bytes=0-10,11-` all do; `bytes=-500` (a suffix) does not.
         */
        fun startsAtZero(range: String?): Boolean {
            val spec = range?.trim() ?: return true
            val first = spec.substring(BYTES.length.coerceAtMost(spec.length)).substringBefore(',').trim()
            return spec.startsWith(BYTES, ignoreCase = true) &&
                first.contains('-') &&
                first.substringBefore('-').trim().toLongOrNull() == 0L
        }

        /**
         * How a fetch of a copy counts (E10 C9, L1; the close review's S1 and S2). The viewer's own read never does: a
         * page's fetch (`Sec-Fetch-Dest: empty` with `Sec-Fetch-Mode` `cors` or `same-origin`), whose ranges and first
         * request PDF.js chooses (its first request has none; a copy under 128 KiB it reads whole). Any other request whose
         * first range starts at byte 0 ([startsAtZero]) is a whole fetch: the browser opening the address (a navigation,
         * an embed), a download manager's first segment, a script. It is audited, and limited ([WholeFetch.LIMITED]) when
         * the request carries fetch metadata that says it is not the viewer's; a client that sends none at all (an older
         * browser or WebView, a proxy that strips it) is audited only ([WholeFetch.AUDITED]), so such a reader is never
         * locked out of the book. A script's own fetch can pass as the viewer, as its ranges always could (deterrence and
         * audit, threat model E03 I5). Phase 6's mobile app needs its own rule (runbook `board-books.md`).
         */
        fun wholeFetch(request: HttpServletRequest): WholeFetch {
            val dest = request.getHeader(SEC_FETCH_DEST)
            val mode = request.getHeader(SEC_FETCH_MODE)
            val noMetadata = dest == null && mode == null && request.getHeader(SEC_FETCH_SITE) == null
            val pageFetch = dest.equals("empty", ignoreCase = true) && PAGE_FETCH_MODES.any { it.equals(mode, ignoreCase = true) }
            return when {
                !startsAtZero(request.getHeader(HttpHeaders.RANGE)) -> WholeFetch.NO
                noMetadata -> WholeFetch.AUDITED
                pageFetch -> WholeFetch.NO
                else -> WholeFetch.LIMITED
            }
        }

        const val COPY_FETCHED = "book.copy.fetched"
        private const val BYTES = "bytes="
        private const val SEC_FETCH_MODE = "Sec-Fetch-Mode"
        private const val SEC_FETCH_DEST = "Sec-Fetch-Dest"
        private const val SEC_FETCH_SITE = "Sec-Fetch-Site"
        private val PAGE_FETCH_MODES = listOf("cors", "same-origin")
    }
}

/** How a fetch of a copy counts for L1 ([BookStreams.wholeFetch]): not at all, audited only, or audited and limited. */
enum class WholeFetch { NO, AUDITED, LIMITED }

/**
 * The officers' board book (design E01 §4): the status and progress of a meeting's books, someone's book now (the preview
 * "as"), a book's PDF, and "Compile again"; with E02 (design §4) the readers' copies, what changed in a revision, and a
 * copy's PDF. Every check is server-side ([BookAccess]); 404 for everyone but the meeting's officers, except a copy's PDF,
 * which E03 opens to the copy's owner too (the members' other endpoints are [MemberBookController]).
 */
@RestController
@Tag(name = "book")
class BookController(
    private val access: BookAccess,
    private val reads: BookStatusReads,
    private val changeReads: BookChangeReads,
    private val myBooks: MyBookReads,
    private val compiles: BookCompileRequests,
    private val streams: BookStreams,
    private val idempotency: Idempotency,
    private val limiter: RateLimiter,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/meetings/{meetingId}/book")
    @SignedIn
    @Operation(
        operationId = "getBookStatus",
        summary =
            "The meeting's board book for its officers: the state and progress over the books its readers want now, and each " +
                "book's readers (their ids only for an officer recused from no item)",
    )
    fun status(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<BookStatusResponse> = fresh(read { reads.status(meetingId, access.officer(meetingId)) })

    @GetMapping("/api/v1/meetings/{meetingId}/book/as/{userId}")
    @SignedIn
    @Operation(
        operationId = "getBookAs",
        summary =
            "Someone's board book now (the officers' preview \"as\"): an officer recused from no item (403 RECUSED); 422 " +
                "NOT_IN_AUDIENCE for someone the meeting is not for",
    )
    fun asUser(
        @PathVariable meetingId: UUID,
        @PathVariable userId: UUID,
    ): ResponseEntity<BookAsResponse> = fresh(read { reads.asUser(meetingId, access.officer(meetingId), userId) })

    @GetMapping("/api/v1/meetings/{meetingId}/book/books/{bookId}/content")
    @SignedIn
    @Operation(
        operationId = "getBookContent",
        summary =
            "A board book's PDF (supports Range) for an officer, when it is READY and within what they see of the meeting; with " +
                "?as=, that reader's book now (the preview \"as\")",
    )
    fun content(
        @PathVariable meetingId: UUID,
        @PathVariable bookId: UUID,
        @RequestParam("as", required = false) asUser: UUID?,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val book = read { reads.servable(meetingId, access.officer(meetingId), bookId, asUser) }
        streams.stream(book, request, response)
    }

    @GetMapping("/api/v1/meetings/{meetingId}/book/changes")
    @SignedIn
    @Operation(
        operationId = "getBookChanges",
        summary =
            "What changed in a revision (E02): who got a new version of their book and the lines that changed, titles only " +
                "when the new book is within what the caller sees, counts only for an officer recused from an item; 404 for " +
                "a revision not published",
    )
    fun changes(
        @PathVariable meetingId: UUID,
        @RequestParam revision: Int,
    ): ResponseEntity<BookChangesResponse> = fresh(read { changeReads.changes(meetingId, access.officer(meetingId), revision) })

    @GetMapping("/api/v1/meetings/{meetingId}/book/copies/{copyId}/content")
    @SignedIn
    @Operation(
        operationId = "getBookCopyContent",
        summary =
            "A reader's watermarked copy (supports Range): its owner's own, current or earlier, while its book is within " +
                "their view now (E03); for an officer (E02) also someone's, when recused from no item and the book is within " +
                "what both its owner and the caller see now; opened audited once per session. A whole fetch that is not a " +
                "page's own read (no Range, and Sec-Fetch-Dest other than empty) is audited as book.copy.fetched, 20 an hour " +
                "per person (429)",
    )
    fun copyContent(
        @PathVariable meetingId: UUID,
        @PathVariable copyId: UUID,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val copy = read { myBooks.servable(meetingId, access.reader(meetingId), copyId) }
        streams.stream(copy, request, response)
    }

    @PostMapping("/api/v1/meetings/{meetingId}/book/compile")
    @SignedIn
    @Operation(
        operationId = "compileBook",
        summary =
            "Compile again (secretaries and forums.manage): plans the meeting again and puts its failed books and copies " +
                "back in line; 202 with the status, 409 NOTHING_TO_COMPILE when every book and copy is ready or on its way; " +
                "10 an hour per person",
    )
    fun compile(
        @PathVariable meetingId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<BookStatusResponse> {
        read { access.requireManager(access.officer(meetingId)) }
        limiter.consume(RateLimit.BOOK_COMPILE_PER_USER, "${TenantContext.current()}:${actor()}")
        val status =
            transactions.inTenant(TenantContext.current()) {
                idempotency.once("book.compile", key, "${actor()}\n$meetingId") { compiles.compile(meetingId).toString() }
                reads.status(meetingId, access.officer(meetingId))
            }
        return ResponseEntity.status(HttpStatus.ACCEPTED).cacheControl(CacheControl.noStore()).body(status)
    }

    private fun <T> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)

    private fun <T : Any> fresh(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)

    private fun actor(): UUID? = (ActorContext.current().actor as? Actor.User)?.userId
}
