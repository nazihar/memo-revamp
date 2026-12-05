package com.memo.memo.internal

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Clock

/** Home's counts and the Inbox badge in one small read (redesign E04 design §9.3): the caller's own data, signed in. */
@RestController
@RequestMapping("/api/v1/inbox")
@Tag(name = "memo")
class InboxSummaryController(
    private val summaries: InboxSummaries,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) {
    @GetMapping("/summary")
    @SignedIn
    @Operation(
        operationId = "inboxSummary",
        summary = "My open tasks, overdue and due this week, and my memos in review and returned",
    )
    fun summary(): ResponseEntity<InboxSummary> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { summaries.of(clock.instant()) })
}
