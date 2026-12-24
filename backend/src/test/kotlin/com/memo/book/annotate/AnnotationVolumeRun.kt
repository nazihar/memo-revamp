package com.memo.book.annotate

import com.memo.book.compile.HeapWatch
import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.InkStroke
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.util.UUID
import kotlin.random.Random

/**
 * A copy with notes of a volume copy in a JVM of its own (`AnnotationVolumeIT` starts it with `-Xmx384m`), as the
 * copy-with-notes job writes it from the spool: [MARKS] marks over the copy's first [PAGES] pages, fixed by a seed (half
 * highlights of one to three lines, a third of them with a note; three tenths notes of about 200 characters; a fifth ink
 * of one or two strokes of 60 points). Prints one `RESULT {json}` line: the marks, the milliseconds, the sizes and the
 * heap ([HeapWatch]).
 */
object AnnotationVolumeRun {
    private const val MARKS = 1_000
    private const val PAGES = 1_500
    private const val SEED = 2026
    private const val NANOS_PER_MS = 1_000_000L
    private const val NOTE = "Ask the CRO whether the covenant headroom holds if the sector's arrears double next year; "
    private val at: Instant = Instant.parse("2026-12-21T09:00:00Z")

    @JvmStatic
    fun main(args: Array<String>) {
        val (copy, out) = args.take(2).map { Path.of(it) }
        HeapWatch.start()
        val marks = marks()
        val started = System.nanoTime()
        val written = AnnotationExport().export(copy, marks, out)
        val ms = (System.nanoTime() - started) / NANOS_PER_MS
        val result =
            mapOf(
                "marks" to written.annotations,
                "ms" to ms,
                "copyBytes" to Files.size(copy),
                "bytes" to written.bytes,
                "liveHeapMiB" to HeapWatch.liveMiB(),
                "peakPoolsMiB" to HeapWatch.peakPoolsMiB(),
                "collections" to HeapWatch.collected,
            )
        println("RESULT " + result.entries.joinToString(",", "{", "}") { (key, value) -> "\"$key\":$value" })
    }

    @Suppress("MagicNumber") // the mix of marks
    private fun marks(): List<ExportMark> {
        val random = Random(SEED)
        return List(MARKS) { n ->
            val page = 1 + random.nextInt(PAGES)
            val colour = AnnotationColour.entries[random.nextInt(AnnotationColour.entries.size)]
            val roll = random.nextInt(10)
            val fields =
                when {
                    roll < 5 -> {
                        val top = 500 + random.nextInt(8_000)
                        val rects = List(1 + random.nextInt(3)) { line -> listOf(800, top + line * 180, 8_400, 150) }
                        AnnotationFields(rects = rects, quote = "Quoted words $n", text = if (n % 3 == 0) NOTE + n else null)
                    }

                    roll < 8 -> {
                        AnnotationFields(point = listOf(random.nextInt(9_500), random.nextInt(9_500)), text = NOTE + NOTE + n)
                    }

                    else -> {
                        val strokes =
                            List(1 + random.nextInt(2)) {
                                InkStroke(20 + random.nextInt(60), List(120) { 1_000 + random.nextInt(8_000) })
                            }
                        AnnotationFields(strokes = strokes)
                    }
                }
            val type =
                when {
                    fields.rects != null -> AnnotationType.HIGHLIGHT
                    fields.point != null -> AnnotationType.NOTE
                    else -> AnnotationType.INK
                }
            ExportMark(UUID(SEED.toLong(), n.toLong()), page, type, colour, fields, at)
        }
    }
}
