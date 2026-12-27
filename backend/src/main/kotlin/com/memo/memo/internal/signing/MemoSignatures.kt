package com.memo.memo.internal.signing

import com.memo.autograph.SignedAs
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.identity.UserSummaries
import com.memo.memo.internal.Memo
import com.memo.memo.internal.MemoApproval
import com.memo.memo.internal.MemoApprovalStore
import com.memo.memo.internal.MemoProgress
import com.memo.memo.internal.MemoRouteStore
import com.memo.memo.internal.MemoStatus
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.PLACE
import com.memo.memo.internal.SIGNED
import com.memo.memo.internal.StepProgressView
import com.memo.memo.internal.rendition.DocumentText
import com.memo.memo.internal.rendition.Spot
import com.memo.org.OrgDirectory
import com.memo.workflow.ActionKind
import com.memo.workflow.GroupMode
import com.memo.workflow.RouteEntry
import com.memo.workflow.StepProgress
import com.memo.workflow.StepProgressState
import com.memo.workflow.WorkflowQueries
import org.springframework.stereotype.Component
import java.util.UUID

/** Where one of a memo's signatures stands. */
enum class MemoSignatureState {
    /** The memo is not with its approvers: a place may be chosen. */
    PLANNED,

    /** Its approver has not approved yet. */
    WAITING,
    SIGNED,

    /** Approved, but an earlier version of the document, and not asked again: no picture. */
    EARLIER,
}

/** One signature of a memo: whose step, how it stands, and the approval behind it with what that printed. */
class MemoSignature(
    val slot: SigningSlot,
    val step: StepProgressView,
    val state: MemoSignatureState,
    val approval: MemoApproval?,
    val signed: SignedAs?,
    val place: SignaturePlace?,
    /** The number of the template's mark for it. */
    private val mark: Int = slot.order,
) {
    /** Where it goes in [versionId]'s [text]: the place put for it, else the template's mark for it; null: the added page. */
    fun spotIn(
        versionId: UUID,
        text: DocumentText,
    ): Spot? = place?.spotIn(versionId, text) ?: text.mark(mark.toString())
}

/**
 * The signatures on a memo (ADR-0084), read from its route and its recorded approvals, never stored of their own: the same
 * answer for the page, the view and the final record. An approval signs the document only while the document is the one it
 * approved. Inside a tenant transaction.
 */
@Component
class MemoSignatures(
    private val workflows: WorkflowQueries,
    private val progress: MemoProgress,
    private val routes: MemoRouteStore,
    private val types: MemoTypes,
    private val approvals: MemoApprovalStore,
    private val places: SignaturePlaceStore,
    private val files: Files,
    private val users: UserSummaries,
    private val directory: OrgDirectory,
) {
    /**
     * [memo]'s signatures in the order of its route. A memo raised here before signatures existed, and an imported one, has
     * none: its approvals printed nothing.
     */
    fun of(memo: Memo): List<MemoSignature> {
        val steps = steps(memo)
        val slots = SigningSlots.of(steps)
        if (slots.isEmpty()) return emptyList()
        val views = progress.lines(memo, steps)
        val placed = places.of(memo.id).associateBy { it.slot }
        return if (memo.status.editable) {
            slots.map { MemoSignature(it, views[it.step], MemoSignatureState.PLANNED, null, null, placed[it.key]) }
        } else {
            standing(memo, slots, views, placed)
        }
    }

    /** The signatures of a memo that was submitted: given on this document or an earlier one, or still waited for. */
    private fun standing(
        memo: Memo,
        slots: List<SigningSlot>,
        views: List<StepProgressView>,
        placed: Map<String, SignaturePlace>,
    ): List<MemoSignature> {
        val recorded = approvals.of(memo.id).filter { it.decision == ActionKind.APPROVE.name }
        val now = documentOf(memo)?.sha256
        val found =
            slots.mapNotNull { slot ->
                val approval = slot.approval?.let { given -> recorded.firstOrNull { it.actionSeq == given.seq } }
                val state =
                    when {
                        approval != null && approval.content[SHA256]?.asString() == now -> MemoSignatureState.SIGNED
                        approval != null -> MemoSignatureState.EARLIER
                        memo.status == MemoStatus.IN_REVIEW -> MemoSignatureState.WAITING
                        else -> null
                    }
                // Where the approver saw it when they approved, whatever was moved since (a carried approval, ADR-0084).
                val put =
                    approval?.takeIf { state == MemoSignatureState.SIGNED }?.let { PlaceSigned.of(it.content[PLACE]) }
                        ?: PlaceSigned(placed[slot.key], slot.order)
                state?.let {
                    MemoSignature(slot, views[slot.step], it, approval, approval?.let(::printed), put.place, put.mark)
                }
            }
        val before = recorded.isNotEmpty() && recorded.none { SignedAs.of(it.content[SIGNED]) != null }
        return if (before) emptyList() else found
    }

    /** Where the approval [actionSeq] just given signs, for its record to keep; null when it signs no step of the route. */
    fun placeOf(
        memo: Memo,
        actionSeq: Long,
    ): PlaceSigned? =
        SigningSlots.of(steps(memo)).firstOrNull { it.approval?.seq == actionSeq }?.let { slot ->
            PlaceSigned(places.of(memo.id).firstOrNull { it.slot == slot.key }, slot.order)
        }

    /** The current version of [memo]'s document. */
    fun documentOf(memo: Memo): FileVersionInfo? =
        memo.documentFileId
            ?.let(files::info)
            ?.currentVersionId
            ?.let(files::version)

    private fun steps(memo: Memo): List<StepProgress> {
        if (!memo.status.editable) return memo.workflowInstanceId?.let(workflows::progress).orEmpty()
        val route = routes.route(memo.id)
        return progress.plannedSteps(memo, types.forMemo(memo), route).ifEmpty { ofRoute(route) }
    }

    /** The steps of a draft whose workflow cannot be planned yet: its route, as its page shows it. */
    private fun ofRoute(route: List<RouteEntry>): List<StepProgress> {
        val holders = directory.holders(route.flatMap { it.positions })
        return route.mapIndexed { index, entry ->
            val who = (listOf(entry) + entry.group?.members.orEmpty()).mapNotNull { it.userId ?: it.positionId?.let(holders::get) }
            StepProgress(
                round = 1,
                nodeId = "route",
                name = null,
                routeIndex = index,
                routeEntry = entry,
                doaGroup = null,
                who = who.distinct(),
                mode = entry.group?.mode,
                state = StepProgressState.PLANNED,
                approves = entry.forumKey == null,
                seats = if (entry.group?.mode == GroupMode.ALL) who.distinct().size.coerceAtLeast(1) else 1,
            )
        }
    }

    /** What [approval] printed; for one made before signatures existed in a memo still running, its printed name. */
    private fun printed(approval: MemoApproval): SignedAs =
        SignedAs.of(approval.content[SIGNED])
            ?: SignedAs(
                autographId = null,
                sha256 = null,
                name = users.names(listOf(approval.actorId))[approval.actorId].orEmpty(),
                position = approval.positionId?.let { directory.positions(listOf(it))[it]?.title },
                actingFor = approval.actingForId?.let { users.names(listOf(it))[it] },
            )

    private companion object {
        const val SHA256 = "sha256"
    }
}
