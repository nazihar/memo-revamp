package com.memo.memo.internal

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserSummaries
import com.memo.workflow.DoaMemberKind
import com.memo.workflow.WorkflowAuthority
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * A member of a DoA group as the rule names it (design E05 §13, X6): a position or a role, with who holds it today
 * (null when vacant, or when a role has several holders or none) and whether the route reaches it.
 */
data class DoaMemberView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: DoaMemberKind,
    /** The position's or the role's id. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    /** The position's title or the role's name. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val title: String,
    val holder: Named?,
    /** Whether an entry of the route names the position or reaches someone the member resolves to. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val onRoute: Boolean,
)

data class DoaPreviewGroupView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val needed: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val people: List<Named>,
    /** How many of the route's entries reach someone in the group; at least [needed] when the route covers it. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val covered: Int,
    /** The positions and roles the rule names for the group, in its order. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val members: List<DoaMemberView> = emptyList(),
)

/** Who the DoA would ask to approve the memo (design E04 §4.7); no groups, with [reason], when none applies. */
data class DoaPreviewView(
    val version: Int?,
    val ruleName: String?,
    /** `NO_DOA` (no version in force) or `NO_RULE` (no rule for this memo). */
    val reason: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val groups: List<DoaPreviewGroupView>,
    /**
     * Whether submitting refuses a route that leaves a group short (`doa-missing`): the memo type checks the route
     * against the DoA and the initiator names the route (redesign E05 T18, the draft's readiness checklist). Otherwise
     * the preview only informs, and the workflow asks the DoA's groups itself.
     */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val enforced: Boolean = false,
)

/** The initiator's read-only DoA preview (design E04 §4.7, §5): who must approve the memo, and whether the route does. */
@RestController
@RequestMapping("/api/v1/memos/{id}/doa-preview")
@Tag(name = "memo")
class MemoDoaController(
    private val memos: Memos,
    private val routes: MemoRoutes,
    private val authority: WorkflowAuthority,
    private val users: UserSummaries,
    private val types: MemoTypes,
    private val transactions: TenantTransactions,
) {
    @PostMapping
    @SignedIn
    @Operation(operationId = "previewMemoDoa", summary = "Who the delegation of authority asks to approve the memo")
    fun preview(
        @PathVariable id: UUID,
    ): DoaPreviewView =
        transactions.readInTenant(TenantContext.current()) {
            val memo = memos.own(id)
            val initiator = checkNotNull(memo.initiatorId) { "the memo is the actor's own" }
            val route = routes.route(memo.id)
            val preview = authority.preview(MemoWorkflowSubject.TYPE, memo.id, initiator, route)
            val gaps = authority.shortfalls(MemoWorkflowSubject.TYPE, memo.id, initiator, route).associateBy { it.group }
            val names =
                users
                    .of(preview.groups.flatMap { group -> group.people + group.members.mapNotNull { it.holder } }.toSet())
                    .mapValues { it.value.displayName }
            val type = types.forMemo(memo)
            DoaPreviewView(
                preview.version,
                preview.ruleName,
                preview.reason,
                preview.groups.mapIndexed { index, group ->
                    DoaPreviewGroupView(
                        group.needed,
                        group.people.map { Named(it, names[it].orEmpty()) },
                        gaps[index]?.covered ?: group.needed,
                        group.members.map { m ->
                            DoaMemberView(m.kind, m.id, m.title, m.holder?.let { Named(it, names[it].orEmpty()) }, m.onRoute)
                        },
                    )
                },
                // As the submit checks it (`MemoReviews.problems`): only a type that checks the DoA and lets the
                // initiator name the route.
                enforced = type.doaCheck && type.routePolicy != RoutePolicy.FIXED,
            )
        }
}
