package com.memo.book.annotate

import com.memo.common.marks.AnnotationColour
import io.kotest.property.Arb
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.orNull
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID
import kotlin.random.Random

/**
 * The fold (E04 T2, design §1.1, ADR-0081; invariant 8): the same operations give the same state in any order of arrival,
 * folded at once or one by one as the server receives them; per field the last writer in (clock, device, id) order wins;
 * DELETE is final and keeps the colour only (lead's Q2); ids and devices compare as their lower-case text.
 */
class AnnotationFoldTest {
    private val devices = listOf(UUID.fromString(DEVICE_LOW), UUID.fromString(DEVICE_HIGH), UUID.fromString(DEVICE_MID))

    private val colours = AnnotationColour.entries.filter { it != AnnotationColour.BLACK }

    private val fields: Arb<AnnotationFields> =
        arbitrary {
            AnnotationFields(
                colour = Arb.element(colours).orNull(0.5).bind(),
                rects =
                    Arb
                        .list(Arb.int(0, 4_000), 4..4)
                        .map { listOf(it) }
                        .orNull(0.5)
                        .bind(),
                text = Arb.element("", "Ask about covenants", "Check page 3", "ما رأي اللجنة؟").orNull(0.5).bind(),
                quote = Arb.element("Delta Textiles", "liquidity").orNull(0.7).bind(),
            )
        }

    private val create: Arb<FoldOp> =
        arbitrary {
            val base = fields.bind()
            FoldOp(
                id = UUID.randomUUID(),
                kind = AnnotationOpKind.CREATE,
                clock = Arb.long(0, 10).bind(),
                device = Arb.element(devices).bind(),
                fields = base.copy(colour = base.colour ?: AnnotationColour.YELLOW, rects = base.rects ?: listOf(listOf(1, 2, 3, 4))),
            )
        }

    /** Operations after [first]: clocks colliding often, devices and kinds mixed, now and then a DELETE or a SHARE. */
    private fun later(first: FoldOp): Arb<List<FoldOp>> =
        Arb.list(
            arbitrary {
                val kind = Arb.element(List(8) { AnnotationOpKind.UPDATE } + AnnotationOpKind.SHARE + AnnotationOpKind.DELETE).bind()
                // No `when` on the enum below: its WhenMappings class trips the jqwik engine's discovery of the test classes.
                FoldOp(
                    id = UUID.randomUUID(),
                    kind = kind,
                    clock = first.clock + Arb.long(1, 12).bind(),
                    device = Arb.element(devices).bind(),
                    fields =
                        if (kind == AnnotationOpKind.UPDATE) {
                            fields.bind()
                        } else if (kind == AnnotationOpKind.SHARE) {
                            AnnotationFields(audience = AnnotationAudience(secretary = Arb.element(true, false).bind()))
                        } else {
                            AnnotationFields()
                        },
                )
            },
            0..30,
        )

    private val history: Arb<List<FoldOp>> = arbitrary { create.bind().let { listOf(it) + later(it).bind() } }

    /** Folds [ops] one by one as the server receives them: the CREATE first, then in [order]. */
    private fun arrive(
        ops: List<FoldOp>,
        order: Random,
    ): Folded {
        val first = ops.single { it.kind == AnnotationOpKind.CREATE }
        var state = AnnotationFold.start(first)
        val seen = mutableListOf(first)
        (ops - first).shuffled(order).forEach { op ->
            state = AnnotationFold.receive(state, { seen.toList() }, op)
            seen += op
        }
        return state
    }

    @Test
    fun `any order of arrival folds to one state, at once or one by one`() {
        runBlocking {
            checkAll(500, history, Arb.long()) { ops, seed ->
                val expected = AnnotationFold.fold(ops)
                val random = Random(seed)
                assertThat(AnnotationFold.fold(ops.shuffled(random))).isEqualTo(expected)
                assertThat(arrive(ops, random)).isEqualTo(expected)
                assertThat(arrive(ops, Random(seed + 1))).isEqualTo(expected)
            }
        }
    }

