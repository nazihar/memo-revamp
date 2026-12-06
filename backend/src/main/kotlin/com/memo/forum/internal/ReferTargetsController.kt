package com.memo.forum.internal

import com.memo.common.authz.Clearances
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.common.authz.SignedIn
import com.memo.common.review.ReviewState
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.ForumStatus
import com.memo.org.OrgDirectory
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** A committee a paper may be referred to (E09-a): only its name and code, nothing about its members or meetings. */
data class ReferTargetView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val code: String,
)

/**
 * The committees [self]'s papers may be referred to: of [forums] (in name order), the active ones other than [self] that
 * [cleared] lets the caller see. The order is kept.
 */
internal fun referTargets(
    forums: List<ForumRow>,
    self: UUID,
    cleared: (ForumRow) -> Boolean,
): List<ForumRow> = forums.filter { it.status == ForumStatus.ACTIVE && it.id != self && cleared(it) }

/**
 * The refer targets (redesign E09-a, design §6): for whoever may triage the committee's papers or record its decisions
 * (`forums.manage`, or its secretary, as [SubmissionSupport.triageable]), every active committee but this one whose
 * classification their clearance reaches, whether or not they sit on it. The refer itself still checks its target
 * ([SubmissionTriage.referred]); this is only the picker's list. One read of the tenant's committees, with the types'
 * default levels and the levels' ranks read once.
 */
@Component
class ReferTargets(
    private val access: ForumAccess,
    private val store: ForumStore,
    private val types: ForumTypeVersionStore,
    private val clearances: Clearances,
    private val policy: Policy,
    private val org: OrgDirectory,
) {
    /**
     * As [ForumAccess.requireVisible] then [SubmissionSupport.triageable]'s officer check, with what both read (today,
     * the caller's rows in the committee, the levels and the types' defaults) read once for the request.
     */
    fun of(forumId: UUID): List<ForumRow> {
        val defaults =
            types
                .current()
                .filter { it.state == ReviewState.PUBLISHED }
                .associate { it.typeId to it.settings.defaultClassificationId }
        val ranks = clearances.levels().associate { it.id to it.rank }
        val clearance = policy.clearanceRank()
        val cleared = { forum: ForumRow -> clearance >= access.rank(forum, defaults::get, ranks::get) }
        val today = org.today()
        val found = store.find(forumId)
        val own = lazy { found?.let { access.ownRows(it, today) }.orEmpty() }
        val forum = found?.takeIf { access.visible(it, own, cleared(it)) } ?: throw ForumNotFoundException()
        if (!access.managesAll() && !access.isSecretary(forum, today, own.value)) throw ForbiddenException(Permission.FORUMS_MANAGE)
        return referTargets(store.all(), forum.id, cleared)
    }
}

/** The committees a secretary may refer a paper to (redesign E09-a). Forbidden to others; an unseen committee is 404. */
@RestController
@Tag(name = "forum")
class ReferTargetsController(
    private val targets: ReferTargets,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/forums/{forumId}/refer-targets")
    @SignedIn
    @Operation(
        operationId = "listReferTargets",
        summary = "The active committees, other than this one, that its papers may be referred to (forums.manage or its secretary)",
    )
    fun list(
        @PathVariable forumId: UUID,
    ): ResponseEntity<List<ReferTargetView>> {
        val body =
            transactions.readInTenant(TenantContext.current()) {
                targets.of(forumId).map { ReferTargetView(it.id, it.name, it.code) }
            }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
    }
}
