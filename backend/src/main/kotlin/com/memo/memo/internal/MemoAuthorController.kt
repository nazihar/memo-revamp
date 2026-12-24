package com.memo.memo.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.etagOf
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.net.URI
import java.util.UUID

/**
 * What an author does around a memo (the owner's updates of 2026-12-24): bring a discarded draft back, remind the people it
 * waits for, and start a new draft from it. Each takes an `Idempotency-Key` bound to the actor. A memo the actor may not
 * see answers 404; restoring and reminding are the initiator's alone (403).
 */
@RestController
@RequestMapping("/api/v1/memos/{id}")
@Tag(name = "memo")
class MemoAuthorController(
    private val restoring: MemoRestoring,
    private val reminders: MemoReminders,
    private val copying: MemoCopying,
    private val memos: Memos,
    private val views: MemoViews,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
) {
    @PostMapping("/restore")
    @SignedIn
    @Operation(operationId = "restoreMemo", summary = "Bring a discarded draft back")
    fun restore(
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<MemoView> = act(key, "memo.restore", id) { restoring.restore(id) }

    @PostMapping("/remind")
    @SignedIn
    @Operation(operationId = "remindMemo", summary = "Remind the people the memo waits for, at most once a day")
    fun remind(
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<MemoView> = act(key, "memo.remind", id) { reminders.remind(id) }

    @PostMapping("/copy")
    @RequiresPermission(Permission.MEMO_CREATE)
    @Operation(operationId = "copyMemo", summary = "Start a new draft from a memo, with its subject, details and approvers")
    fun copy(
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody(required = false) body: CopyMemoRequest?,
    ): ResponseEntity<MemoCopyView> {
        val copy = copying.copy(id, key, body ?: CopyMemoRequest())
        return ResponseEntity
            .created(URI.create("/api/v1/memos/${copy.memoId}"))
            .cacheControl(CacheControl.noStore())
            .body(copy)
    }

    private fun act(
        key: String,
        operation: String,
        id: UUID,
        action: () -> Memo,
    ): ResponseEntity<MemoView> {
        val view =
            transactions.inTenant(TenantContext.current()) {
                idempotency.once(operation, key, fingerprint("$id")) { action().id.toString() }
                views.of(memos.get(id))
            }
        return ResponseEntity.ok().eTag(etagOf(view.version)).body(view)
    }
}
