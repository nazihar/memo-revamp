package com.memo.common.marks

import io.swagger.v3.oas.annotations.media.Schema

/** A mark's type (Phase 5 E04 design §1.1): rectangles over text, a point with text, or strokes. */
enum class AnnotationType { HIGHLIGHT, NOTE, INK }

/** The fixed palette (design §1.1); a highlight cannot be BLACK. */
enum class AnnotationColour { YELLOW, GREEN, BLUE, PINK, RED, BLACK }

@Schema(name = "AnnotationInkStroke", description = "One ink stroke: its width and its points x0, y0, x1, y1, … in the page frame")
data class InkStroke(
    @field:Schema(description = "5 to 500, in the frame's unit (a 10,000th of the page as shown)")
    val width: Int,
    @field:Schema(description = "1 to 4,000 points as x, y pairs, each 0 to 10,000")
    val points: List<Int>,
)

/**
 * What a mark on a page holds (ADR-0081), the same on a board book and on a memo (feature updates, item 2): null leaves a
 * field as it is. The geometry is one of [rects] (a highlight's `[x, y, w, h]`), [point] (a note's `[x, y]`) and [strokes]
 * (ink), in the normalised upright page frame. An empty [text] or [quote] clears it.
 */
data class MarkContent(
    val colour: AnnotationColour? = null,
    val rects: List<List<Int>>? = null,
    val point: List<Int>? = null,
    val strokes: List<InkStroke>? = null,
    val text: String? = null,
    val quote: String? = null,
) {
    /** These fields set over [base]: each one given wins, the rest stay [base]'s. */
    fun over(base: MarkContent): MarkContent =
        MarkContent(
            colour = colour ?: base.colour,
            rects = rects ?: base.rects,
            point = point ?: base.point,
            strokes = strokes ?: base.strokes,
            text = text ?: base.text,
            quote = quote ?: base.quote,
        )

    /** Whether nothing is set (a DELETE sets nothing). */
    val none: Boolean
        get() = colour == null && rects == null && point == null && strokes == null && text == null && quote == null
}
