package com.memo.memo.internal

import com.memo.common.authz.SignedIn
import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.InkStroke
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.unreadableBody
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

/** What an operation does to one mark. */
enum class MemoMarkOpKind { CREATE, UPDATE, DELETE }

/** What became of one operation. */
enum class MemoMarkOpStatus { APPLIED, DUPLICATE, REJECTED }

@Schema(
    description =
        "One change to one of the caller's marks. CREATE names the version, page, type, colour and the type's geometry, and may " +
            "carry text and a quote; UPDATE sets any of colour, geometry, text and quote (an empty text clears it); DELETE sets " +
            "nothing. The geometry is integers 0 to 10,000 in the page as shown, origin top left",
)
data class MemoMarkOpRequest(
    @field:Schema(description = "The client's UUIDv7 for this operation: the idempotency key")
    val opId: UUID,
    @field:Schema(description = "The mark's id, the client's UUIDv7 given at CREATE")
    val markId: UUID,
    val kind: MemoMarkOpKind,
    @field:Schema(description = "The client's Lamport clock, 0 to 2^53 - 1")
    val clock: Long,
    @field:Schema(description = "The client device's id")
    val device: UUID,
    @field:Schema(description = "CREATE: the version of the memo's document it is made on")
    val versionId: UUID? = null,
    @field:Schema(description = "CREATE: the page, from 1")
    val page: Int? = null,
    @field:Schema(description = "CREATE: the type; never changed")
    val type: AnnotationType? = null,
    val colour: AnnotationColour? = null,
    @field:Schema(description = "A highlight's 1 to 200 rectangles [x, y, w, h]")
    val rects: List<List<Int>>? = null,
    @field:Schema(description = "A note's point [x, y]")
    val point: List<Int>? = null,
    @field:Schema(description = "A drawing's 1 to 200 strokes")
    val strokes: List<InkStroke>? = null,
    @field:Schema(description = "Plain text, at most 4,000 characters")
    val text: String? = null,
    @field:Schema(description = "The highlighted words, at most 1,000 characters")
    val quote: String? = null,
)

data class MemoMarkOpsRequest(
    @field:Schema(description = "1 to 100 operations; each stands alone")
    val ops: List<MemoMarkOpRequest>,
)

data class MemoMarkOpResultView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val opId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: MemoMarkOpStatus,
    @field:Schema(description = "REJECTED: VERSION, PAGE_RANGE, UNKNOWN_ANNOTATION, OP_CONFLICT, TOO_MANY or BODY")
    val code: String? = null,
)

@Schema(description = "A mark's geometry, text and quote")
data class MemoMarkBodyView(
    val rects: List<List<Int>>? = null,
    val point: List<Int>? = null,
    val strokes: List<InkStroke>? = null,
    val text: String? = null,
    val quote: String? = null,
)

@Schema(description = "One of the caller's marks on a version of the memo's document")
data class MemoMarkView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val type: AnnotationType,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val colour: AnnotationColour,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val versionId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "The version's number") val version: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val page: Int,
    @field:Schema(description = "Absent once deleted") val body: MemoMarkBodyView? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val deleted: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Already sent with a decision or note, as it stands")
    val sent: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val updatedAt: Instant,
)

data class MemoMarksView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val marks: List<MemoMarkView>,
)

@Schema(description = "Each operation's outcome, and the marks they were about as they are now")
data class MemoMarkOpsResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val results: List<MemoMarkOpResultView>,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val marks: List<MemoMarkView>,
)

/**
 * A person's private marks on a memo (feature updates, item 2). Readers of the memo only, each on their own marks: 404 for a
 * memo the caller cannot open, and no endpoint names another person. `Cache-Control: no-store` on every answer.
 */
@RestController
@Tag(name = "memo")
class MemoMarksController(
    private val marks: MemoMarks,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/memos/{id}/marks")
    @SignedIn
    @Operation(
        operationId = "listMemoMarks",
        summary = "The caller's own marks on the memo's document, on every version; nobody else ever sees them",
    )
    fun list(
        @PathVariable id: UUID,
    ): ResponseEntity<MemoMarksView> = fresh(transactions.readInTenant(TenantContext.current()) { marks.list(id) })

    @PostMapping("/api/v1/memos/{id}/marks/ops")
    @SignedIn
    @Operation(
        operationId = "applyMemoMarkOps",
        summary =
            "Applies 1 to 100 changes to the caller's own marks: each APPLIED, DUPLICATE (its opId again) or REJECTED with a " +
                "code; 422 for a malformed batch; 120 batches a minute per person",
    )
    fun apply(
        @PathVariable id: UUID,
        @RequestBody body: MemoMarkOpsRequest,
    ): ResponseEntity<MemoMarkOpsResponse> = fresh(marks.apply(id, body))

    /** A batch Jackson cannot read (a missing id, an unknown kind or colour): 422, the value never echoed. */
    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadable(ex: HttpMessageNotReadableException): ResponseEntity<ProblemDetail> = unreadableBody(ex)

    private fun <T : Any> fresh(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
}
