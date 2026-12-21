package com.memo.book

import com.memo.book.annotate.AnnotationVolumeRun
import com.memo.book.compile.BookVolumeTest
import com.memo.book.compile.VolumeRuns
import com.memo.book.copy.CopyVolumeRun
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.testsupport.Latency
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.TestDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfSystemProperty
import org.springframework.beans.factory.annotation.Autowired
import java.nio.file.Files
import java.nio.file.Path

/**
 * The annotations' budgets at their design volume (E04 design §5), nightly only: `-PbookVolume=true`. The normal suite
 * holds the lists at a quarter and a fifth of this volume (AnnotationApiIT, AnnotationShareIT; TESTING_STRATEGY §7):
 *  - the list of a copy with 2,000 own annotations, and with 2,000 own and 500 shared, within twice 150 ms (p95, best of
 *    three rounds) in no more statements than the suite's bounds; the measures go to `build/book-volume/annotations-*.json`;
 *  - the copy with notes of a 1,500-page copy with 1,000 marks (E04 T4), in a JVM of its own with `-Xmx384m`
 *    ([AnnotationVolumeRun]): written within 3 s with a live heap under 128 MiB; the copy is CopyVolumeTest's, stamped
 *    first when it is not there.
 */
@Tag("volume")
@EnabledIfSystemProperty(named = "memo.test.book-volume", matches = "true")
class AnnotationVolumeIT : AnnotationFixture() {
    @Autowired lateinit var sqlRecorder: SqlRecorder

    @Test
    fun `the list of a copy with 2,000 own and with 2,000 own and 500 shared answers within twice its budget`() {
        val b = Brc5()
        val ben = copyOf(d1, b.meeting)
        val ana = copyOf(d3, b.meeting)
        b.fillOwn(d1, ben, b.firstPage(ben, d1, b.item5), OWN)
        TestDatabase.settle("book_annotation", "book_annotation_recipient", "book_annotation_op", "book_annotation_log")
        val own = measure(b, ben, "own", OWN_STATEMENTS)

        b.fillShared(d3, ana, b.firstPage(ana, d3, b.item5), d1, SHARED)
        assertThat(b.list(d1, ben).json()["shared"].list()).hasSize(SHARED)
        TestDatabase.settle("book_annotation", "book_annotation_recipient", "book_annotation_op", "book_annotation_log")
        val shared = measure(b, ben, "shared", SHARED_STATEMENTS)
        println("AnnotationVolumeIT: list of $OWN own p95 $own ms; with $SHARED shared $shared ms")
    }

    @Test
    fun `the copy with notes of a 1,500-page copy with 1,000 marks is written within 3 s and 128 MiB`() {
        val dir = Files.createDirectories(Path.of("build/book-volume"))
        val copy = dir.resolve("copies-$PAGES/copy.pdf")
        if (!Files.exists(copy)) {
            val book = dir.resolve("book-$PAGES.pdf")
            if (!Files.exists(book)) BookVolumeTest.book(dir, PAGES)
            VolumeRuns.fork(CopyVolumeRun::class.java, dir.resolve("copy-$PAGES.log"), "$book", "${dir.resolve("copies-$PAGES")}", "one")
        }
        val out = dir.resolve("annotated-$PAGES.pdf")
        try {
            val run = VolumeRuns.fork(AnnotationVolumeRun::class.java, dir.resolve("annotated-$PAGES.log"), "$copy", "$out")
            Files.writeString(dir.resolve("annotated-$PAGES.json"), run.toString())
            assertThat(run.get("marks").asInt()).isEqualTo(MARKS)
            assertThat(run.get("ms").asLong()).describedAs("written (ms): $run").isLessThan(EXPORT_BUDGET_MS)
            assertThat(run.get("liveHeapMiB").asInt()).describedAs("live heap (MiB): $run").isLessThan(HEAP_MIB)
            assertThat(run.get("bytes").asLong()).describedAs("the copy, then the notes: $run").isGreaterThan(run.get("copyBytes").asLong())
        } finally {
            Files.deleteIfExists(out)
        }
    }

    /** [b]'s list for [copy] as d1 reads it: p95 within twice the budget, in at most [bound] statements; recorded as [name]. */
    private fun measure(
        b: Brc5,
        copy: BookCopyRecord,
        name: String,
        bound: Int,
    ): Long {
        val (_, statements) = sqlRecorder.record { assertThat(b.list(d1, copy)).hasStatusOk() }
        val p95 = Latency.p95(WARM_UP, RUNS) { assertThat(b.list(d1, copy)).hasStatusOk() }
        val dir = Files.createDirectories(Path.of("build/book-volume"))
        Files.writeString(dir.resolve("annotations-$name.json"), """{"p95Ms":$p95,"statements":${statements.size}}""")
        assertThat(p95).describedAs("the $name list's p95 (ms)").isLessThan(2 * LIST_BUDGET_MS)
        assertThat(statements).describedAs("statements of the $name list").hasSizeLessThanOrEqualTo(bound)
        return p95
    }

    private companion object {
        const val OWN = 2_000
        const val SHARED = 500
        const val WARM_UP = 3
        const val RUNS = 20
        const val LIST_BUDGET_MS = 150L

        /** AnnotationApiIT's and AnnotationShareIT's bounds: the statements do not grow with the marks. */
        const val OWN_STATEMENTS = 22
        const val SHARED_STATEMENTS = 28

        const val PAGES = 1_500
        const val MARKS = 1_000
        const val EXPORT_BUDGET_MS = 3_000L
        const val HEAP_MIB = 128
    }
}
