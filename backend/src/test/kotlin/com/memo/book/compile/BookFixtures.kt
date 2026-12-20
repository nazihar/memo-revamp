package com.memo.book.compile

import com.memo.memo.internal.rendition.PdfBoxPageRenderer
import com.memo.memo.internal.rendition.ReportPagesRenderer
import org.apache.pdfbox.cos.COSArray
import org.apache.pdfbox.cos.COSDictionary
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.cos.COSObject
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageFitWidthDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDDocumentOutline
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineNode
import java.nio.file.Path
import java.time.Instant
import java.util.IdentityHashMap
import java.util.UUID

/** Test papers, plans and a COS walk for the book's tests (no database, no Spring). */
object BookFixtures {
    val assembler = BookAssembler(ReportPagesRenderer(PdfBoxPageRenderer()))

    val cover =
        BookCover(
            committee = "Board Risk Committee",
            label = "BRC 3/2026",
            startsAt = Instant.parse("2026-03-03T04:00:00Z"),
            endsAt = Instant.parse("2026-03-03T06:00:00Z"),
            zone = "Asia/Dhaka",
            mode = "In person",
            place = "Board room, level 12",
            classification = "Restricted",
        )

    /** A paper of [pages] pages, each with "[marker] page n" on it; with [outline], bookmarks three levels deep. */
    fun paper(
        file: Path,
        pages: Int,
        marker: String,
        outline: Boolean = false,
    ): Path {
        PDDocument().use { doc ->
            val font = PDType1Font(Standard14Fonts.FontName.HELVETICA)
            repeat(pages) { index ->
                val page = PDPage(PDRectangle.A4)
                doc.addPage(page)
                PDPageContentStream(doc, page).use { cs ->
                    cs.beginText()
                    cs.setFont(font, TEXT_SIZE)
                    cs.newLineAtOffset(MARGIN, TOP)
                    cs.showText("$marker page ${index + 1}")
                    cs.endText()
                }
            }
            if (outline) doc.documentCatalog.documentOutline = deepOutline(doc)
            doc.save(file.toFile())
        }
        return file
    }

    /** "Part 1" > "Chapter 1.1" > "Detail 1.1.1": the third level is beyond a book's depth. */
    private fun deepOutline(doc: PDDocument): PDDocumentOutline {
        val outline = PDDocumentOutline()
        val part = bookmark(outline, "Part 1", doc.getPage(0))
        val chapter = bookmark(part, "Chapter 1.1", doc.getPage(doc.numberOfPages - 1))
        bookmark(chapter, "Detail 1.1.1", doc.getPage(0))
        return outline
    }

    fun bookmark(
        parent: PDOutlineNode,
        title: String,
        page: PDPage,
    ): PDOutlineItem {
        val item = PDOutlineItem()
        item.title = title
        item.destination = PDPageFitWidthDestination().apply { this.page = page }
        parent.addLast(item)
        return item
    }

    fun id(n: Int): UUID = UUID.fromString("00000000-0000-7000-8000-%012d".format(n))

    /** Every name (keys, values and subtypes) reachable from the trailer of [doc]. */
    fun names(doc: PDDocument): Set<String> {
        val names = HashSet<String>()
        val seen = IdentityHashMap<Any, Boolean>()
        val stack = ArrayDeque<Any>()
        stack.addLast(doc.document.trailer)
        while (stack.isNotEmpty()) {
            val node = stack.removeLast().let { if (it is COSObject) it.`object` else it }
            if (node == null || seen.put(node, true) != null) continue
            when (node) {
                is COSName -> {
                    names += node.name
                }

                is COSDictionary -> {
                    node.entrySet().forEach { (key, value) ->
                        names += key.name
                        stack.addLast(value)
                    }
                }

                is COSArray -> {
                    node.forEach { stack.addLast(it) }
                }
            }
        }
        return names
    }

    private const val TEXT_SIZE = 14f
    private const val MARGIN = 72f
    private const val TOP = 700f
}
