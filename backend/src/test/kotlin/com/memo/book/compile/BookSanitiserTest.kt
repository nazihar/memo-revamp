package com.memo.book.compile

import com.memo.book.compile.BookFixtures.assembler
import com.memo.book.compile.BookFixtures.bookmark
import com.memo.book.compile.BookFixtures.cover
import com.memo.book.compile.BookFixtures.id
import com.memo.book.compile.BookFixtures.names
import com.memo.book.compile.BookFixtures.paper
import org.apache.pdfbox.Loader
import org.apache.pdfbox.cos.COSArray
import org.apache.pdfbox.cos.COSDictionary
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.cos.COSString
import org.apache.pdfbox.pdmodel.PDDestinationNameTreeNode
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDDocumentNameDictionary
import org.apache.pdfbox.pdmodel.PDEmbeddedFilesNameTreeNode
import org.apache.pdfbox.pdmodel.PDJavascriptNameTreeNode
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.PDResources
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.common.filespecification.PDComplexFileSpecification
import org.apache.pdfbox.pdmodel.common.filespecification.PDEmbeddedFile
import org.apache.pdfbox.pdmodel.common.filespecification.PDSimpleFileSpecification
import org.apache.pdfbox.pdmodel.encryption.AccessPermission
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.apache.pdfbox.pdmodel.interactive.action.PDAction
import org.apache.pdfbox.pdmodel.interactive.action.PDActionJavaScript
import org.apache.pdfbox.pdmodel.interactive.action.PDActionLaunch
import org.apache.pdfbox.pdmodel.interactive.action.PDActionRemoteGoTo
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotation
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationFileAttachment
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationSquare
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDNamedDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageFitDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDDocumentOutline
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineNode
import org.apache.pdfbox.pdmodel.interactive.form.PDAcroForm
import org.apache.pdfbox.pdmodel.interactive.form.PDTextField
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.ByteArrayInputStream
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration

/**
 * The sanitiser over a hostile corpus (E01 T1, threat model T1 and D1): scripts, open actions, launch and remote links,
 * forms with XFA, attachments, rich media, unsafe URIs, encrypted, truncated and non-PDF files, a deep and cyclic outline,
 * and 10⁵ annotations on one page. What is kept: page content, http(s) and mailto links (with fresh actions), links
 * within the paper, and markup; and none of the rest reaches a book.
 */
class BookSanitiserTest {
    @TempDir
    lateinit var dir: Path

    private val sanitiser = PaperSanitiser()

    @Test
    fun `a paper with JavaScript, an OpenAction, a Launch link, a form, an attachment and a URI link keeps only the link and content`() {
        val source = dir.resolve("hostile.pdf")
        PDDocument().use { doc ->
            val page = page(doc, "Hostile paper body")
            doc.documentCatalog.openAction = PDActionJavaScript("app.alert('open')")
            scripts(doc)
            attachment(doc)
            page.annotations =
                listOf(
                    form(doc, page),
                    link(PDActionLaunch().apply { file = PDSimpleFileSpecification(COSString("calc.exe")) }),
                    link(uri("https://example.org/policy")),
                )
            doc.save(source.toFile())
        }

        val ready = sanitiser.prepare(source, dir.resolve("clean.pdf"), 1) as PreparedPaper.Ready
        Loader.loadPDF(ready.file.toFile()).use { doc ->
            assertThat(
                doc.documentCatalog.cosObject
                    .keySet()
                    .map { it.name },
            ).isSubsetOf("Type", "Pages", "Version")
            val annotations = doc.getPage(0).annotations
            assertThat(annotations).singleElement().isInstanceOfSatisfying(PDAnnotationLink::class.java) {
                assertThat((it.action as PDActionURI).uri).isEqualTo("https://example.org/policy")
                assertThat(it.action.cosObject.containsKey(COSName.NEXT)).isFalse()
            }
            assertThat(PDFTextStripper().getText(doc)).contains("Hostile paper body")
            assertThat(names(doc)).doesNotContainAnyElementsOf(ACTIVE)
        }
        val (book, _) = bookOf(ready)
        Loader.loadPDF(book.toFile()).use { doc ->
            assertThat(names(doc)).doesNotContainAnyElementsOf(ACTIVE)
            val links = doc.pages.flatMap { it.annotations }.filterIsInstance<PDAnnotationLink>()
            assertThat(links.map { (it.action as PDActionURI).uri }).containsExactly("https://example.org/policy")
            assertThat(
                links
                    .single()
                    .action.cosObject
                    .containsKey(COSName.NEXT),
            ).describedAs("no chained action").isFalse()
        }
    }

