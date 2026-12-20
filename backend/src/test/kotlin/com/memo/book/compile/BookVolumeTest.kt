package com.memo.book.compile

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.condition.EnabledIfSystemProperty
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import tools.jackson.databind.JsonNode
import java.nio.file.Files
import java.nio.file.Path

/**
 * The volume check of E01 T1 (overview risk R1), nightly only: `-PbookVolume=true`. Generated papers of 500 and 1,500
 * pages are sanitised, assembled and their text extracted in a JVM of its own with `-Xmx384m` ([BookVolumeRun]): under
 * 15 s and 45 s, with a live heap under 256 MiB. The books stay in `build/book-volume/` for the PDF.js check
 * (`perf/book/first-page.mjs`: page 1 within 8 range requests and 1 MB).
 */
@Tag("volume")
@EnabledIfSystemProperty(named = "memo.test.book-volume", matches = "true")
class BookVolumeTest {
    @ParameterizedTest
    @CsvSource("500, 15000", "1500, 45000")
    fun `a book of N pages compiles within its time and heap`(
        pages: Int,
        budgetMs: Long,
    ) {
        val dir = Files.createDirectories(Path.of("build/book-volume"))
        val result = book(dir, pages)
        Files.writeString(dir.resolve("book-$pages.json"), result.toString())
        val compileMs = result.get("sanitiseMs").asLong() + result.get("assembleMs").asLong() + result.get("textMs").asLong()
        assertThat(result.get("pages").asInt()).isGreaterThan(pages)
        assertThat(compileMs).describedAs("sanitise, assemble and text (ms): $result").isLessThan(budgetMs)
        assertThat(result.get("liveHeapMiB").asInt()).describedAs("live heap (MiB): $result").isLessThan(HEAP_MIB)
    }

    companion object {
        private const val HEAP_MIB = 256

        /** Compiles the generated papers of [pages] pages into `book-{pages}.pdf` in [dir] ([BookVolumeRun]); returns its result. */
        fun book(
            dir: Path,
            pages: Int,
        ): JsonNode {
            val papers = dir.resolve("papers-$pages")
            if (!Files.isDirectory(papers)) PaperVolume.generate(papers, pages)
            val out = dir.resolve("book-$pages")
            return VolumeRuns.fork(BookVolumeRun::class.java, Path.of("$out.log"), "$papers", "$out.pdf", "$out.jsonl")
        }
    }
}
