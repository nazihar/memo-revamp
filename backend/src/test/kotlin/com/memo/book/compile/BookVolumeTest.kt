package com.memo.book.compile

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.condition.EnabledIfSystemProperty
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit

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
        val papers = dir.resolve("papers-$pages")
        if (!Files.isDirectory(papers)) PaperVolume.generate(papers, pages)
        val result = fork(papers, dir.resolve("book-$pages.pdf"), dir.resolve("book-$pages.jsonl"), dir.resolve("book-$pages.log"))
        Files.writeString(dir.resolve("book-$pages.json"), result.toString())
        val compileMs = result.get("sanitiseMs").asLong() + result.get("assembleMs").asLong() + result.get("textMs").asLong()
        assertThat(result.get("pages").asInt()).isGreaterThan(pages)
        assertThat(compileMs).describedAs("sanitise, assemble and text (ms): $result").isLessThan(budgetMs)
        assertThat(result.get("liveHeapMiB").asInt()).describedAs("live heap (MiB): $result").isLessThan(HEAP_MIB)
    }

    /** Runs [BookVolumeRun] in a JVM of its own; the classpath goes in an argument file (Windows limits command lines). */
    private fun fork(
        papers: Path,
        out: Path,
        text: Path,
        log: Path,
    ): tools.jackson.databind.JsonNode {
        val args = Files.createTempFile("book-volume-", ".args")
        try {
            Files.writeString(args, "-cp \"${System.getProperty("java.class.path").replace("\\", "/")}\"")
            val java = Path.of(System.getProperty("java.home"), "bin", "java").toString()
            val process =
                ProcessBuilder(java, "-Xmx384m", "@$args", BookVolumeRun::class.java.name, "$papers", "$out", "$text")
                    .redirectErrorStream(true)
                    .redirectOutput(log.toFile())
                    .start()
            check(process.waitFor(TIMEOUT_MINUTES, TimeUnit.MINUTES)) { "the volume run did not finish" }
            val output = Files.readAllLines(log)
            check(process.exitValue() == 0) { output.takeLast(LOG_LINES).joinToString("\n") }
            return JsonMapper.builder().build().readTree(output.last { it.startsWith("RESULT ") }.removePrefix("RESULT "))
        } finally {
            Files.deleteIfExists(args)
        }
    }

    private companion object {
        const val HEAP_MIB = 256
        const val TIMEOUT_MINUTES = 10L
        const val LOG_LINES = 40
    }
}