    @Test
    fun `remote, script and media annotations go, while mail, inner links and markup stay, pointed at the book's pages`() {
        val source = dir.resolve("links.pdf")
        PDDocument().use { doc ->
            val first = page(doc, "First page")
            val second = page(doc, "Second page")
            val names = PDDocumentNameDictionary(doc.documentCatalog)
            names.dests =
                PDDestinationNameTreeNode().apply { this.names = mapOf("chapter2" to PDPageFitDestination().apply { page = second }) }
            doc.documentCatalog.names = names
            first.annotations =
                listOf(
                    link(uri("mailto:secretary@example.org")),
                    link(uri("javascript:alert(1)")),
                    link(uri("file:///etc/passwd")),
                    link(PDActionRemoteGoTo().apply { file = PDSimpleFileSpecification(COSString("other.pdf")) }),
                    PDAnnotationLink().apply { destination = PDNamedDestination("chapter2") },
                    PDAnnotationFileAttachment().apply { file = PDSimpleFileSpecification(COSString("x.exe")) },
                    PDAnnotation.createAnnotation(raw("RichMedia")),
                    PDAnnotationSquare().apply {
                        cosObject.setItem(COSName.AA, COSDictionary().apply { setItem("E", PDActionJavaScript("x").cosObject) })
                    },
                )
            first.cosObject.setItem(COSName.AA, COSDictionary().apply { setItem("O", PDActionJavaScript("x").cosObject) })
            doc.save(source.toFile())
        }

        val ready = sanitiser.prepare(source, dir.resolve("links-clean.pdf"), 2) as PreparedPaper.Ready
        val (book, assembled) = bookOf(ready)
        Loader.loadPDF(book.toFile()).use { doc ->
            val paperStart = assembled.entries.single { it.kind == BookEntryKind.PAPER }.firstPage - 1
            assertThat(PDFTextStripper().apply { startPage = paperStart + 1 }.getText(doc)).startsWith("First page")
            val annotations = doc.getPage(paperStart).annotations
            assertThat(annotations.map { it.subtype }).containsExactly("Link", "Link", "Square")
            assertThat((annotations[0] as PDAnnotationLink).action).isInstanceOf(PDActionURI::class.java)
            val inner = (annotations[1] as PDAnnotationLink).destination as PDPageDestination
            assertThat(doc.pages.indexOf(inner.page)).isEqualTo(paperStart + 1)
            assertThat(annotations[2].cosObject.containsKey(COSName.AA)).isFalse()
            assertThat(doc.getPage(paperStart).cosObject.containsKey(COSName.AA)).isFalse()
            assertThat(names(doc)).doesNotContainAnyElementsOf(ACTIVE)
        }
    }

