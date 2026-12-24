package com.memo.book.compile

import org.apache.pdfbox.Loader
import org.apache.pdfbox.cos.COSArray
import org.apache.pdfbox.cos.COSDictionary
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.pdfwriter.compress.CompressParameters
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDDocumentInformation
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException
import org.apache.pdfbox.pdmodel.fixup.processor.AcroFormDefaultsProcessor
import org.apache.pdfbox.pdmodel.interactive.action.PDActionGoTo
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotation
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDNamedDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageFitWidthDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDDocumentOutline
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineNode
import org.apache.pdfbox.pdmodel.interactive.form.PDAcroForm
import org.slf4j.LoggerFactory
import java.io.IOException
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import java.util.IdentityHashMap

/** A paper ready for books: its sanitised file and pages, or why an "Unavailable" page stands in for it. */
sealed interface PreparedPaper {
    data class Ready(
        val file: Path,
        val pages: Int,
    ) : PreparedPaper

    data class Unavailable(
        val reason: UnavailableReason,
    ) : PreparedPaper
}

/** Why a paper could not be included; the book then shows "could not be included" and counts it. */
enum class UnavailableReason {
    /** No PDF to include: the rendition FAILED, was NOT_POSSIBLE, or was not ready in time. */
    MISSING,

    /** The file is encrypted. */
    ENCRYPTED,

    /** The file cannot be read (truncated, malformed, no pages, object numbers far past its objects). */
    UNREADABLE,

    /** The file's page count differs from the plan's: it is not the version that was planned. */
    PAGES_DIFFER,

    /** Opening and sanitising took longer than the paper's time limit. */
    TIME_LIMIT,

    /** The paper's form could not be flattened: flattening failed, or it has more fields than the limit. */
    FORM,
}

/** The paper's form could not be drawn into its pages. */
private class FormNotFlattened(
    cause: Throwable? = null,
) : RuntimeException("form not flattened", cause)

/**
 * Makes a paper safe to bind into a book (design §3.3, threat model T1), once per file version and run: form fields are
 * first drawn into their pages from their appearance streams, so a filled-in form keeps its values; then the catalog keeps
 * only its pages and a rebuilt outline (no OpenAction, AA, JavaScript, embedded files, forms or XFA); pages keep only the
 * keys that draw them; annotations keep links to http, https or mailto, links within the paper (named destinations
 * resolved), and markup; every other annotation and action goes. The paper's own bookmarks are rebuilt from their titles
 * and pages alone, within [BookLimits.outlineDepth] and [BookLimits.outlinePerPaper]. The result is written to a spool
 * file, read again by each book that holds it. Encrypted, unreadable or over-time papers, and forms that cannot be
 * flattened, become [PreparedPaper.Unavailable].
 */
