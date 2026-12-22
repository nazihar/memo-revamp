package com.memo.book.annotate

import com.memo.book.api.BookStreams
import com.memo.book.api.SameOrigin
import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.RefusedException
import com.memo.common.web.unreadableBody
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * A member's own annotations on their board book (E04 design §3; ADR-0081): the list for one of their copies (with the
 * notes shared with them, T3), a batch of operations (sharing among them), their feed of operations (6b), and whom they
 * may share with. Readers of the meeting only, on their own annotations and copies: 404 for a meeting the caller does not
 * see or read, and for anyone else's copy; no endpoint names another person, so an officer's preview, an administrator or an
 * operator never reaches anyone's annotations (invariant 5). `Cache-Control: no-store` on every answer. E04 T4: one's own
 * current copy with one's notes, prepared in the background ([AnnotatedCopies]), its state, and its one download.
 */
@RestController
@Tag(name = "book")
class AnnotationController(
    private val reads: AnnotationReads,
    private val ops: AnnotationOps,
    private val annotated: AnnotatedCopies,
    private val streams: BookStreams,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/meetings/{meetingId}/book/annotations")
    @SignedIn
    @Operation(
        operationId = "listBookAnnotations",
        summary =
            "The caller's annotations for one of their own copies (E04): those placed in it with their page, notes shared with " +
                "them, and their own it does not carry (on an earlier version); only what is within their view now; 404 for a " +
                "copy that is not theirs or no longer served",
    )
    fun list(
        @PathVariable meetingId: UUID,
        @RequestParam("copy") copyId: UUID,
    ): ResponseEntity<AnnotationListResponse> = fresh(transactions.readInTenant(TenantContext.current()) { reads.list(meetingId, copyId) })

    @PostMapping("/api/v1/meetings/{meetingId}/book/annotations/ops")
    @SignedIn
    @Operation(
        operationId = "applyBookAnnotationOps",
        summary =
            "Applies 1 to 100 operations to the caller's own annotations (E04): each APPLIED, DUPLICATE (its opId again) or " +
                "REJECTED with a code; the folded state of the annotations changed; 422 for a malformed batch; 120 batches a " +
                "minute per person",
    )
    fun apply(
        @PathVariable meetingId: UUID,
        @RequestBody body: AnnotationOpsRequest,
    ): ResponseEntity<AnnotationOpsResponse> = fresh(ops.apply(meetingId, body))

    @GetMapping("/api/v1/meetings/{meetingId}/book/annotations/recipients")
    @SignedIn
    @Operation(
        operationId = "listBookAnnotationRecipients",
        summary =
            "Whom the caller may share a note with (E04): the meeting's other readers by name, and whether it has a secretary " +
                "in office but them; a note reaches only those who see its item; 404 for a meeting the caller does not read",
    )
    fun recipients(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<AnnotationRecipientsResponse> =
        fresh(transactions.readInTenant(TenantContext.current()) { reads.recipients(meetingId) })

    @GetMapping("/api/v1/meetings/{meetingId}/book/annotations/ops")
    @SignedIn
    @Operation(
        operationId = "getBookAnnotationFeed",
        summary =
            "The caller's operations on the meeting after a position, in order (E04, 6b's sync): at most limit (1 to 500) " +
                "scanned; operations of annotations outside their view now are left out; next when there may be more; resync when " +
                "the epoch sent is not the meeting's view epoch now (load the full list again)",
    )
    fun feed(
        @PathVariable meetingId: UUID,
        @RequestParam(defaultValue = "0") after: Long,
        @RequestParam(defaultValue = "500") limit: Int,
        @RequestParam(required = false) epoch: Long?,
    ): ResponseEntity<AnnotationFeedResponse> =
        fresh(transactions.readInTenant(TenantContext.current()) { reads.feed(meetingId, after, limit, epoch) })

    @PostMapping("/api/v1/meetings/{meetingId}/book/copies/{copyId}/annotated")
    @SignedIn
    @Operation(
        operationId = "prepareAnnotatedBookCopy",
        summary =
            "Starts preparing one's own current copy with one's notes as PDF annotations, in the background (E04): 202 with its " +
                "state; the one already preparing or ready is answered as it is; 403 DOWNLOAD_NOT_ALLOWED unless the book policy " +
                "allows print and download, and for an earlier version; 404 for anyone else's copy; 10 an hour per person",
    )
    fun prepare(
        @PathVariable meetingId: UUID,
        @PathVariable copyId: UUID,
    ): ResponseEntity<AnnotatedCopyResponse> =
        ResponseEntity.status(HttpStatus.ACCEPTED).cacheControl(CacheControl.noStore()).body(annotated.prepare(meetingId, copyId))

    @GetMapping("/api/v1/meetings/{meetingId}/book/copies/{copyId}/annotated/status")
    @SignedIn
    @Operation(
        operationId = "getAnnotatedBookCopy",
        summary =
            "Where one's own copy with notes is (E04): NONE, PREPARING, READY (its notes, name and when it is deleted), FAILED, " +
                "or DELETED (downloaded, or after an hour); 404 for anyone else's copy",
    )
    fun status(
        @PathVariable meetingId: UUID,
        @PathVariable copyId: UUID,
    ): ResponseEntity<AnnotatedCopyResponse> = fresh(annotated.status(meetingId, copyId))

    @GetMapping("/api/v1/meetings/{meetingId}/book/copies/{copyId}/annotated")
    @SignedIn
    @Operation(
        operationId = "downloadAnnotatedBookCopy",
        summary =
            "Downloads one's own prepared copy with notes as board-book-revision-n-notes.pdf, once: recorded at its open, then " +
                "deleted (E04); 409 NOT_READY when none is ready; 403 DOWNLOAD_NOT_ALLOWED as for the download; 404 for anyone " +
                "else's copy",
    )
    fun download(
        @PathVariable meetingId: UUID,
        @PathVariable copyId: UUID,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        SameOrigin.require(request.getHeader(SameOrigin.HEADER))
        val download = annotated.download(meetingId, copyId)
        try {
            if (!streams.attachment(download.fileVersionId, download.audit, request, response, download.name)) {
                throw RefusedException(AnnotatedCopies.NOT_READY, "Your copy with notes was deleted. Prepare it again.")
            }
        } finally {
            annotated.finish(download)
        }
    }

    /** A batch Jackson cannot read (a missing id, an unknown kind or colour): 422, the value never echoed. */
    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadable(ex: HttpMessageNotReadableException): ResponseEntity<ProblemDetail> = unreadableBody(ex)

    private fun <T : Any> fresh(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
}
