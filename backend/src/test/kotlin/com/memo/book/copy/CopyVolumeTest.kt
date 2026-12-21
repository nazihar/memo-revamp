package com.memo.book.copy

import com.memo.book.compile.BookVolumeTest
import com.memo.book.compile.VolumeRuns
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfSystemProperty
import java.nio.file.Files
import java.nio.file.Path

/**
 * The copies' volume check of E02 T1 (overview risk R2), nightly only: `-PbookVolume=true`, after `BookVolumeTest` (whose
 * 1,500-page book it stamps, or compiles it first). In a JVM of its own with `-Xmx384m` ([CopyVolumeRun]): one copy
 * within 15 s with a live heap under 128 MiB, and its size within 1.1 × the book; then 15 copies two at a time, recorded.
 * The results go to `build/book-volume/copy-1500.json` and `copies-1500.json`.
 */
@Tag("volume")
@EnabledIfSystemProperty(named = "memo.test.book-volume", matches = "true")
class CopyVolumeTest {
    @Test
    fun `one copy of a 1,500-page book is stamped within 15 s and 128 MiB, and 15 copies two at a time are recorded`() {
        val dir = Files.createDirectories(Path.of("build/book-volume"))
        val book = dir.resolve("book-$PAGES.pdf")
        if (!Files.exists(book)) BookVolumeTest.book(dir, PAGES)
        val out = dir.resolve("copies-$PAGES")

        val one = VolumeRuns.fork(CopyVolumeRun::class.java, dir.resolve("copy-$PAGES.log"), "$book", "$out", "one")
        Files.writeString(dir.resolve("copy-$PAGES.json"), one.toString())
        assertThat(one.get("pages").asInt()).isGreaterThan(PAGES)
        assertThat(one.get("ms").asLong()).describedAs("one copy (ms): $one").isLessThan(BUDGET_MS)
        assertThat(one.get("liveHeapMiB").asInt()).describedAs("live heap (MiB): $one").isLessThan(HEAP_MIB)
        assertThat(one.get("copyBytes").asLong()).describedAs("size: $one").isLessThan(one.get("bookBytes").asLong() * 11 / 10)

        val fifteen = VolumeRuns.fork(CopyVolumeRun::class.java, dir.resolve("copies-$PAGES.log"), "$book", "$out", "fifteen")
        Files.writeString(dir.resolve("copies-$PAGES.json"), fifteen.toString())
        assertThat(fifteen.get("copies").asInt()).isEqualTo(15)
    }

    private companion object {
        const val PAGES = 1_500
        const val BUDGET_MS = 15_000L
        const val HEAP_MIB = 128
    }
}