    @Test
    fun `per field the last writer in clock, device and id order wins, and DELETE is final with the colour kept`() {
        runBlocking {
            checkAll(500, history) { ops ->
                val sorted = ops.sortedWith(compareBy({ it.clock }, { it.device.toString() }, { it.id.toString() }))
                val deletion = sorted.indexOfFirst { it.kind == AnnotationOpKind.DELETE }
                val effective = if (deletion < 0) sorted else sorted.subList(0, deletion)

                fun <T> last(pick: (AnnotationFields) -> T?): T? = effective.mapNotNull { pick(it.fields) }.lastOrNull()
                val folded = AnnotationFold.fold(ops)
                assertThat(folded.deleted).isEqualTo(deletion >= 0)
                assertThat(folded.head).isEqualTo(sorted.last().key)
                assertThat(folded.fields.colour).isEqualTo(last { it.colour })
                if (deletion >= 0) {
                    assertThat(folded.fields).isEqualTo(AnnotationFields(colour = last { it.colour }))
                } else {
                    assertThat(folded.fields.rects).isEqualTo(last { it.rects })
                    assertThat(folded.fields.text).isEqualTo(last { it.text })
                    assertThat(folded.fields.quote).isEqualTo(last { it.quote })
                    val shares = effective.filter { it.kind == AnnotationOpKind.SHARE }
                    assertThat(folded.fields.audience).isEqualTo(shares.lastOrNull()?.fields?.audience ?: AnnotationAudience.PRIVATE)
                }
            }
        }
    }

    @Test
    fun `on one clock the device decides, then the id, both as lower-case text and not as signed numbers`() {
        val low = UUID.fromString(DEVICE_LOW)
        val high = UUID.fromString(DEVICE_HIGH)
        // As signed longs (java.util.UUID.compareTo) the 8… device sorts first; as text, which every client can do, 1… does.
        assertThat(high < low).isTrue()
        assertThat(OpKey(5, low, low) < OpKey(5, high, low)).isTrue()
        assertThat(OpKey(5, low, low) < OpKey(5, low, high)).isTrue()
        assertThat(OpKey(4, high, high) < OpKey(5, low, low)).isTrue()

        val created = FoldOp(UUID.randomUUID(), AnnotationOpKind.CREATE, 1, low, AnnotationFields(AnnotationColour.YELLOW, text = "first"))
        val fromHigh = FoldOp(UUID.randomUUID(), AnnotationOpKind.UPDATE, 5, high, AnnotationFields(text = "from the 8… device"))
        val fromLow = FoldOp(UUID.randomUUID(), AnnotationOpKind.UPDATE, 5, low, AnnotationFields(text = "from the 1… device"))
        assertThat(AnnotationFold.fold(listOf(fromHigh, created, fromLow)).fields.text).isEqualTo("from the 8… device")
    }

    @Test
    fun `an update sets only what it names, an empty text clears it, and after DELETE nothing changes`() {
        val device = UUID.randomUUID()
        val created =
            FoldOp(
                UUID.randomUUID(),
                AnnotationOpKind.CREATE,
                1,
                device,
                AnnotationFields(AnnotationColour.GREEN, point = listOf(10, 20), text = "Ask the CFO"),
            )
        val moved = FoldOp(UUID.randomUUID(), AnnotationOpKind.UPDATE, 2, device, AnnotationFields(point = listOf(30, 40)))
        val cleared = FoldOp(UUID.randomUUID(), AnnotationOpKind.UPDATE, 3, device, AnnotationFields(text = ""))
        val state = AnnotationFold.fold(listOf(created, moved, cleared))
        assertThat(
            state.fields,
        ).isEqualTo(AnnotationFields(AnnotationColour.GREEN, point = listOf(30, 40), text = "", audience = AnnotationAudience.PRIVATE))
        assertThat(state.deleted).isFalse()

        val deleted = FoldOp(UUID.randomUUID(), AnnotationOpKind.DELETE, 4, device)
        val late = FoldOp(UUID.randomUUID(), AnnotationOpKind.UPDATE, 9, device, AnnotationFields(AnnotationColour.RED, text = "back"))
        val gone = AnnotationFold.fold(listOf(created, moved, cleared, deleted, late))
        assertThat(gone.deleted).isTrue()
        assertThat(gone.fields).isEqualTo(AnnotationFields(colour = AnnotationColour.GREEN))
        assertThat(gone.head).isEqualTo(late.key)
        // Received one by one, the late update after the delete changes nothing either.
        assertThat(AnnotationFold.receive(AnnotationFold.fold(listOf(created, deleted)), { listOf(created, deleted) }, late)).isEqualTo(
            AnnotationFold.fold(listOf(created, deleted, late)),
        )
    }

    private companion object {
        const val DEVICE_LOW = "10000000-0000-7000-8000-000000000001"
        const val DEVICE_HIGH = "80000000-0000-7000-8000-000000000002"
        const val DEVICE_MID = "4fffffff-ffff-7fff-bfff-ffffffffffff"
    }
}
