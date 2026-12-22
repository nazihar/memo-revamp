package com.memo.book.copy

import com.memo.book.compile.markName
import com.memo.book.compile.printable
import org.apache.pdfbox.Loader
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.cos.COSStream
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.font.PDType0Font
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import java.io.ByteArrayOutputStream
import java.nio.file.Path
import java.security.MessageDigest
import java.time.LocalDate

/** Helpers for the copy's tests: page texts, the marks as the stamper prints them, and the structural checks. */
object CopyFixtures {
    private val fonts = PDDocument()
    private val regular: PDType0Font =
        CopyFixtures::class.java.getResourceAsStream("/fonts/noto-sans/NotoSans-Regular.ttf").use { PDType0Font.load(fonts, it, true) }
    private val bold: PDType0Font =
        CopyFixtures::class.java.getResourceAsStream("/fonts/noto-sans/NotoSans-Bold.ttf").use { PDType0Font.load(fonts, it, true) }

    fun marks(
        name: String,
        code: String = "7F3KQ2QD",
        revision: Int = 3,
        issued: LocalDate = LocalDate.of(2026, 12, 20),
    ) = CopyMarks(name, "BRC 3/2026", revision, issued, CopyCode.of(code))

    /** Every page's text, in content order, overlapping text kept. */
    fun texts(file: Path): List<String> =
        Loader.loadPDF(file.toFile()).use { doc ->
            val stripper = PDFTextStripper().apply { suppressDuplicateOverlappingText = false }
            (1..doc.numberOfPages).map { page ->
                stripper.startPage = page
                stripper.endPage = page
                stripper.getText(doc)
            }
        }

    /** Text without its white space: where the stripper breaks lines and spaces glyphs is not the stamper's concern. */
    fun squash(text: String): String = text.filterNot { it.isWhitespace() }

    /** What [marks] add to page [number]'s text: the header, a tag, the cover line, then the name across the page. */
    fun added(
        marks: CopyMarks,
        changes: CopyChanges,
        number: Int,
    ): String =
        listOfNotNull(
            printable(regular, marks.copy(name = markName(regular, marks.name, marks.signInName)).header),
            changes.tags[number]?.words,
            changes.coverLine?.takeIf { number == 1 }?.let { printable(bold, it) },
            markName(regular, marks.name, marks.signInName),
        ).joinToString("")

    /** Every page's text in [copy] is the [book] page's, then what [marks] and [changes] add to it; returns the copy's texts. */
    fun assertMarked(
        book: Path,
        copy: Path,
        marks: CopyMarks,
        changes: CopyChanges,
    ): List<String> {
        val before = texts(book)
        val after = texts(copy)
        assertThat(after).hasSameSizeAs(before)
        after.forEachIndexed { index, text ->
            val expected = squash(before[index]) + squash(added(marks, changes, index + 1))
            assertThat(squash(text)).describedAs("page ${index + 1}").isEqualTo(expected)
        }
        return after
    }

    /**
     * Each page of [copy] is [book]'s with the same boxes, rotation and annotations, and one content stream: `q`, the
     * book's streams each followed by a newline, `Q`, then the marks, which open no marked content or optional content.
     */
    fun assertSamePages(
        book: Path,
        copy: Path,
    ) {
        Loader.loadPDF(book.toFile()).use { original ->
            Loader.loadPDF(copy.toFile()).use { stamped ->
                assertThat(stamped.numberOfPages).isEqualTo(original.numberOfPages)
                original.pages.zip(stamped.pages).forEachIndexed { index, (before, after) -> assertSamePage(index + 1, before, after) }
            }
        }
    }

    private fun assertSamePage(
        number: Int,
        before: PDPage,
        after: PDPage,
    ) {
        val page = "page $number"
        listOf(PDPage::getMediaBox, PDPage::getCropBox, PDPage::getBleedBox, PDPage::getTrimBox, PDPage::getArtBox).forEach { box ->
            assertThat(box(after).cosArray.toFloatArray()).describedAs(page).isEqualTo(box(before).cosArray.toFloatArray())
        }
        assertThat(after.rotation).describedAs(page).isEqualTo(before.rotation)
        assertThat(
            after.annotations.map {
                it.subtype to
                    it.rectangle.cosArray
                        .toFloatArray()
                        .toList()
            },
        ).describedAs(page)
            .isEqualTo(
                before.annotations.map {
                    it.subtype to
                        it.rectangle.cosArray
                            .toFloatArray()
                            .toList()
                },
            )
        assertThat(
            after.cosObject.getDictionaryObject(COSName.CONTENTS),
        ).describedAs("$page: one stream").isInstanceOf(COSStream::class.java)
        val inner = ByteArrayOutputStream()
        inner.write("q\n".toByteArray())
        before.contentStreams.forEach { stream ->
            stream.createInputStream().use { it.transferTo(inner) }
            inner.write('\n'.code)
        }
        inner.write("Q\n".toByteArray())
        val content = after.contents.use { it.readAllBytes() }
        val prefix = inner.toByteArray()
        assertThat(content.copyOfRange(0, minOf(prefix.size, content.size))).describedAs("$page: the book's content").isEqualTo(prefix)
        val marks = String(content, prefix.size, content.size - prefix.size, Charsets.ISO_8859_1)
        assertThat(marks).describedAs("$page: the marks").doesNotContain("BDC", "BMC", "/OC", "/Artifact").contains("BT", "ET")
    }

    fun sha256(text: String): ByteArray = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
}
