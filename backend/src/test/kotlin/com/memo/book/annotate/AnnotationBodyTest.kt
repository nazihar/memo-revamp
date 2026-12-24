package com.memo.book.annotate

import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.InkStroke
import com.memo.common.marks.MarkBody
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * An annotation's shape and limits (E04 T2, design §1.1, §4; threat model D1): each type's geometry in the 0–10,000 frame
 * and no other's, the palette (no BLACK highlight), 200 rectangles or strokes, 4,000 points a stroke, widths 5–500, text
 * 4,000 and quote 1,000 characters, 64 KiB in all; an UPDATE sets something and never an audience; the stored JSON reads
 * back as written.
 */
class AnnotationBodyTest {
    private val highlight =
        AnnotationFields(AnnotationColour.YELLOW, rects = listOf(listOf(100, 200, 3_000, 150)), quote = "Delta Textiles")
    private val note = AnnotationFields(AnnotationColour.BLUE, point = listOf(9_000, 500), text = "Ask about the covenant")
    private val ink = AnnotationFields(AnnotationColour.BLACK, strokes = listOf(InkStroke(20, listOf(0, 0, 10_000, 10_000))))

    private fun stroke(points: Int) = InkStroke(10, List(points * 2) { it % 10_001 })

    @Test
    fun `each type takes its own geometry within the frame, with a colour`() {
        assertThat(AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight)).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note)).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink)).isTrue()
        // Another type's geometry, none, or no colour.
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, highlight)).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(point = listOf(1, 1)))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, AnnotationFields(AnnotationColour.RED))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(colour = null))).isFalse()
        // A highlight is never black; ink and notes may be.
        assertThat(AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(colour = AnnotationColour.BLACK))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(colour = AnnotationColour.BLACK))).isTrue()
        // An audience is a SHARE's, never a CREATE's.
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(audience = AnnotationAudience(secretary = true)))).isFalse()
    }

    @Test
    fun `coordinates stay within 0 to 10,000 and rectangles within the page`() {
        listOf(
            listOf(-1, 0, 10, 10),
            listOf(0, 0, 0, 10),
            listOf(0, 0, 10_001, 10),
            listOf(9_000, 0, 1_001, 10),
            listOf(0, 9_999, 10, 2),
            listOf(0, 0, 10),
            listOf(0, 0, 10, 10, 10),
        ).forEach { rect ->
            assertThat(
                AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(rects = listOf(rect))),
            ).describedAs("$rect").isFalse()
        }
        assertThat(
            AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(rects = listOf(listOf(0, 0, 10_000, 10_000)))),
        ).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(point = listOf(10_001, 5)))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(point = listOf(5)))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = listOf(InkStroke(10, listOf(0, 10_001)))))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = listOf(InkStroke(10, listOf(0, 1, 2)))))).isFalse()
    }

    @Test
    fun `200 rectangles and strokes, 4,000 points a stroke, widths 5 to 500`() {
        val rect = listOf(1, 1, 1, 1)
        assertThat(AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(rects = List(200) { rect }))).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(rects = List(201) { rect }))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(rects = emptyList()))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = List(200) { InkStroke(5, listOf(1, 1)) }))).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = List(201) { InkStroke(5, listOf(1, 1)) }))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = listOf(stroke(4_000))))).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = listOf(stroke(4_001))))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = listOf(InkStroke(5, emptyList()))))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = listOf(InkStroke(4, listOf(1, 1)))))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = listOf(InkStroke(500, listOf(1, 1)))))).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = listOf(InkStroke(501, listOf(1, 1)))))).isFalse()
        // Each stroke within its limit, but the body over 64 KiB.
        assertThat(AnnotationShape.validCreate(AnnotationType.INK, ink.copy(strokes = List(10) { stroke(4_000) }))).isFalse()
    }

    @Test
    fun `text 4,000 and quote 1,000 characters, plain and without NUL`() {
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(text = "x".repeat(4_000)))).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(text = "x".repeat(4_001)))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(quote = "q".repeat(1_000)))).isTrue()
        assertThat(AnnotationShape.validCreate(AnnotationType.HIGHLIGHT, highlight.copy(quote = "q".repeat(1_001)))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(text = "a\u0000b"))).isFalse()
        assertThat(AnnotationShape.validCreate(AnnotationType.NOTE, note.copy(text = "<script>alert(1)</script> نص"))).isTrue()
    }

    @Test
    fun `an update sets something of its own type and no audience`() {
        assertThat(AnnotationShape.validUpdate(AnnotationType.NOTE, AnnotationFields(text = ""))).isTrue()
        assertThat(AnnotationShape.validUpdate(AnnotationType.NOTE, AnnotationFields(point = listOf(1, 2)))).isTrue()
        assertThat(AnnotationShape.validUpdate(AnnotationType.NOTE, AnnotationFields())).isFalse()
        assertThat(AnnotationShape.validUpdate(AnnotationType.NOTE, AnnotationFields(rects = listOf(listOf(1, 1, 1, 1))))).isFalse()
        assertThat(AnnotationShape.validUpdate(AnnotationType.HIGHLIGHT, AnnotationFields(colour = AnnotationColour.BLACK))).isFalse()
        assertThat(
            AnnotationShape.validUpdate(AnnotationType.INK, AnnotationFields(audience = AnnotationAudience(secretary = true))),
        ).isFalse()
    }

    @Test
    fun `the stored body and payload read back as written`() {
        val anchor = Anchor(AnchorKind.PAPER, UUID.randomUUID(), 42, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), 3)
        val payload = AnnotationJson.payload(AnnotationType.INK, anchor, ink.copy(text = "Signed here"))
        assertThat(AnnotationJson.created(payload)).isEqualTo(AnnotationType.INK to anchor)
        assertThat(AnnotationJson.fields(payload)).isEqualTo(ink.copy(text = "Signed here"))
        val body = AnnotationJson.body(highlight)
        assertThat(body).doesNotContain("YELLOW")
        assertThat(AnnotationJson.fields(body, AnnotationColour.YELLOW)).isEqualTo(highlight)
        val audience = AnnotationFields(audience = AnnotationAudience(listOf(UUID.randomUUID()), secretary = true))
        assertThat(AnnotationJson.fields(AnnotationJson.payload(null, null, audience))).isEqualTo(audience)
        assertThat(AnnotationJson.created(AnnotationJson.payload(null, null, audience))).isNull()
    }
}
