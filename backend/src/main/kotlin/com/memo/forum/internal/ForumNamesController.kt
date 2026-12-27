package com.memo.forum.internal

import com.memo.common.authz.Clearances
import com.memo.common.authz.Policy
import com.memo.common.authz.SignedIn
import com.memo.common.review.ReviewState
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.ForumStatus
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** A committee anyone may address (ADR-0086): its name and code, nothing about its members, papers or meetings. */
data class ForumNameView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val code: String,
    /** What an approval route names it by. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val key: String,
)

/**
 * Which committees the signed-in person's clearance reaches, for a list of them: the types' default levels and the levels'
 * ranks are read once. Sitting on a committee has no part in it. Inside a tenant transaction.
 */
@Component
class ClearedForums(
    private val access: ForumAccess,
    private val types: ForumTypeVersionStore,
    private val clearances: Clearances,
    private val policy: Policy,
) {
    fun check(): (ForumRow) -> Boolean {
        val defaults =
            types
                .current()
                .filter { it.state == ReviewState.PUBLISHED }
                .associate { it.typeId to it.settings.defaultClassificationId }
        val ranks = clearances.levels().associate { it.id to it.rank }
        val clearance = policy.clearanceRank()
        return { forum -> clearance >= access.rank(forum, defaults::get, ranks::get) }
    }
}

/** The committees anyone may send a memo to (ADR-0086): every active one within the caller's clearance, in name order. */
@RestController
@Tag(name = "forum")
class ForumNamesController(
    private val store: ForumStore,
    private val cleared: ClearedForums,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/forums/names")
    @SignedIn
    @Operation(
        operationId = "listForumNames",
        summary = "The names of the active committees within the caller's clearance, whether or not they sit on them",
    )
    fun list(): ResponseEntity<List<ForumNameView>> {
        val body =
            transactions.readInTenant(TenantContext.current()) {
                val within = cleared.check()
                store.all().filter { it.status == ForumStatus.ACTIVE && within(it) }.map { ForumNameView(it.id, it.name, it.code, it.key) }
            }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
    }
}