class PaperSanitiser(
    private val limits: BookLimits = BookLimits(),
    private val ticker: () -> Long = System::nanoTime,
) {
    private val log = LoggerFactory.getLogger(PaperSanitiser::class.java)

    /** [source] sanitised into [target]; [expectedPages] is the plan's count (0 when unknown). */
    @Suppress("TooGenericExceptionCaught")
    fun prepare(
        source: Path,
        target: Path,
        expectedPages: Int,
    ): PreparedPaper {
        val deadline = Deadline(limits.paperTime, ticker)
        val outcome =
            try {
                Loader.loadPDF(source.toFile(), Scratch.beside(target)).use { doc ->
                    check(doc, expectedPages) ?: sanitise(doc, target, deadline)
                }
            } catch (_: InvalidPasswordException) {
                PreparedPaper.Unavailable(UnavailableReason.ENCRYPTED)
            } catch (_: BookLimitExceeded) {
                PreparedPaper.Unavailable(UnavailableReason.TIME_LIMIT)
            } catch (_: FormNotFlattened) {
                PreparedPaper.Unavailable(UnavailableReason.FORM)
            } catch (_: IOException) {
                PreparedPaper.Unavailable(UnavailableReason.UNREADABLE)
            } catch (_: RuntimeException) {
                // A hostile or broken file can make the parser fail in any way: it is unreadable, not a failed book.
                PreparedPaper.Unavailable(UnavailableReason.UNREADABLE)
            } catch (_: StackOverflowError) {
                // A page tree or object nested past the stack (review M5): unreadable, not a dead worker.
                PreparedPaper.Unavailable(UnavailableReason.UNREADABLE)
            }
        if (outcome is PreparedPaper.Unavailable) Files.deleteIfExists(target)
        return outcome
    }

    private fun check(
        doc: PDDocument,
        expectedPages: Int,
    ): PreparedPaper.Unavailable? =
        when {
            doc.isEncrypted -> {
                PreparedPaper.Unavailable(UnavailableReason.ENCRYPTED)
            }

            // Before anything is written: the number of the file's last object costs memory, however small the file.
            doc.document.highestXRefObjectNumber - doc.document.xrefTable.size > limits.unusedNumbers -> {
                PreparedPaper.Unavailable(UnavailableReason.UNREADABLE)
            }

            doc.numberOfPages < 1 -> {
                PreparedPaper.Unavailable(UnavailableReason.UNREADABLE)
            }

            expectedPages > 0 && doc.numberOfPages != expectedPages -> {
                PreparedPaper.Unavailable(UnavailableReason.PAGES_DIFFER)
            }

            else -> {
                null
            }
        }

    private fun sanitise(
        doc: PDDocument,
        target: Path,
        deadline: Deadline,
    ): PreparedPaper {
        flatten(doc, deadline)
        // Named destinations are resolved (outline, then links) before the catalog loses its name trees.
        val targets = PageTargets(doc)
        val outline = runCatching { OutlineRebuild(targets, limits).from(doc.documentCatalog.documentOutline) }.getOrNull()
        doc.pages.forEach { page ->
            deadline.check()
            page(page, targets)
        }
        catalog(doc.documentCatalog.cosObject)
        doc.documentCatalog.documentOutline = outline
        doc.documentInformation = PDDocumentInformation()
        deadline.check()
        doc.save(target.toFile(), CompressParameters.NO_COMPRESSION)
        return PreparedPaper.Ready(target, doc.numberOfPages)
    }

    /**
     * Draws the form's fields into their pages from their appearance streams (PDFBox's flatten), so the values filled in
     * stay; the widgets go with the form, and the rest of the sanitiser drops whatever is left of it. Appearances are
     * generated first when the form asks for it (`NeedAppearances`); if that fails, the appearances the file carries are
     * drawn. A dynamic XFA form has no fields to draw. Throws [FormNotFlattened] when flattening fails or the form has more
     * than [BookLimits.formFields] fields.
     */
    @Suppress("TooGenericExceptionCaught", "ThrowsCount")
    private fun flatten(
        doc: PDDocument,
        deadline: Deadline,
    ) {
        if (!doc.documentCatalog.cosObject.containsKey(COSName.ACRO_FORM)) return
        try {
            // No fix-up: it would build fields from orphan widgets and load fonts before the limit is checked.
            doc.documentCatalog
                .getAcroForm(null)
                ?.takeUnless { it.xfaIsDynamic() }
                ?.let { draw(doc, it, deadline) }
        } catch (e: BookLimitExceeded) {
            throw e
        } catch (e: FormNotFlattened) {
            throw e
        } catch (e: IOException) {
            throw FormNotFlattened(e)
        } catch (e: RuntimeException) {
            throw FormNotFlattened(e)
        }
        deadline.check()
    }

    /** [form]'s fields drawn into their pages, when there are no more than [BookLimits.formFields] of them. */
    private fun draw(
        doc: PDDocument,
        form: PDAcroForm,
        deadline: Deadline,
    ) {
        val fields =
            form.fieldTree
                .asSequence()
                .take(limits.formFields + 1)
                .toList()
        if (fields.size > limits.formFields) throw FormNotFlattened()
        if (fields.isEmpty()) return
        if (form.needAppearances) {
            runCatching {
                AcroFormDefaultsProcessor(doc).process()
                form.refreshAppearances(fields)
            }
        }
        deadline.check()
        form.flatten(fields, false)
    }

    /**
     * Only the page tree stays (the outline is set again by the caller), and the paper's layers made inert
     * ([OptionalContent.clean]), so what the paper hides by default stays hidden in the book.
     */
    private fun catalog(catalog: COSDictionary) {
        val layers = runCatching { OptionalContent.clean(catalog) }.getOrNull()
        catalog
            .keySet()
            .toList()
            .filter { it !in CATALOG_KEYS }
            .forEach(catalog::removeItem)
        if (layers != null) catalog.setItem(COSName.OCPROPERTIES, layers)
    }

    private fun page(
        page: PDPage,
        targets: PageTargets,
    ) {
        val dictionary = page.cosObject
        dictionary
            .keySet()
            .toList()
            .filter { it !in PAGE_KEYS }
            .forEach(dictionary::removeItem)
        val all = dictionary.getCOSArray(COSName.ANNOTS)
        if (all == null) {
            dictionary.removeItem(COSName.ANNOTS)
            return
        }
        // Only the first [BookLimits.annotationsPerPage] are looked at: a page with millions is not read whole (review M5).
        val looked = minOf(all.size(), limits.annotationsPerPage)
        if (all.size() > looked) log.info("A paper page's annotations past the first {} were dropped: {}", looked, all.size() - looked)
        val kept =
            (0 until looked)
                .asSequence()
                .mapNotNull { all.getObject(it) as? COSDictionary }
                .mapNotNull { runCatching { PDAnnotation.createAnnotation(it) }.getOrNull() }
                .filter { keep(it, targets) }
                .toList()
        if (kept.isEmpty()) dictionary.removeItem(COSName.ANNOTS) else page.annotations = kept
    }

    /** Links to the web or mail, or within the paper; markup. Kept ones lose their actions and links to other objects. */
    private fun keep(
        annotation: PDAnnotation,
        targets: PageTargets,
    ): Boolean {
        val dictionary = annotation.cosObject
        val kept =
            when {
                annotation is PDAnnotationLink -> link(annotation, targets)
                annotation.subtype in MARKUP -> true.also { dictionary.removeItem(COSName.A) }
                else -> false
            }
        if (kept) DROPPED_ANNOTATION_KEYS.forEach(dictionary::removeItem)
        return kept
    }

    /** Rewrites a kept link to a fresh URI action or an explicit page destination; false to drop it. */
    private fun link(
        link: PDAnnotationLink,
        targets: PageTargets,
    ): Boolean {
        val dictionary = link.cosObject
        val action = if (dictionary.containsKey(COSName.A)) link.action else null
        // An action PDFBox does not know (null above) is never kept.
        val known = action != null || !dictionary.containsKey(COSName.A)
        val uri = (action as? PDActionURI)?.uri?.takeIf(::safe)
        val page =
            if (known && (action == null || action is PDActionGoTo)) {
                targets.page(runCatching { action?.destination ?: link.destination }.getOrNull())
            } else {
                null
            }
        when {
            uri != null -> {
                dictionary.removeItem(COSName.DEST)
                link.action = PDActionURI().apply { this.uri = uri }
            }

            page != null -> {
                dictionary.removeItem(COSName.A)
                link.destination = PDPageFitWidthDestination().apply { this.page = page }
            }
        }
        return uri != null || page != null
    }

    private fun safe(uri: String): Boolean = runCatching { URI(uri.trim()).scheme?.lowercase() in SCHEMES }.getOrDefault(false)

    private companion object {
        val SCHEMES = setOf("http", "https", "mailto")
        val CATALOG_KEYS: Set<COSName> = setOf(COSName.TYPE, COSName.PAGES, COSName.VERSION, COSName.LANG)
        val PAGE_KEYS: Set<COSName> =
            setOf(
                COSName.TYPE,
                COSName.PARENT,
                COSName.RESOURCES,
                COSName.MEDIA_BOX,
                COSName.CROP_BOX,
                COSName.BLEED_BOX,
                COSName.TRIM_BOX,
                COSName.ART_BOX,
                COSName.ROTATE,
                COSName.CONTENTS,
                COSName.ANNOTS,
                COSName.GROUP,
                COSName.getPDFName("UserUnit"),
            )

        /** Markup annotations that only draw (no attachments, sounds or media). */
        val MARKUP: Set<String> =
            setOf(
                "Text",
                "FreeText",
                "Line",
                "Square",
                "Circle",
                "Polygon",
                "PolyLine",
                "Highlight",
                "Underline",
                "Squiggly",
                "StrikeOut",
                "Stamp",
                "Caret",
                "Ink",
            )

        /** Actions, links to the source page and structure, and popups (which are not kept). */
        val DROPPED_ANNOTATION_KEYS: List<COSName> =
            listOf(
                COSName.AA,
                COSName.P,
                COSName.POPUP,
                COSName.getPDFName("IRT"),
                COSName.STRUCT_PARENT,
                COSName.getPDFName("PA"),
            )
    }
}

