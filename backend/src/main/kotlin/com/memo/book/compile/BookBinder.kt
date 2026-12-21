package com.memo.book.compile

import org.apache.pdfbox.Loader
import org.apache.pdfbox.cos.COSDictionary
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.io.IOUtils
import org.apache.pdfbox.pdfwriter.compress.CompressParameters
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDDocumentInformation
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.common.PDPageLabelRange
import org.apache.pdfbox.pdmodel.common.PDPageLabels
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageFitWidthDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem
import java.nio.file.Path
import java.util.IdentityHashMap

/**
 * Binds the parts into one file: imports each part's pages (a paper's links pointed at the book's copies of its pages),
 * builds the outline as it goes, stamps every page, sets page labels and the title, and saves with object streams.
 */
internal class BookBinder(
    private val label: String,
    private val deadline: Deadline,
    private val progress: (Int) -> Unit,
) {
    private var bound = 0
    private var section: PDOutlineItem? = null
    private var item: Pair<PlanLine, PDOutlineItem>? = null

    fun bind(
        parts: List<Part>,
        out: Path,
    ): AssembledBook {
        // Imported pages read their sources' streams until the book is saved, so the sources stay open until then.
        val sources = mutableListOf<PDDocument>()
        try {
            PDDocument(IOUtils.createTempFileOnlyStreamCache()).use { book ->
                val outline = BookOutline(book)
                val entries =
                    parts.mapIndexed { position, part ->
                        val source = Loader.loadPDF(part.file.toFile(), IOUtils.createTempFileOnlyStreamCache())
                        sources += source
                        val first = book.numberOfPages
                        val copies = import(book, source)
                        bookmark(outline, part, book.getPage(first), source, copies)
                        deadline.check()
                        entry(position, part, first + 1, book.numberOfPages - first)
                    }
                progress(book.numberOfPages)
                stamp(book)
                finish(book, outline)
                book.save(out.toFile(), CompressParameters.DEFAULT_COMPRESSION)
                return AssembledBook(book.numberOfPages, entries, parts.count { it.kind == BookEntryKind.UNAVAILABLE })
            }
        } finally {
            sources.forEach(PDDocument::close)
        }
    }

    /** The source's pages appended to [book]; returns the source's pages mapped to their copies. */
    private fun import(
        book: PDDocument,
        source: PDDocument,
    ): Map<COSDictionary, PDPage> {
        val copies = IdentityHashMap<COSDictionary, PDPage>()
        source.pages.forEach { page ->
            val copy = book.importPage(page)
            copy.resources = page.resources
            copies[page.cosObject] = copy
            if (++bound % PROGRESS_STEP == 0) progress(bound)
        }
        copies.values.forEach { relink(it, copies) }
        return copies
    }

    /** Links within the paper now point at the book's copy of their page; a link to anything else goes. */
    private fun relink(
        page: PDPage,
        copies: Map<COSDictionary, PDPage>,
    ) {
        if (!page.cosObject.containsKey(COSName.ANNOTS)) return
        page.annotations =
            page.annotations.filter { annotation ->
                val link = annotation as? PDAnnotationLink ?: return@filter true
                if (link.action is PDActionURI) return@filter true
                val target = (link.destination as? PDPageDestination)?.page?.let { copies[it.cosObject] } ?: return@filter false
                link.destination = PDPageFitWidthDestination().apply { this.page = target }
                true
            }
    }

    private fun bookmark(
        outline: BookOutline,
        part: Part,
        first: PDPage,
        source: PDDocument,
        copies: Map<COSDictionary, PDPage>,
    ) {
        when (part.kind) {
            BookEntryKind.COVER -> {
                outline.top(BookWords.COVER, first)
            }

            BookEntryKind.CONTENTS -> {
                outline.top(BookWords.CONTENTS, first)
            }

            BookEntryKind.SECTION -> {
                section = outline.top(requireNotNull(part.section).title, first)
                item = null
            }

            BookEntryKind.PLACEHOLDER -> {
                val line = requireNotNull(part.line as? PlanPlaceholder)
                outline.add(requireNotNull(section), BookWords.line(line.number, line.title ?: BookWords.RESTRICTED_ITEM), first)
            }

            BookEntryKind.PAPER, BookEntryKind.UNAVAILABLE -> {
                val paper = outline.add(itemOf(outline, part, first), requireNotNull(part.paper).title, first)
                if (part.kind == BookEntryKind.PAPER) outline.nest(paper, source, copies)
            }
        }
    }

    /** The item's bookmark, made at its first paper. */
    private fun itemOf(
        outline: BookOutline,
        part: Part,
        first: PDPage,
    ): PDOutlineItem {
        val line = requireNotNull(part.line as? PlanItem)
        item?.takeIf { it.first === line }?.let { return it.second }
        return outline.add(requireNotNull(section), BookWords.line(line.number, line.title), first).also { item = line to it }
    }

    private fun stamp(book: PDDocument) {
        val stamper = PageStamper(book, label)
        val pages = book.numberOfPages
        book.pages.forEachIndexed { index, page ->
            stamper.stamp(page, index + 1, pages)
            if (index % PROGRESS_STEP == 0) deadline.check()
        }
    }

    private fun finish(
        book: PDDocument,
        outline: BookOutline,
    ) {
        outline.install()
        book.documentCatalog.pageLabels =
            PDPageLabels(book).apply { setLabelItem(0, PDPageLabelRange().apply { style = PDPageLabelRange.STYLE_DECIMAL }) }
        book.documentInformation = PDDocumentInformation().apply { title = label }
    }

    private fun entry(
        position: Int,
        part: Part,
        firstPage: Int,
        pages: Int,
    ) = BookEntry(
        position = position,
        kind = part.kind,
        sectionId = part.section?.sectionId,
        itemId = part.line?.itemId,
        paperId = part.paper?.paperId,
        fileVersionId = part.paper?.fileVersionId,
        firstPage = firstPage,
        pages = pages,
    )

    private companion object {
        const val PROGRESS_STEP = 100
    }
}
