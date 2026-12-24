package com.memo.memo.internal.signing

import com.memo.autograph.Autographs
import com.memo.autograph.SignaturePictures
import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.memo.internal.MemoNotFoundException
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.MemoWorkflowSubject
import com.memo.memo.internal.Memos
import com.memo.memo.internal.Named
import com.memo.memo.internal.rendition.DocumentText
import com.memo.memo.internal.rendition.SignatureArt
import com.memo.memo.internal.signatureRequired
import com.memo.org.OrgDirectory
import com.memo.workflow.ActionKind
import com.memo.workflow.WorkflowQueries
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

/** Where a signature's block is on the document, as shares of the page's width and height from its top left corner. */
data class SignatureSpotView(
    /** 0 for the first page. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val page: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val x: Double,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val y: Double,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val width: Double,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val height: Double,
)

/** One of a memo's signatures (ADR-0084): the step it belongs to, how it stands, and what the approval printed. */
data class MemoSignatureView(
    /** Names the signature in [SignaturePlacesRequest]; the step and the seat, never a person. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val slot: String,
    /** Counts the signatures from 1 in the order of the route. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val order: Int,
    /** The step's name: the person, the position or the group. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val title: String,
    /** Who would sign there now. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val holders: List<Named>,
    /** The position of the only holder. */
    val holderPosition: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: MemoSignatureState,
    /** Null: no place, so it goes on the page added at the end (or the pages are not made yet: `ready` false). */
    val spot: SignatureSpotView?,
    /** The initiator chose the place; false: the template's, or none. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val chosen: Boolean,
    /** SIGNED and EARLIER: the name, position and "Acting for" as the approval recorded them. */
    val name: String?,
    val position: String?,
    val actingFor: String?,
    val signedAt: Instant?,
    /** The approval behind it; its picture is under `/signatures/{approvalId}/picture` when [hasPicture]. */
    val approvalId: UUID?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val hasPicture: Boolean,
)

data class MemoSignaturesView(
    /** The document version the spots are on. */
    val documentVersionId: UUID?,
    /** Whether the document's pages are made, so the spots are known. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val ready: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val signatures: List<MemoSignatureView>,
)

data class SignaturePlaceRequest(
    val slot: String,
    val page: Int,
    val x: Double,
    val y: Double,
)

data class SignaturePlacesRequest(
    /** The document version the places were chosen on. */
    val documentVersionId: UUID,
    /** Every place the initiator chose; a signature left out goes to the template's place, or on the added page. */
    val places: List<SignaturePlaceRequest>,
)

/** What approving a task puts on the memo, shown before it is confirmed. */
data class SigningPreviewView(
    /** Whether the memo type needs a saved signature to approve. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val required: Boolean,
    /** The saved signature that would be placed; null: none saved. Send it with the approval. */
    val signatureId: UUID?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    val position: String?,
    val actingFor: String?,
)

/** The signatures on a memo: where they go, how they stand, and choosing the places (ADR-0084). */
@RestController
@RequestMapping("/api/v1/memos/{id}")
@Tag(name = "memo")
class MemoSignaturesController(
    private val memos: Memos,
    private val signatures: MemoSignatures,
    private val placing: SignaturePlacing,
    private val texts: SignatureTexts,
    private val autographs: Autographs,
    private val types: MemoTypes,
    private val workflows: WorkflowQueries,
    private val directory: OrgDirectory,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/signatures")
    @SignedIn
    @Operation(operationId = "getMemoSignatures", summary = "The signatures on a memo's document: who, where and how they stand")
    fun signatures(
        @PathVariable id: UUID,
    ): ResponseEntity<MemoSignaturesView> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(view(id))

    @PutMapping("/signature-places")
    @SignedIn
    @Operation(
        operationId = "setMemoSignaturePlaces",
        summary = "Choose where each approver signs",
        description = "By the memo's initiator, while it is a draft or returned to them. Replaces every place.",
    )
    fun places(
        @PathVariable id: UUID,
        @RequestBody body: SignaturePlacesRequest,
    ): ResponseEntity<MemoSignaturesView> {
        placing.replace(id, body.documentVersionId, body.places.map { ChosenPlace(it.slot, it.page, it.x, it.y) })
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(view(id))
    }

    @GetMapping("/signatures/{approvalId}/picture")
    @SignedIn
    @Operation(
        operationId = "getMemoSignaturePicture",
        summary = "The signature an approval of the memo was signed with",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "PNG",
                content = [Content(mediaType = "image/png", schema = Schema(type = "string", format = "binary"))],
            ),
            ApiResponse(responseCode = "404", description = "Not on this memo, or the name was printed", content = [Content()]),
        ],
    )
    fun picture(
        @PathVariable id: UUID,
        @PathVariable approvalId: UUID,
    ): ResponseEntity<ByteArray> {
        // Only what the document shows: an approval of an earlier version has no picture.
        val shown =
            read { signatures.of(memos.get(id)) }
                .firstOrNull { it.state == MemoSignatureState.SIGNED && it.approval?.id == approvalId }
        val signer = shown?.approval?.actorId
        return SignaturePictures.response(shown?.signed?.takeIf { signer != null }?.let { autographs.png(it, checkNotNull(signer)) })
    }

    @GetMapping("/signing-preview")
    @SignedIn
    @Operation(operationId = "getMemoSigningPreview", summary = "What my approval puts on the memo")
    fun preview(
        @PathVariable id: UUID,
    ): ResponseEntity<SigningPreviewView> {
        val view =
            read {
                val memo = memos.get(id)
                val me =
                    checkNotNull(
                        com.memo.memo.internal
                            .actorOrNull(),
                    )
                val task =
                    workflows.myTask(MemoWorkflowSubject.TYPE, memo.id, me)?.takeIf { it.positive == ActionKind.APPROVE }
                        ?: throw MemoNotFoundException("task")
                val signed = autographs.preview(task.onBehalfOf)
                SigningPreviewView(types.signatureRequired(memo), signed.autographId, signed.name, signed.position, signed.actingFor)
            }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(view)
    }

    private fun view(id: UUID): MemoSignaturesView {
        val (rows, versionId, positions) =
            read {
                val memo = memos.get(id)
                val rows = signatures.of(memo)
                val holders = rows.flatMap { it.slot.holders }.toSet()
                val positions = if (holders.isEmpty()) emptyMap() else directory.positionsOf(holders).mapValues { it.value.title }
                Triple(rows, signatures.documentOf(memo)?.id, positions)
            }
        val text = if (rows.isEmpty() || versionId == null) null else texts.of(versionId)
        return MemoSignaturesView(versionId, rows.isEmpty() || text != null, rows.map { of(it, versionId, text, positions) })
    }

    private fun of(
        row: MemoSignature,
        versionId: UUID?,
        text: DocumentText?,
        positions: Map<UUID, String>,
    ): MemoSignatureView {
        val names = row.step.who.associateBy { it.id }
        val only = row.slot.holders.singleOrNull()
        return MemoSignatureView(
            slot = row.slot.key,
            order = row.slot.order,
            title = row.step.title,
            holders = row.slot.holders.mapNotNull(names::get),
            holderPosition = only?.let(positions::get),
            state = row.state,
            spot = if (versionId == null || text == null) null else spot(row, versionId, text),
            chosen = row.place != null,
            name = row.signed?.name,
            position = row.signed?.position,
            actingFor = row.signed?.actingFor,
            signedAt = row.approval?.decidedAt,
            approvalId = row.approval?.id,
            hasPicture = row.state == MemoSignatureState.SIGNED && row.signed?.autographId != null,
        )
    }

    private fun spot(
        row: MemoSignature,
        versionId: UUID,
        text: DocumentText,
    ): SignatureSpotView? {
        val found = row.spotIn(versionId, text)?.takeIf { it.page in text.pages.indices } ?: return null
        val size = text.pages[found.page]
        val at = SignatureArt.inside(found, size)
        return SignatureSpotView(
            page = at.page,
            x = at.x.toDouble() / size.width,
            y = at.y.toDouble() / size.height,
            width = SignatureArt.WIDTH.toDouble() / size.width,
            height = SignatureArt.HEIGHT.toDouble() / size.height,
        )
    }

    private fun <T> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)
}
