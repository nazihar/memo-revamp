package com.memo.book.api

import io.kotest.property.Arb
import io.kotest.property.arbitrary.Codepoint
import io.kotest.property.arbitrary.az
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.string
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper
import java.util.Locale

/**
 * Search's text rules (E03 T4, design E03 §3): compatibility forms, case, accents and marks, and spacing do not matter;
 * hits are cut from the page as written, with about 60 characters either side, never past the page or through a
 * character; at most 100 hits, then `truncated`; the time limit; and the book text read line by line as it streams.
 */
class BookSearchTest {
    private val json = JsonMapper.builder().build()

    private fun scan(
        q: String,
        vararg pages: String,
    ): SearchScan =
        SearchScan(FoldedText.query(q), Long.MAX_VALUE, now = { 0L }).also { scan ->
            pages.forEachIndexed { i, text -> scan.page(i + 1, text) }
        }

    @Test
    fun `words match whatever their case and spacing, and the hit is cut from the page as written`() {
        val page42 = "The facility for\nDelta   Textiles Ltd is renewed for twelve months."
        val pages = Array(42) { if (it == 41) page42 else "Nothing here, page ${it + 1}." }
        val hit = scan("delta  TEXTILES", *pages).hits.single()
        assertThat(hit.page).isEqualTo(42)
        assertThat(hit.match).isEqualTo("Delta Textiles")
        assertThat(hit.before).isEqualTo("The facility for ")
        assertThat(hit.after).isEqualTo(" Ltd is renewed for twelve months.")
    }

    @Test
    fun `accents, marks, compatibility forms and invisible characters do not matter`() {
        assertThat(scan("cafe", "Le CAFÉ du coin").hits.single().match).isEqualTo("CAFÉ")
        assertThat(scan("café", "cafe noir").hits.single().match).isEqualTo("cafe")
        assertThat(scan("strasse", "Hauptstraße 5").hits.single().match).isEqualTo("straße")
        assertThat(scan("delta", "ＤＥＬＴＡ fund").hits.single().match).isEqualTo("ＤＥＬＴＡ")
        assertThat(scan("finance", "The ﬁnance committee").hits.single().match).isEqualTo("ﬁnance")
        assertThat(scan("term loan", "a term  loan").hits.single().match).isEqualTo("term  loan")
        assertThat(scan("delta", "del­ta").hits.single().match).isEqualTo("del­ta")
        // Arabic: vowel marks, the hamza on alef and the tatweel do not matter.
        assertThat(scan("احمد", "السيد أَحْمَد").hits.single().match).isEqualTo("أَحْمَد")
        assertThat(scan("أحمد", "السيد احمد").hits.single().match).isEqualTo("احمد")
        assertThat(scan("مجلس", "مجـــلس الإدارة").hits.single().match).isEqualTo("مجـــلس")
    }

    @Test
    fun `a snippet stops at the page's edges and holds about 60 characters either side`() {
        val start = scan("alpha", "Alpha begins the page").hits.single()
        assertThat(start.before).isEmpty()
        assertThat(start.after).isEqualTo(" begins the page")
        val end = scan("omega", "The page ends with omega").hits.single()
        assertThat(end.after).isEmpty()

        val long = "x".repeat(100) + " needle " + "y".repeat(100)
        val middle = scan("needle", long).hits.single()
        assertThat(middle.before).hasSize(SearchScan.CONTEXT).endsWith("x ")
        assertThat(middle.after).hasSize(SearchScan.CONTEXT).startsWith(" y")

        // A character outside the basic plane is never cut in half, wherever the 60 characters end.
        listOf("", "a").forEach { pad ->
            val emoji = pad + "📈".repeat(40) + "needle" + "📈".repeat(40) + pad
            val around = scan("needle", emoji).hits.single()
            listOf(around.before, around.after).forEach { part ->
                assertThat(part.codePoints().noneMatch { it in Char.MIN_SURROGATE.code..Char.MAX_SURROGATE.code }).isTrue()
            }
        }
    }

    @Test
    fun `150 matches list 100 hits and say truncated, 100 matches are all of them`() {
        val pages = Array(15) { "Board ".repeat(10) }
        val many = scan("board", *pages)
        assertThat(many.hits).hasSize(SearchScan.LIMIT)
        assertThat(many.truncated).isTrue()
        assertThat(many.hits.last().page).isEqualTo(10)

        val exact = scan("board", *Array(10) { "Board ".repeat(10) })
        assertThat(exact.hits).hasSize(SearchScan.LIMIT)
        assertThat(exact.truncated).isFalse()
        assertThat(scan("missing", *pages).hits).isEmpty()
    }

    @Test
    fun `the scan stops once its time is up, with what it found and truncated`() {
        var clock = 0L
        val scan = SearchScan("board", deadline = 10, now = { clock })
        assertThat(scan.page(1, "Board one")).isTrue()
        clock = 11
        assertThat(scan.page(2, "Board two")).isFalse()
        assertThat(scan.page(3, "Board three")).isFalse()
        assertThat(scan.hits.map { it.page }).containsExactly(1, 2)
        assertThat(scan.truncated).isTrue()
    }

    @Test
    fun `the book text is read line by line as it streams, and refused once the scan has ended`() {
        val text =
            (1..3).joinToString("") { n -> json.writeValueAsString(mapOf("page" to n, "text" to "Page $n of the Delta book")) + "\n" }
        val bytes = text.toByteArray(Charsets.UTF_8)
        val scan = SearchScan("delta", Long.MAX_VALUE, now = { 0L })
        val sink = SearchSink(scan, json)
        // In uneven pieces, a line split across writes.
        var at = 0
        listOf(7, 30, 1, 200).forEach { size ->
            val n = minOf(size, bytes.size - at)
            sink.write(bytes, at, n)
            at += n
        }
        sink.write(bytes, at, bytes.size - at)
        sink.finish()
        assertThat(scan.hits.map { it.page }).containsExactly(1, 2, 3)

        // The last line without a new line; and nothing more once the scan has ended.
        val limited = SearchScan("delta", Long.MAX_VALUE, limit = 1, now = { 0L })
        val stopping = SearchSink(limited, json)
        assertThatThrownBy { stopping.write(bytes) }.isInstanceOf(SearchSink.Ended::class.java).hasMessage("search ended")
        assertThat(limited.hits).hasSize(1)
        assertThat(limited.truncated).isTrue()
        val tail = SearchScan("delta", Long.MAX_VALUE, now = { 0L })
        SearchSink(tail, json).apply {
            write(text.trimEnd('\n').toByteArray(Charsets.UTF_8))
            finish()
        }
        assertThat(tail.hits.map { it.page }).containsExactly(1, 2, 3)
    }

    @Test
    fun `any word put in a page in another case and spacing is found where it was put`() {
        val word = Arb.string(3, 12, Codepoint.az())
        val filler = Arb.list(Arb.element("the", "board", "notes", "item", "paper", "4.2", "—"), 0..30)
        runBlocking {
            checkAll(200, word, filler, filler, Arb.int(1, 4)) { w, before, after, spaces ->
                val written = w.uppercase(Locale.ROOT)
                val text = (before + written + after).joinToString(" ".repeat(spaces))
                val hits = scan(w, text).hits
                assertThat(hits).isNotEmpty()
                assertThat(hits.map { it.match.lowercase(Locale.ROOT) }).allSatisfy { assertThat(it).isEqualTo(w) }
                assertThat(hits.map { it.match }).contains(written)
            }
        }
    }
}
