package com.memo.book.compile

import org.apache.pdfbox.cos.COSDictionary
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PageMode
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageFitWidthDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDDocumentOutline
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineNode

/**
 * The book's bookmarks (design §3.2): Cover, Contents, then each section, its items, and each item's papers, with a
 * paper's own bookmarks (already rebuilt by [PaperSanitiser]) nested under it and pointed at the book's copies of its
 * pages. The viewer opens with the outline shown.
 */
internal class BookOutline(
    private val book: PDDocument,
) {
    private val root = PDDocumentOutline()

    fun top(
        title: String,
        page: PDPage,
    ): PDOutlineItem = add(root, title, page)

    fun add(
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

    /** [paper]'s own bookmarks under [parent]; [copies] maps the paper's pages to the book's. */
    fun nest(
        parent: PDOutlineItem,
        paper: PDDocument,
        copies: Map<COSDictionary, PDPage>,
    ) {
        paper.documentCatalog.documentOutline?.let { copy(it, parent, copies) }
    }

    fun install() {
        root.openNode()
        book.documentCatalog.documentOutline = root
        book.documentCatalog.pageMode = PageMode.USE_OUTLINES
    }

    private fun copy(
        source: PDOutlineNode,
        target: PDOutlineNode,
        copies: Map<COSDictionary, PDPage>,
    ) {
        source.children().forEach { item ->
            val page = (item.destination as? PDPageDestination)?.page?.let { copies[it.cosObject] } ?: return@forEach
            copy(item, add(target, item.title, page), copies)
        }
    }
}
