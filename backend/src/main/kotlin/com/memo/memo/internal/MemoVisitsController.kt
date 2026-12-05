package com.memo.memo.internal

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The visit (ADR-0073): made once when a memo page opens, so refetches of the memo never move "last seen". The body's
 * `visitId` is the idempotency key, kept on the reader's own row: the same id again answers the same and writes nothing.
 * Memos the reader may not see answer 404, as `GET /memos/{id}`.
 */
@RestController
@Tag(name = "memo")
class MemoVisitsController(
    private val visits: MemoVisits,
    private val transactions: TenantTransactions,
) {
    @PostMapping("/api/v1/memos/{id}/visits")
    @SignedIn
    @Operation(
        operationId = "visitMemo",
        summary = "Record a visit to a memo and answer the previous visit and what others changed since",
    )
    fun visit(
        @PathVariable id: UUID,
        @RequestBody body: MemoVisitRequest,
    ): ResponseEntity<MemoVisitView> {
        val view = transactions.inTenant(TenantContext.current()) { visits.visit(id, body.visitId) }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(view)
    }
}
