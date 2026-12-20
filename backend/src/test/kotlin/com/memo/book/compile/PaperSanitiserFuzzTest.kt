package com.memo.book.compile

import com.code_intelligence.jazzer.api.FuzzedDataProvider
import com.code_intelligence.jazzer.junit.FuzzTest
import org.apache.pdfbox.Loader
import java.nio.file.Files

/**
 * Fuzz target for the book's sanitiser (E01 T1, threat model T1 and D1: PDFBox parses papers in the backend JVM). In the
 * PR stage it replays its stored inputs; the nightly stage fuzzes it for a few minutes (`JAZZER_FUZZ=1`). It fails when
 * an exception leaves the sanitiser (every bad file must end as "could not be included"), or when a paper it calls
 * ready does not open again with the pages it reported.
 */
class PaperSanitiserFuzzTest {
    @FuzzTest(maxDuration = "5m")
    fun sanitise(data: FuzzedDataProvider) {
        val dir = Files.createTempDirectory("sanitise-fuzz-")
        try {
            val source = Files.write(dir.resolve("in.pdf"), data.consumeRemainingAsBytes())
            val prepared = PaperSanitiser().prepare(source, dir.resolve("out.pdf"), 0)
            if (prepared is PreparedPaper.Ready) {
                Loader.loadPDF(prepared.file.toFile()).use { check(it.numberOfPages == prepared.pages) }
            }
        } finally {
            dir.toFile().deleteRecursively()
        }
    }
}