    @Test
    fun `a filled-in form keeps its values as page content, and loses its fields, widgets and their scripts`() {
        val source = dir.resolve("filled.pdf")
        PDDocument().use { doc ->
            val page = page(doc, "Credit application")
            val form = PDAcroForm(doc)
            doc.documentCatalog.acroForm = form
            form.defaultResources = PDResources().apply { put(COSName.HELV, PDType1Font(Standard14Fonts.FontName.HELVETICA)) }
            form.defaultAppearance = "/Helv 0 Tf 0 g"
            val amount = textField(form, page, "amount", PDRectangle(72f, 600f, 300f, 20f))
            val borrower = textField(form, page, "borrower", PDRectangle(72f, 560f, 300f, 20f))
            // A script on a field's keystroke goes with its widget.
            amount.widgets.first().cosObject.setItem(
                COSName.AA,
                COSDictionary().apply { setItem("K", PDActionJavaScript("app.alert(3)").cosObject) },
            )
            form.fields = listOf(amount, borrower)
            page.annotations = listOf(amount.widgets.first(), borrower.widgets.first())
            amount.value = "BDT 45,000,000"
            borrower.value = "Delta Textiles Ltd"
            doc.save(source.toFile())
        }

        val ready = sanitiser.prepare(source, dir.resolve("filled-clean.pdf"), 1) as PreparedPaper.Ready
        Loader.loadPDF(ready.file.toFile()).use { doc ->
            assertThat(doc.documentCatalog.cosObject.containsKey(COSName.ACRO_FORM)).isFalse()
            assertThat(doc.getPage(0).annotations).isEmpty()
            assertThat(PDFTextStripper().getText(doc)).contains("Credit application", "BDT 45,000,000", "Delta Textiles Ltd")
            assertThat(names(doc)).doesNotContainAnyElementsOf(ACTIVE)
        }
        val (book, _) = bookOf(ready)
        Loader.loadPDF(book.toFile()).use { doc ->
            assertThat(PDFTextStripper().getText(doc)).contains("BDT 45,000,000", "Delta Textiles Ltd")
            assertThat(names(doc)).doesNotContainAnyElementsOf(ACTIVE)
        }
    }

    @Test
    fun `a form with more fields than the limit could not be included`() {
        val source = dir.resolve("large-form.pdf")
        PDDocument().use { doc ->
            val page = page(doc, "Large form")
            val form = PDAcroForm(doc)
            doc.documentCatalog.acroForm = form
            form.fields = (1..4).map { textField(form, page, "f$it", PDRectangle(72f, 100f * it, 100f, 20f)) }
            doc.save(source.toFile())
        }
        assertThat(
            PaperSanitiser(BookLimits(formFields = 3)).prepare(source, dir.resolve("large-form-clean.pdf"), 1),
        ).isEqualTo(PreparedPaper.Unavailable(UnavailableReason.FORM))
        assertThat(dir.resolve("large-form-clean.pdf")).doesNotExist()
        assertThat(PaperSanitiser(BookLimits(formFields = 4)).prepare(source, dir.resolve("form-ok.pdf"), 1))
            .isInstanceOf(PreparedPaper.Ready::class.java)
    }

    @Test
    fun `encrypted, truncated and non-PDF papers are unavailable, and a book counts them`() {
        val plain = paper(dir.resolve("plain.pdf"), 3, "Plain")
        val ownerOnly = dir.resolve("owner-only.pdf")
        Loader.loadPDF(plain.toFile()).use { doc ->
            doc.protect(StandardProtectionPolicy("owner", "", AccessPermission()).apply { encryptionKeyLength = 128 })
            doc.save(ownerOnly.toFile())
        }
        val bytes = Files.readAllBytes(paper(dir.resolve("long.pdf"), 40, "Long"))
        val truncated = Files.write(dir.resolve("truncated.pdf"), bytes.copyOf(bytes.size / 2))
        val garbage = Files.write(dir.resolve("garbage.pdf"), "MZ not a pdf at all".toByteArray())

        assertThat(sanitiser.prepare(ownerOnly, dir.resolve("1.pdf"), 3)).isEqualTo(PreparedPaper.Unavailable(UnavailableReason.ENCRYPTED))
        assertThat(sanitiser.prepare(truncated, dir.resolve("2.pdf"), 40)).isInstanceOf(PreparedPaper.Unavailable::class.java)
        assertThat(sanitiser.prepare(garbage, dir.resolve("3.pdf"), 1)).isEqualTo(PreparedPaper.Unavailable(UnavailableReason.UNREADABLE))
        assertThat(sanitiser.prepare(plain, dir.resolve("4.pdf"), 4)).isEqualTo(PreparedPaper.Unavailable(UnavailableReason.PAGES_DIFFER))
        assertThat(dir.resolve("2.pdf")).doesNotExist()

        val truncatedPaper = PlanPaper(id(1), id(2), "Truncated", 40)
        val plainPaper = PlanPaper(id(3), id(4), "Plain", 3)
        val plan =
            BookPlan(
                cover,
                listOf(PlanSection(id(5), "Papers", false, listOf(PlanItem(id(6), "1", "Item", listOf(truncatedPaper, plainPaper))))),
            )
        val papers =
            mapOf(
                truncatedPaper.fileVersionId to sanitiser.prepare(truncated, dir.resolve("5.pdf"), 40),
                plainPaper.fileVersionId to sanitiser.prepare(plain, dir.resolve("6.pdf"), 3),
            )
        val book = assembler.assemble(BookInput(plan, 1, papers), dir.resolve("counted.pdf"))
        assertThat(book.unavailablePapers).isEqualTo(1)
        assertThat(book.entries.map { it.kind }).endsWith(BookEntryKind.UNAVAILABLE, BookEntryKind.PAPER)
    }

