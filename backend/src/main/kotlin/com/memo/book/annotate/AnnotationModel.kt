package com.memo.book.annotate

import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.InkStroke
import com.memo.common.marks.MarkBody
import com.memo.common.marks.MarkContent
import io.swagger.v3.oas.annotations.media.Schema
import java.util.UUID

/** What an operation does to one annotation (design §1.1, ADR-0081). */
enum class AnnotationOpKind { CREATE, UPDATE, SHARE, DELETE }

/** Where an annotation is anchored (design §1.1): a page of a paper version, or a generated page of one book. */
enum class AnchorKind { PAPER, BOOK_PAGE }

@Schema(name = "AnnotationAudience", description = "Who an annotation is shared with: named readers and the secretary; empty is private")
data class AnnotationAudience(
    val members: List<UUID> = emptyList(),
    val secretary: Boolean = false,
) {
    val empty: Boolean get() = members.isEmpty() && !secretary

    /** The same audience with each member once, in id order (as `book_annotation_recipient` lists them). */
    fun normalised(): AnnotationAudience = AnnotationAudience(members.distinct().sortedBy { it.toString() }, secretary)

    companion object {
        val PRIVATE = AnnotationAudience()
    }
}

/**
 * The fields of an annotation the fold keeps (design §1.1), and what one operation sets: null leaves a field as it is. The
 * geometry is one of [rects] (a highlight's `[x, y, w, h]`), [point] (a note's `[x, y]`) and [strokes] (ink), in the
 * normalised upright page frame (ADR-0081). An empty [text] or [quote] clears it.
 */
data class AnnotationFields(
    val colour: AnnotationColour? = null,
    val rects: List<List<Int>>? = null,
    val point: List<Int>? = null,
    val strokes: List<InkStroke>? = null,
    val text: String? = null,
    val quote: String? = null,
    val audience: AnnotationAudience? = null,
) {
    /** These fields set over [base]: each one given wins, the rest stay [base]'s. */
    fun over(base: AnnotationFields): AnnotationFields =
        AnnotationFields(
            colour = colour ?: base.colour,
            rects = rects ?: base.rects,
            point = point ?: base.point,
            strokes = strokes ?: base.strokes,
            text = text ?: base.text,
            quote = quote ?: base.quote,
            audience = audience ?: base.audience,
        )

    /** Whether any field but the audience is set (an UPDATE must set one). */
    val anyContent: Boolean get() = !content.none

    /** The fields without the audience: what the mark itself holds. */
    val content: MarkContent get() = MarkContent(colour, rects, point, strokes, text, quote)

    /** Whether nothing at all is set (a DELETE sets nothing). */
    val none: Boolean get() = !anyContent && audience == null
}

/**
 * Where an annotation sits (design §1.1), resolved by the server from the copy and the book page it was made on, never
 * sent by a client: a PAPER anchor names the item, paper, file version and page in the paper; both kinds keep the book and
 * page it was made on.
 */
data class Anchor(
    val kind: AnchorKind,
    val madeOnBookId: UUID,
    val madeOnPage: Int,
    val itemId: UUID? = null,
    val paperId: UUID? = null,
    val fileVersionId: UUID? = null,
    val paperPage: Int? = null,
)

/**
 * An operation's place in the fold (ADR-0081): by [clock], then [device], then the operation's [id]. The ids compare as
 * their canonical lower-case text, which is their unsigned byte order, so every client sorts them the same way.
 */
data class OpKey(
    val clock: Long,
    val device: UUID,
    val id: UUID,
) : Comparable<OpKey> {
    override fun compareTo(other: OpKey): Int = compareValuesBy(this, other, { it.clock }, { it.device.toString() }, { it.id.toString() })
}

/** One operation as the fold reads it: its kind, place and the fields it sets (a SHARE's audience). */
data class FoldOp(
    val id: UUID,
    val kind: AnnotationOpKind,
    val clock: Long,
    val device: UUID,
    val fields: AnnotationFields = AnnotationFields(),
) {
    val key: OpKey get() = OpKey(clock, device, id)
}

/**
 * An annotation's folded state: its [fields] (every field set from its CREATE on), whether it is [deleted] (then only its
 * colour is kept, lead's Q2), and the [head], the last operation in fold order.
 */
data class Folded(
    val fields: AnnotationFields,
    val deleted: Boolean,
    val head: OpKey,
)

/** An operation's fields against the shape every mark has ([MarkBody]); neither a CREATE nor an UPDATE sets an audience. */
internal object AnnotationShape {
    fun validCreate(
        type: AnnotationType,
        fields: AnnotationFields,
    ): Boolean = fields.audience == null && MarkBody.validCreate(type, fields.content)

    fun validUpdate(
        type: AnnotationType,
        fields: AnnotationFields,
    ): Boolean = fields.audience == null && MarkBody.validUpdate(type, fields.content)
}
