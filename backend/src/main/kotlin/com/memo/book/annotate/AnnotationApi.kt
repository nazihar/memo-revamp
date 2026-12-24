package com.memo.book.annotate

import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.InkStroke
import io.swagger.v3.oas.annotations.media.Schema
import java.time.Instant
import java.util.UUID

@Schema(description = "A batch of operations on one's own annotations (E04 design §3), applied in order in one transaction")
data class AnnotationOpsRequest(
    @field:Schema(description = "1 to 100 operations; each stands alone")
    val ops: List<AnnotationOpRequest>,
    @field:Schema(description = "A copy of the caller's to place the answered annotations in (their page there); optional")
    val copyId: UUID? = null,
)

@Schema(
    description =
        "One operation (ADR-0081). CREATE names the copy and book page, the type, the colour and the type's geometry, and may " +
            "carry text and a quote; UPDATE sets any of colour, geometry, text and quote (an empty text clears it); SHARE sets " +
            "the whole audience; DELETE sets nothing. The geometry is integers 0 to 10,000 in the page as shown, origin top left",
)
data class AnnotationOpRequest(
    @field:Schema(description = "The client's UUIDv7 for this operation: the idempotency key")
    val opId: UUID,
    @field:Schema(description = "The annotation's id, the client's UUIDv7 given at CREATE")
    val annotationId: UUID,
    val kind: AnnotationOpKind,
    @field:Schema(description = "The client's Lamport clock, 0 to 2^53 - 1; after the CREATE's for any other kind")
    val clock: Long,
    @field:Schema(description = "The client device's id")
    val device: UUID,
    @field:Schema(description = "CREATE: one's own copy the annotation is made on (current or earlier, while served)")
    val copyId: UUID? = null,
    @field:Schema(description = "CREATE: the copy's page, from 1")
    val page: Int? = null,
    @field:Schema(description = "CREATE: the type; never changed")
    val type: AnnotationType? = null,
    val colour: AnnotationColour? = null,
    @field:Schema(description = "A highlight's 1 to 200 rectangles [x, y, w, h]")
    val rects: List<List<Int>>? = null,
    @field:Schema(description = "A note's point [x, y]")
    val point: List<Int>? = null,
    @field:Schema(description = "Ink's 1 to 200 strokes")
    val strokes: List<InkStroke>? = null,
    @field:Schema(description = "Plain text, at most 4,000 characters")
    val text: String? = null,
    @field:Schema(description = "The highlighted words, at most 1,000 characters")
    val quote: String? = null,
    @field:Schema(
        description =
            "SHARE: the whole audience, at most 50 readers who see the item now and the secretary; empty withdraws. Only a mark on a " +
                "paper page can be shared",
    )
    val audience: AnnotationAudience? = null,
)

/** What became of one operation. */
enum class AnnotationOpStatus { APPLIED, DUPLICATE, REJECTED }

@Schema(description = "What became of one operation; a rejected one's code")
data class AnnotationOpResultResponse(
    val opId: UUID,
    val status: AnnotationOpStatus,
    @field:Schema(
        description =
            "REJECTED: COPY_NOT_SERVED, PAGE_RANGE, UNKNOWN_ANNOTATION, OP_CONFLICT, CLOCK, NOT_SHAREABLE, NOT_A_READER, TOO_MANY or BODY",
    )
    val code: String? = null,
)

@Schema(description = "An annotation's geometry, text and quote")
data class AnnotationBodyResponse(
    val rects: List<List<Int>>? = null,
    val point: List<Int>? = null,
    val strokes: List<InkStroke>? = null,
    val text: String? = null,
    val quote: String? = null,
)

@Schema(description = "One of the caller's annotations: its page in the copy asked about (absent: not placed there)")
data class AnnotationResponse(
    val id: UUID,
    val type: AnnotationType,
    val colour: AnnotationColour,
    val page: Int? = null,
    @field:Schema(description = "Absent once deleted")
    val body: AnnotationBodyResponse? = null,
    val audience: AnnotationAudience,
    val deleted: Boolean,
    val updatedAt: Instant,
)

@Schema(description = "The answer to a batch: each operation's outcome, and the folded state of the annotations it changed")
data class AnnotationOpsResponse(
    val results: List<AnnotationOpResultResponse>,
    val annotations: List<AnnotationResponse>,
)

@Schema(description = "Someone who shared a note")
data class AnnotationAuthorResponse(
    val id: UUID,
    val name: String,
)