    @Test
    fun `a deep, cyclic outline is cut to depth 2 and 200 bookmarks`() {
        val source = dir.resolve("outline.pdf")
        PDDocument().use { doc ->
            val page = page(doc, "Outline")
            val outline = PDDocumentOutline()
            repeat(OUTLINE_ITEMS) { n ->
                var node: PDOutlineNode = bookmark(outline, "Top $n", page)
                repeat(DEPTH) { level -> node = bookmark(node, "Level $level", page) }
            }
            // The last top-level item points back at the first: a cycle.
            outline.lastChild.cosObject.setItem(COSName.NEXT, outline.firstChild.cosObject)
            doc.documentCatalog.documentOutline = outline
            doc.save(source.toFile())
        }
        val ready = sanitiser.prepare(source, dir.resolve("outline-clean.pdf"), 1) as PreparedPaper.Ready
        Loader.loadPDF(ready.file.toFile()).use { doc ->
            val items =
                doc.documentCatalog.documentOutline
                    .children()
                    .toList()
            val children = items.flatMap { it.children().toList() }
            assertThat(items.size + children.size).isEqualTo(BookLimits().outlinePerPaper)
            assertThat(children).allSatisfy { assertThat(it.hasChildren()).isFalse() }
        }
    }

    @Test
    fun `a page with 100,000 annotations keeps at most 500`() {
        val source = dir.resolve("annotations.pdf")
        PDDocument().use { doc ->
            val page = page(doc, "Crowded")
            page.cosObject.setItem(COSName.ANNOTS, COSArray((1..MANY).map { raw("Square") }))
            doc.save(source.toFile())
        }
        val ready = sanitiser.prepare(source, dir.resolve("annotations-clean.pdf"), 1) as PreparedPaper.Ready
        Loader.loadPDF(ready.file.toFile()).use { doc ->
            assertThat(doc.getPage(0).annotations).hasSize(BookLimits().annotationsPerPage)
        }
    }

    @Test
    fun `a paper over its time limit is unavailable`() {
        val source = paper(dir.resolve("slow.pdf"), 5, "Slow")
        var now = 0L
        val slow =
            PaperSanitiser(BookLimits(paperTime = Duration.ofSeconds(30))) {
                now += Duration.ofSeconds(10).toNanos()
                now
            }
        assertThat(
            slow.prepare(source, dir.resolve("slow-clean.pdf"), 5),
        ).isEqualTo(PreparedPaper.Unavailable(UnavailableReason.TIME_LIMIT))
    }

    private fun bookOf(ready: PreparedPaper.Ready): Pair<Path, AssembledBook> {
        val paper = PlanPaper(id(90), id(91), "Paper", ready.pages)
        val plan = BookPlan(cover, listOf(PlanSection(id(92), "Papers", false, listOf(PlanItem(id(93), "1", "Item", listOf(paper))))))
        val out = dir.resolve("book-${ready.file.fileName}")
        return out to assembler.assemble(BookInput(plan, 1, mapOf(paper.fileVersionId to ready)), out)
    }

