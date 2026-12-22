package com.memo.book.api

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The members' board book (E03 design §3): anyone who sees the meeting asks for their own book (`mine`), and opens the
 * detail of their own copies, current or earlier while still served; officers also the copies E02 lets them open. The
 * copy's PDF is [BookController]'s `getBookCopyContent`, which E03 opens to the copy's owner. On one's own copy only (E03
 * T4): search ([BookSearch], current or earlier), and print and download of the current copy as the book policy allows
 * ([CopyPrints]). 404 for a meeting the caller does not see and for a copy that is not theirs to open; `Cache-Control:
 * no-store` on every answer.
 */
@RestController
@Tag(name = "book")
class MemberBookController(
    private val access: BookAccess,
    private val reads: MyBookReads,
    private val search: BookSearch,
    private val prints: CopyPrints,
    private val streams: BookStreams,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/meetings/{meetingId}/book/mine")
    @SignedIn
    @Operation(
        operationId = "getMyBook",
        summary =
            "The caller's board book (E03): NONE when they do not read the meeting or it has no published revision, PREPARING " +
                "until their copy of their book now is ready, READY with that copy, its items map and what changed; their " +
                "earlier versions still within their view, and the meeting's book policy",
    )
    fun mine(
        @PathVariable meetingId: UUID,
    ): ResponseEntity<MyBookResponse> = fresh(read { reads.mine(meetingId, access.member(meetingId)) })

    @GetMapping("/api/v1/meetings/{meetingId}/book/copies/{copyId}")
    @SignedIn
    @Operation(
        operationId = "getBookCopy",
        summary =
            "A copy's detail (E03): its owner's own copy while its book is within their view now, or a copy E02 lets an " +
                "officer open; its items map and what changed; 404 for anyone else's copy",
    )
    fun copy(
        @PathVariable meetingId: UUID,
        @PathVariable copyId: UUID,
    ): ResponseEntity<CopyDetailResponse> = fresh(read { reads.detail(meetingId, access.reader(meetingId), copyId) })

    @PostMapping("/api/v1/meetings/{meetingId}/book/copies/{copyId}/search")
    @SignedIn
    @Operation(
        operationId = "searchBookCopy",
        summary =
            "Searches one's own copy, current or earlier while served (E03): at most 100 hits with their pages; the words in " +
                "the body, never logged; 422 QUERY_LENGTH outside 2 to 100 characters; 404 for anyone else's copy; 60 a " +
                "minute per person; 429 BUSY with 2 of the person's searches running, 503 BUSY when the server runs 8",
    )
    fun search(
        @PathVariable meetingId: UUID,
        @PathVariable copyId: UUID,
        @RequestBody body: BookSearchRequest,
    ): ResponseEntity<BookSearchResponse> = fresh(search.search(meetingId, copyId, body.q))

    @PostMapping("/api/v1/meetings/{meetingId}/book/copies/{copyId}/prints")
    @SignedIn
    @Operation(
        operationId = "printBookCopy",
        summary =
            "Records a print of one's own current copy before its pages are drawn (E03): 201; 403 PRINT_NOT_ALLOWED when the " +
                "book policy does not allow it or for an earlier version; 422 PAGE_RANGE outside the copy or over 300 pages; " +
                "404 for anyone else's copy; 20 an hour per person",
    )
    fun print(
        @PathVariable meetingId: UUID,
        @PathVariable copyId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: BookPrintRequest,
    ): ResponseEntity<BookPrintResponse> =
        ResponseEntity
            .status(HttpStatus.CREATED)
            .cacheControl(CacheControl.noStore())
            .body(prints.print(meetingId, copyId, body, key))

    @GetMapping("/api/v1/meetings/{meetingId}/book/copies/{copyId}/download")
    @SignedIn
    @Operation(
        operationId = "downloadBookCopy",
        summary =
            "Downloads one's own current copy as board-book-revision-n.pdf, recorded first (E03): 403 DOWNLOAD_NOT_ALLOWED " +
                "unless the book policy allows print and download, and for an earlier version; 404 for anyone else's copy; " +
                "10 an hour per person; 403 CROSS_SITE when opened from another site (Sec-Fetch-Site)",
    )
    fun download(
        @PathVariable meetingId: UUID,
        @PathVariable copyId: UUID,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        SameOrigin.require(request.getHeader(SameOrigin.HEADER))
        val download = prints.download(meetingId, copyId)
        streams.stream(download.copy, request, response, download.name)
    }

    private fun <T> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)

    private fun <T : Any> fresh(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
}
