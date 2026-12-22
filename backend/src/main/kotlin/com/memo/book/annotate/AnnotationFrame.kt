package com.memo.book.annotate

/**
 * A page's visible area in PDF user space (its crop box within the media box) and its `/Rotate` (0, 90, 180 or 270): what the
 * annotation frame is relative to (ADR-0081).
 */
data class PageBox(
    val x0: Double,
    val y0: Double,
    val x1: Double,
    val y1: Double,
    val rotation: Int,
) {
    init {
        require(rotation in ROTATIONS) { "rotation $rotation is not 0, 90, 180 or 270" }
        require(x1 > x0 && y1 > y0) { "an empty page box" }
    }

    private val width: Double get() = x1 - x0
    private val height: Double get() = y1 - y0

    /** The page's width as shown, in points: the crop box's height when it is turned a quarter. */
    val shownWidth: Double get() = if (rotation == 0 || rotation == HALF) width else height

    /** The page's height as shown, in points. */
    val shownHeight: Double get() = if (rotation == 0 || rotation == HALF) height else width

    /** One unit of the frame across the page as shown, in points: an ink width's unit. */
    val unit: Double get() = shownWidth / AnnotationFrame.SCALE

    /**
     * The user-space point of frame point ([x], [y]), integers or not, 0 to 10,000 across and down the page as shown (ADR-0081's
     * table, the same as PDF.js's page viewport).
     */
    fun toUser(
        x: Double,
        y: Double,
    ): UserPoint {
        val u = x / AnnotationFrame.SCALE
        val v = y / AnnotationFrame.SCALE
        return when (rotation) {
            0 -> UserPoint(x0 + u * width, y1 - v * height)
            QUARTER -> UserPoint(x0 + v * width, y0 + u * height)
            HALF -> UserPoint(x1 - u * width, y0 + v * height)
            else -> UserPoint(x1 - v * width, y1 - u * height)
        }
    }

    /** The frame point of user-space point [p]: [toUser]'s inverse (what a reader's tap on a rotated page becomes). */
    fun toFrame(p: UserPoint): Pair<Double, Double> {
        val (u, v) =
            when (rotation) {
                0 -> (p.x - x0) / width to (y1 - p.y) / height
                QUARTER -> (p.y - y0) / height to (p.x - x0) / width
                HALF -> (x1 - p.x) / width to (p.y - y0) / height
                else -> (y1 - p.y) / height to (x1 - p.x) / width
            }
        return u * AnnotationFrame.SCALE to v * AnnotationFrame.SCALE
    }

    companion object {
        private const val QUARTER = 90
        private const val HALF = 180
        private const val THREE_QUARTERS = 270
        private val ROTATIONS = setOf(0, QUARTER, HALF, THREE_QUARTERS)

        /** [rotation] as PDF writes it (any multiple of 90, negative too) brought into 0..270; anything else is 0, as readers do. */
        fun rotationOf(rotation: Int): Int = if (rotation % QUARTER == 0) ((rotation % FULL) + FULL) % FULL else 0

        private const val FULL = 360
    }
}

/** A point of PDF user space, in points. */
data class UserPoint(
    val x: Double,
    val y: Double,
)

/** The normalised upright page frame of annotations (ADR-0081): integers 0 to 10,000 across and down the page as shown. */
object AnnotationFrame {
    const val SCALE = 10_000.0
}