    /** A page with [text] drawn on it. */
    private fun page(
        doc: PDDocument,
        text: String,
    ): PDPage {
        val page = PDPage(PDRectangle.A4)
        doc.addPage(page)
        PDPageContentStream(doc, page).use { cs ->
            cs.beginText()
            cs.setFont(PDType1Font(Standard14Fonts.FontName.HELVETICA), TEXT_SIZE)
            cs.newLineAtOffset(TEXT_X, TEXT_Y)
            cs.showText(text)
            cs.endText()
        }
        return page
    }

    private fun scripts(doc: PDDocument) {
        val names = doc.documentCatalog.names ?: PDDocumentNameDictionary(doc.documentCatalog)
        names.setJavascript(PDJavascriptNameTreeNode().apply { this.names = mapOf("init" to PDActionJavaScript("app.alert(1)")) })
        doc.documentCatalog.names = names
        doc.documentCatalog.cosObject.setItem(COSName.AA, COSDictionary().apply { setItem("WC", PDActionJavaScript("x").cosObject) })
    }

    private fun attachment(doc: PDDocument) {
        val names = doc.documentCatalog.names ?: PDDocumentNameDictionary(doc.documentCatalog)
        val spec =
            PDComplexFileSpecification().apply {
                file = "payload.exe"
                embeddedFile = PDEmbeddedFile(doc, ByteArrayInputStream("MZ".toByteArray()))
            }
        names.embeddedFiles = PDEmbeddedFilesNameTreeNode().apply { this.names = mapOf("payload.exe" to spec) }
        doc.documentCatalog.names = names
    }

    /** A form with a text field and XFA; returns the field's widget, to go on [page]. */
    private fun form(
        doc: PDDocument,
        page: PDPage,
    ): PDAnnotation {
        val form = PDAcroForm(doc)
        doc.documentCatalog.acroForm = form
        val field = PDTextField(form)
        field.partialName = "secret"
        val widget = field.widgets.first()
        widget.rectangle = PDRectangle(50f, 500f, 200f, 20f)
        widget.page = page
        form.fields = listOf(field)
        form.cosObject.setItem(COSName.XFA, COSString("<xdp:xdp/>"))
        return widget
    }

    /** A text field of [form] with one widget at [rectangle] on [page]. */
    private fun textField(
        form: PDAcroForm,
        page: PDPage,
        name: String,
        rectangle: PDRectangle,
    ): PDTextField =
        PDTextField(form).apply {
            partialName = name
            defaultAppearance = "/Helv 12 Tf 0 g"
            widgets.first().also {
                it.rectangle = rectangle
                it.page = page
                it.isPrinted = true
            }
        }

    private fun link(action: PDAction): PDAnnotationLink =
        PDAnnotationLink().apply {
            rectangle = PDRectangle(50f, 50f, 100f, 20f)
            this.action = action
        }

    /** A URI action that chains a script after itself. */
    private fun uri(target: String): PDActionURI =
        PDActionURI().apply {
            uri = target
            cosObject.setItem(COSName.NEXT, PDActionJavaScript("app.alert(2)").cosObject)
        }

    private fun raw(subtype: String): COSDictionary =
        COSDictionary().apply {
            setItem(COSName.TYPE, COSName.ANNOT)
            setItem(COSName.SUBTYPE, COSName.getPDFName(subtype))
            setItem(COSName.RECT, PDRectangle(10f, 10f, 20f, 20f).cosArray)
        }

    private companion object {
        const val OUTLINE_ITEMS = 1_000
        const val DEPTH = 4
        const val MANY = 100_000
        const val TEXT_SIZE = 14f
        const val TEXT_X = 72f
        const val TEXT_Y = 700f

        /** Names that mean active content, attachments or links out of the book. */
        val ACTIVE =
            listOf(
                "JavaScript",
                "JS",
                "OpenAction",
                "AA",
                "Launch",
                "EmbeddedFile",
                "EmbeddedFiles",
                "AcroForm",
                "XFA",
                "Widget",
                "RichMedia",
                "FileAttachment",
                "GoToR",
            )
    }
}