/** The paper's pages by their dictionaries, and destinations (explicit or named) resolved to one of them. */
internal class PageTargets(
    private val doc: PDDocument,
) {
    private val pages = IdentityHashMap<COSDictionary, PDPage>().apply { doc.pages.forEach { put(it.cosObject, it) } }
    private val list = doc.pages.toList()

    fun page(destination: PDDestination?): PDPage? {
        val explicit =
            when (destination) {
                is PDPageDestination -> destination
                is PDNamedDestination -> runCatching { doc.documentCatalog.findNamedDestinationPage(destination) }.getOrNull()
                else -> null
            }
        val target = explicit?.page
        return when {
            explicit == null -> null
            target != null -> pages[target.cosObject]
            else -> list.getOrNull(explicit.pageNumber)
        }
    }
}

/**
 * The paper's own bookmarks rebuilt from titles and pages only: an item that resolves to no page of the paper takes its
 * first kept child's page, or goes. Cycles and depth are bounded by the walk itself.
 */
private class OutlineRebuild(
    private val targets: PageTargets,
    private val limits: BookLimits,
) {
    private var count = 0
    private val seen = IdentityHashMap<COSDictionary, Boolean>()

    fun from(outline: PDDocumentOutline?): PDDocumentOutline? {
        val rebuilt = PDDocumentOutline()
        outline?.let { children(it, rebuilt, 1) }
        return rebuilt.takeIf { it.hasChildren() }
    }

    private fun children(
        source: PDOutlineNode,
        target: PDOutlineNode,
        depth: Int,
    ) {
        var item: PDOutlineItem? = source.firstChild
        while (item != null && count < limits.outlinePerPaper && seen.put(item.cosObject, true) == null) {
            copy(item, depth)?.let(target::addLast)
            item = item.nextSibling
        }
    }

    private fun copy(
        source: PDOutlineItem,
        depth: Int,
    ): PDOutlineItem? {
        count++
        val copy = PDOutlineItem().apply { title = clean(source.title) }
        if (depth < limits.outlineDepth) children(source, copy, depth + 1)
        val destination =
            runCatching { source.destination ?: (source.action as? PDActionGoTo)?.destination }.getOrNull()
        val page =
            targets.page(destination)
                ?: (copy.firstChild?.destination as? PDPageDestination)?.page
                ?: return null
        copy.destination = PDPageFitWidthDestination().apply { this.page = page }
        return copy
    }

    private fun clean(title: String?): String =
        title
            .orEmpty()
            .filterNot { Character.isISOControl(it) }
            .take(TITLE_CHARS)
            .ifBlank { BookWords.UNTITLED }

    private companion object {
        const val TITLE_CHARS = 200
    }
}
