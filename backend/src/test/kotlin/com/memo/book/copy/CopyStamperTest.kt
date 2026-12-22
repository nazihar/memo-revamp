package com.memo.book.copy

import com.memo.book.compile.AssembledBook
import com.memo.book.compile.BookFailure
import com.memo.book.compile.BookFixtures
import com.memo.book.compile.BookInput
import com.memo.book.compile.BookLimitExceeded
import com.memo.book.compile.BookPlan
import com.memo.book.compile.GoldenImages
import com.memo.book.copy.CopyFixtures.assertMarked
import com.memo.book.copy.CopyFixtures.assertSamePages
import com.memo.book.copy.CopyFixtures.marks
import com.memo.book.copy.CopyFixtures.squash
import com.memo.book.copy.CopyFixtures.texts
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.apache.pdfbox.Loader
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.cos.COSString
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineNode
import org.apache.pdfbox.rendering.ImageType
import org.apache.pdfbox.rendering.PDFRenderer
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.time.LocalDate
import java.util.UUID

/**
 * The stamper (E02 T1) on E01's acceptance book with a page turned a quarter: a copy is its book plus the marks (same
 * pages, boxes, annotations, outline and catalog; the book's content unchanged inside `q … Q` in one stream a page; every
 * page's text the book's plus the marks), with the copy's id as the trailer `/ID`, no name in the metadata, object
 * streams; change tags on the changed lines' first pages and the cover line; every page of 15 members' copies names its
 * member, revision, date and code (overview, the special test); the golden pages; and the time limit.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class CopyStamperTest {
    @TempDir
    lateinit var dir: Path

    private val stamper = CopyStamper()

    /** The acceptance book, made once for the class (a @TempDir goes after each test). */
    private val shared: Path = Files.createTempDirectory("copy-stamper-")

    private lateinit var plan: BookPlan

    private val book: Pair<Path, AssembledBook> by lazy {
        val (acceptance, papers) = BookFixtures.acceptancePlan(shared, rotated = true)
        plan = acceptance
        val out = shared.resolve("book.pdf")
        out to BookFixtures.assembler.assemble(BookInput(acceptance, builtForRevision = 3, papers = papers), out)
    }

    @AfterAll
    fun deleteBook() {
        shared.toFile().deleteRecursively()
    }

    @Test
    fun `a copy is its book plus the marks, with the copy's id and no name in the metadata`() {
        val (file, assembled) = book
        val copyId = UUID.fromString("0193e5a0-0000-7000-8000-000000000001")
        val marks = marks("Farida Rahman")
        val out = dir.resolve("copy.pdf")
        val copy = stamper.stamp(file, out, copyId, marks)

        assertThat(copy.pages).isEqualTo(assembled.pages)
        assertThat(copy.bytes).isEqualTo(Files.size(out)).isLessThan(Files.size(file) * 11 / 10 + MARK_BYTES)
        assertSamePages(file, out)
        val after = assertMarked(file, out, marks, CopyChanges.NONE)
        assertThat(after[0]).contains("Farida Rahman · BRC 3/2026 · Revision 3 · 20 Dec 2026 · Copy 7F3KQ2QD")
        assertThat(String(Files.readAllBytes(out), Charsets.ISO_8859_1)).describedAs("object streams").contains("/ObjStm")

        Loader.loadPDF(file.toFile()).use { original ->
            Loader.loadPDF(out.toFile()).use { doc ->
                assertThat(doc.getPage(rotatedPage(original)).rotation).isEqualTo(QUARTER)
                val id = doc.document.trailer.getCOSArray(COSName.ID)
                assertThat(id.map { (it as COSString).bytes.toList() }).containsOnly(CopyFixtures.sha256(copyId.toString()).toList())
                assertThat(doc.documentInformation.cosObject.keySet()).containsExactly(COSName.TITLE)
                assertThat(doc.documentInformation.title).isEqualTo("BRC 3/2026")
                assertThat(doc.documentCatalog.metadata).isNull()
                assertThat(doc.documentCatalog.cosObject.keySet()).isEqualTo(original.documentCatalog.cosObject.keySet())
                assertThat(doc.documentCatalog.ocProperties).isNull()
                assertThat(BookFixtures.names(doc)).doesNotContain("OC", "OCProperties", "Artifact")
                assertThat(outline(doc)).isEqualTo(outline(original)).isNotEmpty()
            }
        }
    }

    @Test
    fun `changed lines' first pages carry their tag and the cover says which items changed`() {
        val (file, assembled) = book
        val three = plan.sections[0].lines[2]
        val nine = plan.sections[1].lines[3]
        val change =
            BookChange(
                listOf(
                    ChangedLine(three.itemId, three.number, setOf(ChangeFlag.PAPER_REPLACED)),
                    ChangedLine(nine.itemId, nine.number, setOf(ChangeFlag.ADDED)),
                ),
                removed = 0,
                details = false,
            )
        val changes = CopyChanges.of(change, assembled.entries)
        val first = { itemId: UUID -> assembled.entries.filter { it.itemId == itemId }.minOf { it.firstPage } }
        assertThat(changes.tags).containsExactlyInAnyOrderEntriesOf(
            mapOf(
                first(three.itemId) to ChangeTag.CHANGED,
                first(nine.itemId) to ChangeTag.NEW,
            ),
        )
        assertThat(changes.coverLine).isEqualTo("Changed since your previous version: items 3 and 9")

        val marks = marks("Farida Rahman")
        val out = dir.resolve("changed.pdf")
        stamper.stamp(file, out, UUID.randomUUID(), marks, changes)
        assertSamePages(file, out)
        val after = assertMarked(file, out, marks, changes)
        assertThat(after[0]).contains("Changed since your previous version: items 3 and 9")
        assertThat(after[first(three.itemId) - 1]).contains("Changed in this version")
        assertThat(after[first(nine.itemId) - 1]).contains("New in this version")
        val tagged = after.indices.filter { after[it].contains("in this version") }.map { it + 1 }
        assertThat(tagged).containsExactlyInAnyOrder(first(three.itemId), first(nine.itemId))
    }

    @Test
    fun `every page of every member's copy names that member, the revision, the date and the code`() {
        val (file, _) = book
        val pages = book.second.pages
        MEMBERS.forEachIndexed { index, name ->
            val code = CopyCode.random()
            val issued = LocalDate.of(2026, 12, 1 + index)
            val marks = CopyMarks(name, "BRC 3/2026", 3, issued, code)
            val out = dir.resolve("member-$index.pdf")
            stamper.stamp(file, out, UUID.randomUUID(), marks)
            val texts = texts(out)
            assertThat(texts).hasSize(pages)
            texts.forEachIndexed { page, text ->
                val where = "member $index, page ${page + 1}"
                assertThat(text)
                    .describedAs(where)
                    .contains(marks.header)
                    .contains("Revision 3")
                    .contains("Copy $code")
                assertThat(squash(text).windowed(squash(name).length).count { it == squash(name) }).describedAs(where).isEqualTo(2)
                MEMBERS.filter { it != name && it !in name }.forEach { other -> assertThat(text).describedAs(where).doesNotContain(other) }
            }
        }
    }

    @Test
    fun `a name in Arabic or Bengali script prints the sign-in name instead, never a question mark (E10 C11)`() {
        val (file, _) = book
        listOf("فريدة رحمن" to "farida.rahman", "ফরিদা রহমান" to "f.rahman", "Farida رحمن" to "farida").forEachIndexed {
            index,
            (name, signIn),
            ->
            val marks = CopyMarks(name, "BRC 3/2026", 3, LocalDate.of(2026, 12, 20), CopyCode.random(), signIn)
            val out = dir.resolve("script-$index.pdf")
            stamper.stamp(file, out, UUID.randomUUID(), marks)
            val texts = assertMarked(file, out, marks, CopyChanges.NONE)
            texts.forEachIndexed { page, text ->
                val where = "name $index, page ${page + 1}"
                assertThat(text).describedAs(where).doesNotContain("?").contains("Copy ${marks.code}")
                assertThat(squash(text).windowed(signIn.length).count { it == signIn }).describedAs(where).isEqualTo(2)
            }
        }
        // A Latin name prints as itself, whatever the sign-in name.
        val latin = CopyMarks("Farida Rahman", "BRC 3/2026", 3, LocalDate.of(2026, 12, 20), CopyCode.random(), "someone.else")
        val out = dir.resolve("script-latin.pdf")
        stamper.stamp(file, out, UUID.randomUUID(), latin)
        assertThat(texts(out)).allSatisfy { assertThat(it).contains("Farida Rahman").doesNotContain("someone.else") }
        // Nothing drawable at all: no name on the page, and the code still says whose copy it is.
        val none = CopyMarks("ফরিদা", "BRC 3/2026", 3, LocalDate.of(2026, 12, 20), CopyCode.random(), "ফরিদা")
        val bare = dir.resolve("script-none.pdf")
        stamper.stamp(file, bare, UUID.randomUUID(), none)
        assertThat(texts(bare)).allSatisfy { assertThat(it).doesNotContain("?").contains("Copy ${none.code}") }
    }

    @Test
    fun `an empty name falls back to the sign-in name, a label in another script prints what the font draws, never a stray separator`() {
        val (file, _) = book
        // An empty display name (or controls only) prints the sign-in name (the close review's N5).
        val empty = CopyMarks("\u0007 ", "BRC 3/2026", 3, LocalDate.of(2026, 12, 20), CopyCode.random(), "farida.rahman")
        val out = dir.resolve("empty-name.pdf")
        stamper.stamp(file, out, UUID.randomUUID(), empty)
        assertMarked(file, out, empty, CopyChanges.NONE).forEach { text ->
            assertThat(squash(text).windowed("farida.rahman".length).count { it == "farida.rahman" }).isEqualTo(2)
        }
        // A label in Bengali script: the drawable part prints, never "?"; no name at all: the header starts with the
        // label, not with " · " (N6).
        val bengali = CopyMarks("ফরিদা", "বোর্ড 3/2026", 3, LocalDate.of(2026, 12, 20), CopyCode.random(), "ফরিদা")
        val header = markHeader(CopyFixtures.regular, bengali)
        assertThat(header).doesNotContain("?").startsWith("3/2026 · ").endsWith("Copy ${bengali.code}")
        val label = dir.resolve("script-label.pdf")
        stamper.stamp(file, label, UUID.randomUUID(), bengali)
        assertThat(texts(label)).allSatisfy { assertThat(it).doesNotContain("?").doesNotContain("· ·").contains("Copy ${bengali.code}") }
        // Nothing drawable in the label either: the header is the revision, the date and the code.
        val bare = bengali.copy(label = "বোর্ড")
        assertThat(markHeader(CopyFixtures.regular, bare)).startsWith("Revision 3 · ").doesNotContain("?")
    }

    @Test
    fun `the marks never print the name, the sign-in name or the label in a log line`() {
        val marks = CopyMarks("Farida Rahman", "BRC 3/2026", 3, LocalDate.of(2026, 12, 20), CopyCode.random(), "farida.rahman")
        assertThat(marks.toString()).doesNotContain("Farida", "farida", "BRC").contains("revision=3", "[redacted]")
    }

    @Test
    fun `the cover, a tagged page and a page turned a quarter render as the golden images`() {
        val (file, assembled) = book
        val three = plan.sections[0].lines[2]
        val change = BookChange(listOf(ChangedLine(three.itemId, three.number, setOf(ChangeFlag.PAPER_REPLACED))), 1, details = true)
        val changes = CopyChanges.of(change, assembled.entries)
        val out = dir.resolve("golden.pdf")
        stamper.stamp(file, out, UUID.randomUUID(), marks("Farida Rahman"), changes)
        Loader.loadPDF(out.toFile()).use { doc ->
            val images = PDFRenderer(doc)
            val rotated = Loader.loadPDF(file.toFile()).use(::rotatedPage)
            val pages = mapOf("copy-cover" to 0, "copy-tag" to changes.tags.keys.single() - 1, "copy-rotated" to rotated)
            pages.forEach { (name, page) -> GoldenImages.check("$name.png", images.renderImageWithDPI(page, DPI, ImageType.RGB)) }
        }
    }

    @Test
    fun `a copy over its time fails as TIME_LIMIT`() {
        var now = 0L
        val ticking = {
            now += Duration.ofSeconds(1).toNanos()
            now
        }
        val slow = CopyStamper(Duration.ofSeconds(5), ticking)
        assertThatThrownBy { slow.stamp(book.first, dir.resolve("slow.pdf"), UUID.randomUUID(), marks("Farida Rahman")) }
            .isInstanceOfSatisfying(BookLimitExceeded::class.java) { assertThat(it.failure).isEqualTo(BookFailure.TIME_LIMIT) }
    }

    @Test
    fun `one page whose content runs over its own limit fails as TIME_LIMIT, however long the copy may take`() {
        // One page with about 2 MB of content: copied in 64 KiB chunks, its time looked at after each (review M5).
        val file = dir.resolve("long-page.pdf")
        PDDocument().use { doc ->
            val page = PDPage(PDRectangle.A4)
            doc.addPage(page)
            PDPageContentStream(doc, page).use { cs -> repeat(LONG_PAGE_LINES) { cs.moveTo(1f, 1f) } }
            doc.save(file.toFile())
        }
        var now = 0L
        val ticking = {
            now += Duration.ofSeconds(1).toNanos()
            now
        }
        // An hour for the copy; ten seconds for one page.
        val paced = CopyStamper(Duration.ofHours(1), ticking)
        assertThatThrownBy { paced.stamp(file, dir.resolve("long-page-copy.pdf"), UUID.randomUUID(), marks("Farida Rahman")) }
            .isInstanceOfSatisfying(BookLimitExceeded::class.java) { assertThat(it.failure).isEqualTo(BookFailure.TIME_LIMIT) }
        assertThat(Duration.ofNanos(now)).isLessThan(Duration.ofMinutes(1))
    }

    @Test
    fun `random books and names give copies of the same pages, boxes, links and text plus the marks`() {
        runBlocking {
            checkAll(ITERATIONS, Arb.list(pageShape, 1..6), name) { shapes, owner ->
                val file = randomBook(shapes)
                val marks = marks(owner)
                val tags = shapes.indices.filter { it % 3 == 1 }.associate { it + 1 to ChangeTag.entries[it % 2] }
                val changes = CopyChanges(tags, if (shapes.size > 1) "Changed since your previous version: item 2" else null)
                val out = dir.resolve("random-${++made}-copy.pdf")
                stamper.stamp(file, out, UUID.randomUUID(), marks, changes)
                assertSamePages(file, out)
                assertMarked(file, out, marks, changes)
            }
        }
    }

    /**
     * A book of [shapes]: each page its own size, crop box, rotation, number of content streams (each with a line of
     * text) and perhaps a link to a web page.
     */
    private fun randomBook(shapes: List<PageShape>): Path {
        val file = dir.resolve("random-${++made}.pdf")
        PDDocument().use { doc ->
            val font = PDType1Font(Standard14Fonts.FontName.HELVETICA)
            shapes.forEachIndexed { index, shape ->
                val page = PDPage(PDRectangle(shape.width.toFloat(), shape.height.toFloat()))
                page.rotation = shape.rotation
                val inset = shape.inset.toFloat()
                page.cropBox = PDRectangle(inset, inset, shape.width - 2 * inset, shape.height - 2 * inset)
                doc.addPage(page)
                repeat(shape.streams) { stream ->
                    PDPageContentStream(doc, page, PDPageContentStream.AppendMode.APPEND, true).use { cs ->
                        cs.beginText()
                        cs.setFont(font, TEXT_SIZE)
                        cs.newLineAtOffset(inset + TEXT_SIZE, inset + TEXT_SIZE * (2 + 2 * stream))
                        cs.showText("Page ${index + 1} stream ${stream + 1}")
                        cs.endText()
                    }
                }
                if (shape.link) {
                    page.annotations =
                        listOf(
                            PDAnnotationLink().apply {
                                rectangle = PDRectangle(inset + TEXT_SIZE, inset + TEXT_SIZE, LINK_SIZE, TEXT_SIZE)
                                action = PDActionURI().apply { uri = "https://example.org/paper" }
                            },
                        )
                }
            }
            doc.save(file.toFile())
        }
        return file
    }

    private var made = 0

    /** A generated page: its size, crop inset, rotation, content streams and whether it has a link. */
    private data class PageShape(
        val width: Int,
        val height: Int,
        val inset: Int,
        val rotation: Int,
        val streams: Int,
        val link: Boolean,
    )

    /** The page (from 0) turned a quarter: paper P3's first. */
    private fun rotatedPage(doc: PDDocument): Int = doc.pages.indexOfFirst { it.rotation == QUARTER }.also { assertThat(it).isPositive() }

    /** The outline as titles and pages (from 1), depth first. */
    private fun outline(doc: PDDocument): List<Pair<String, Int>> {
        fun walk(node: PDOutlineNode): List<Pair<String, Int>> =
            node.children().flatMap { item ->
                val page = (item.destination as? PDPageDestination)?.page?.let { doc.pages.indexOf(it) + 1 } ?: 0
                listOf(item.title to page) + walk(item)
            }
        return walk(doc.documentCatalog.documentOutline)
    }

    private companion object {
        const val QUARTER = 90
        const val DPI = 100f
        const val ITERATIONS = 40
        const val LONG_PAGE_LINES = 350_000
        const val TEXT_SIZE = 10f
        const val LINK_SIZE = 60f

        val pageShape: Arb<PageShape> =
            Arb.bind(
                Arb.int(150..1_200),
                Arb.int(150..1_200),
                Arb.int(0..40),
                Arb.element(0, 90, 180, 270, -90, 450),
                Arb.int(0..3),
                Arb.boolean(),
            ) { width, height, inset, rotation, streams, link -> PageShape(width, height, inset, rotation, streams, link) }

        /** Names in Latin, with accents, Greek and Cyrillic (Noto Sans draws them), and Arabic and Chinese ("?" in a copy). */
        val NAME_PARTS = listOf("Farida", "Rahman", "José", "Zoë", "O'Brien", "Ωμέγα", "Жанна", "فريدة", "李", "-", "Dr.")

        val name: Arb<String> =
            Arb
                .list(Arb.element(NAME_PARTS), 1..6)
                .map { it.joinToString(" ") }

        /** What the marks may add beyond 10 %: the font subsets and the merged streams of a small book. */
        const val MARK_BYTES = 60_000L

        val MEMBERS =
            listOf(
                "Farida Rahman",
                "Tanvir Ahmed",
                "Nusrat Jahan",
                "Kamal Hossain",
                "Shirin Akter",
                "Rafiq Islam",
                "Ayesha Siddiqua",
                "Mahmud Hasan",
                "Selina Chowdhury",
                "Imran Karim",
                "José Álvarez-Núñez",
                "Zoë O'Brien",
                "Dr. Anisur Rahman Khan, FCA",
                "Li Wei",
                "Rahman",
            )
    }
}
