package com.memo.book.annotate

/**
 * An annotation's shape and limits (E04 design §1.1, §4; threat model D1). The geometry is integers 0–10,000 in the page
 * as shown (ADR-0081): a highlight's 1–200 rectangles `[x, y, w, h]` within the page, a note's point `[x, y]`, ink's 1–200
 * strokes of 1–4,000 points with a width of 5–500. Text is at most 4,000 characters, a quote 1,000, the whole body 64
 * KiB. A highlight is never BLACK. Anything else is refused `BODY`.
 */
object AnnotationBody {
    const val FRAME = 10_000
    const val MAX_RECTS = 200
    const val MAX_STROKES = 200
    const val MAX_POINTS = 4_000
    const val MIN_WIDTH = 5
    const val MAX_WIDTH = 500
    const val MAX_TEXT = 4_000
    const val MAX_QUOTE = 1_000
    const val MAX_BYTES = 64 * 1024

    /** The largest clock a client may send: the largest integer a JavaScript number holds exactly. */
    const val MAX_CLOCK = 9_007_199_254_740_991L

    private const val RECT_SIZE = 4
    private const val POINT_SIZE = 2

    /** Whether a CREATE of a [type] annotation with [fields] is well formed: a colour, its type's geometry, no audience. */
    fun validCreate(
        type: AnnotationType,
        fields: AnnotationFields,
    ): Boolean {
        val geometry =
            when (type) {
                AnnotationType.HIGHLIGHT -> fields.rects
                AnnotationType.NOTE -> fields.point
                AnnotationType.INK -> fields.strokes
            }
        return fields.colour != null && fields.audience == null && geometry != null && valid(type, fields)
    }

    /** Whether an UPDATE of a [type] annotation setting [fields] is well formed: something set, its type's geometry only. */
    fun validUpdate(
        type: AnnotationType,
        fields: AnnotationFields,
    ): Boolean = fields.anyContent && fields.audience == null && valid(type, fields)

    private fun valid(
        type: AnnotationType,
        fields: AnnotationFields,
    ): Boolean {
        val colour = !(type == AnnotationType.HIGHLIGHT && fields.colour == AnnotationColour.BLACK)
        val texts = text(fields.text, MAX_TEXT) && text(fields.quote, MAX_QUOTE)
        return othersAbsent(type, fields) && colour && geometry(fields) && texts &&
            AnnotationJson.body(fields).toByteArray(Charsets.UTF_8).size <= MAX_BYTES
    }

    /** No geometry of another type. */
    private fun othersAbsent(
        type: AnnotationType,
        fields: AnnotationFields,
    ): Boolean =
        when (type) {
            AnnotationType.HIGHLIGHT -> fields.point == null && fields.strokes == null
            AnnotationType.NOTE -> fields.rects == null && fields.strokes == null
            AnnotationType.INK -> fields.rects == null && fields.point == null
        }

    /** Whatever geometry is set lies within the page and its limits. */
    private fun geometry(fields: AnnotationFields): Boolean =
        (fields.rects == null || rects(fields.rects)) &&
            (fields.point == null || point(fields.point)) &&
            (fields.strokes == null || strokes(fields.strokes))

    private fun rects(rects: List<List<Int>>): Boolean =
        rects.size in 1..MAX_RECTS && rects.all { it.size == RECT_SIZE && rect(it[0], it[1], it[2], it[RECT_SIZE - 1]) }

    private fun rect(
        x: Int,
        y: Int,
        w: Int,
        h: Int,
    ): Boolean = x in 0..FRAME && y in 0..FRAME && w in 1..FRAME - x && h in 1..FRAME - y

    private fun point(point: List<Int>): Boolean = point.size == POINT_SIZE && point.all { it in 0..FRAME }

    private fun strokes(strokes: List<InkStroke>): Boolean =
        strokes.size in 1..MAX_STROKES &&
            strokes.all { s ->
                s.width in MIN_WIDTH..MAX_WIDTH &&
                    s.points.size % POINT_SIZE == 0 &&
                    s.points.size / POINT_SIZE in 1..MAX_POINTS &&
                    s.points.all { it in 0..FRAME }
            }

    /** Plain text within [max] characters, with no NUL (which PostgreSQL's JSON refuses). */
    private fun text(
        value: String?,
        max: Int,
    ): Boolean = value == null || (value.length <= max && '\u0000' !in value)
}
