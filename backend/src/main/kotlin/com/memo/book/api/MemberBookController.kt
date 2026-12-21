package com.memo.book.api

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The members' board book (E03 design §3): anyone who sees the meeting asks for their own book (`mine`), and opens the
 * detail of their own copies, current or earlier while still served; officers also the copies E02 lets them open. The
 * copy's PDF is [BookController]'s `getBookCopyContent`, which E03 opens to the copy's owner. 404 for a meeting the caller
 * does not see and for a copy that is not theirs to open; `Cache-Control: no-store` on every answer.
 */
@RestController
@Tag(name = "book")
class MemberBookController(
    private val access: BookAccess,
    private val reads: MyBookReads,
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

    private fun <T> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)

    private fun <T : Any> fresh(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
}
