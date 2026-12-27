package com.memo.actions.internal

import com.memo.common.authz.SignedIn
import com.memo.memo.MemoParties
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.time.LocalDate
import java.util.UUID

/** An action given without a committee: sent to its owner at once, so the owner and the date are required. */
data class GiveActionRequest(
    /** What is to be done, 1 to 200 characters. */
    val title: String? = null,
    val description: String? = null,
    /** What the owner is told, up to 2,000 characters: they may not be able to open the source. */
    val context: String? = null,
    /** Any active person of the organisation cleared for the action's level, the giver included. */
    val ownerId: UUID? = null,
    /** Up to five people besides the owner. */
    val contributors: List<UUID> = emptyList(),
    val dueDate: LocalDate? = null,
    val priority: ActionPriority = ActionPriority.NORMAL,
    /** The source's level by default; never lower. */
    val classificationId: UUID? = null,
) {
    fun fields() =
        ActionFields(
            title,
            description,
            context,
            ownerId?.let { OwnerInput(OwnerKind.PERSON, userId = it) },
            contributors,
            dueDate,
            priority,
            classificationId,
        )
}

/** The actions of a memo the viewer may see. */
data class MemoActionsResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val memoId: UUID,
    /** Oldest first. Nothing tells of the ones left out: only the people of an action may know of it. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val actions: List<ActionSummary>,
    /** The viewer may give an action from the memo now. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mayGive: Boolean,
)

/**
 * The actions of a memo: those given from it, and those a meeting gave while discussing it. Read by each action's own rule
 * ([ActionAccess]); given by the memo's author, co-authors and approvers once it was submitted ([ActionGiving]). 404 for a
 * memo the person may not read.
 */
@RestController
@Tag(name = "actions")
class MemoActionsController(
    private val giving: ActionGiving,
    private val memos: MemoParties,
    private val reads: GivenActionReads,
    private val access: ActionAccess,
    private val calls: ActionCalls,
    private val idempotency: Idempotency,
    private val json: JsonMapper,
) {
    @GetMapping("/api/v1/memos/{memoId}/actions")
    @SignedIn
    @Operation(operationId = "getMemoActions", summary = "The actions given from a memo, as the viewer may see them")
    fun ofMemo(
        @PathVariable memoId: UUID,
    ): ResponseEntity<MemoActionsResponse> =
        noStore(
            calls.read {
                val memo = memos.of(memoId) ?: throw ActionNotFoundException("memo")
                MemoActionsResponse(memoId, reads.ofMemo(memoId), memo.party && memo.submitted)
            },
        )

    @PostMapping("/api/v1/memos/{memoId}/actions")
    @SignedIn
    @Operation(operationId = "giveMemoAction", summary = "Give an action from a memo (its author, co-authors and approvers)")
    fun give(
        @PathVariable memoId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: GiveActionRequest,
    ): ResponseEntity<ActionResponse> {
        calls.limit()
        val request = "$memoId\n${json.writeValueAsString(body)}"
        return created(
            calls.write {
                val id =
                    idempotency.once(
                        "actions.give.memo",
                        key,
                        fingerprint(request),
                    ) { giving.fromMemo(memoId, body.fields()).toString() }
                access.action(UUID.fromString(id))
            },
        )
    }
}