@Schema(description = "A note shared with the caller, placed in their current copy (E04 T3)")
data class AnnotationSharedResponse(
    val id: UUID,
    val type: AnnotationType,
    val colour: AnnotationColour,
    val page: Int,
    val body: AnnotationBodyResponse,
    val author: AnnotationAuthorResponse,
    val updatedAt: Instant,
)

@Schema(description = "One of the caller's annotations that this copy does not carry: made on an earlier version")
data class AnnotationElsewhereResponse(
    val id: UUID,
    val type: AnnotationType,
    val colour: AnnotationColour,
    val text: String? = null,
    val quote: String? = null,
    @field:Schema(description = "The revision of the book it was made on")
    val madeOnRevision: Int,
    @field:Schema(description = "Its item's number in the book it was made on; absent on a cover, contents or divider page")
    val itemNumber: String? = null,
)

@Schema(
    description =
        "The caller's annotations for one of their copies: their own placed in it, notes shared with them (current copy only), " +
            "and their own the copy does not carry",
)
data class AnnotationListResponse(
    val mine: List<AnnotationResponse>,
    val shared: List<AnnotationSharedResponse>,
    val elsewhere: List<AnnotationElsewhereResponse>,
)

@Schema(description = "Where an annotation was made, resolved by the server")
data class AnnotationAnchorResponse(
    val kind: AnchorKind,
    @field:Schema(description = "The book it was made on")
    val bookId: UUID,
    @field:Schema(description = "The page of that book")
    val page: Int,
    val itemId: UUID? = null,
    val paperId: UUID? = null,
    val fileVersionId: UUID? = null,
    @field:Schema(description = "The page within the paper, from 1")
    val paperPage: Int? = null,
)

@Schema(description = "What an operation set; cleared once its annotation is deleted")
data class AnnotationOpPayloadResponse(
    val type: AnnotationType? = null,
    val anchor: AnnotationAnchorResponse? = null,
    val colour: AnnotationColour? = null,
    val rects: List<List<Int>>? = null,
    val point: List<Int>? = null,
    val strokes: List<InkStroke>? = null,
    val text: String? = null,
    val quote: String? = null,
    val audience: AnnotationAudience? = null,
)

@Schema(description = "One operation of the caller's feed")
data class AnnotationFeedOpResponse(
    val seq: Long,
    val opId: UUID,
    val annotationId: UUID,
    val kind: AnnotationOpKind,
    val clock: Long,
    val device: UUID,
    val payload: AnnotationOpPayloadResponse? = null,
)

@Schema(
    description =
        "The caller's operations on a meeting after a position, in order (6b's sync); next when there may be more. epoch is " +
            "the meeting's view epoch now: a client keeps it and sends it back; resync is true when the epoch it sent is not " +
            "the current one (a view changed: a declaration, a restriction, a paper), and it then loads the full list again " +
            "and follows the feed from there, since operations it skipped while hidden are not sent again",
)
data class AnnotationFeedResponse(
    val ops: List<AnnotationFeedOpResponse>,
    val next: Long? = null,
    val epoch: Long = 0,
    val resync: Boolean = false,
)

@Schema(description = "A reader of the meeting a note can be shared with")
data class AnnotationRecipientResponse(
    val userId: UUID,
    val name: String,
)

@Schema(
    description =
        "Whom the caller may share a note with (E04 T3): the meeting's other readers by name (a note is shared only with those " +
            "who see its item), and whether the meeting has a secretary in office but the caller",
)
data class AnnotationRecipientsResponse(
    val members: List<AnnotationRecipientResponse>,
    val secretary: Boolean,
)

@Schema(
    description =
        "One's own current copy with one's notes in it as PDF annotations (E04 T4), prepared in the background and kept only " +
            "until downloaded or for an hour: NONE before any, PREPARING, READY to download until expiresAt, FAILED (prepare " +
            "it again), DELETED once downloaded or after its hour",
)
data class AnnotatedCopyResponse(
    val state: AnnotatedCopyStatus,
    @field:Schema(description = "DELETED: DOWNLOADED or EXPIRED")
    val deletedBecause: AnnotatedCopyDeleted? = null,
    @field:Schema(description = "READY: the notes it carries (one's own, never notes shared with one)")
    val notes: Int? = null,
    @field:Schema(description = "READY: the name it downloads as")
    val name: String? = null,
    @field:Schema(description = "READY: when it is deleted if not downloaded first")
    val expiresAt: Instant? = null,
)

/** What the viewer shows of a copy with notes (boards A6: preparing, ready, deleted, failed). */
enum class AnnotatedCopyStatus { NONE, PREPARING, READY, FAILED, DELETED }
