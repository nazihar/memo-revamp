package com.memo.book.copy

import com.memo.book.compile.BookEntry
import com.memo.book.compile.BookEntryKind
import com.memo.book.compile.BookFixtures.id
import com.memo.book.copy.CopyFixtures.marks
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.util.Random

/**
 * A copy's words and code (E02 T1): the header line, the cover line in its forms, the tags on the changed lines' first
 * pages, and the copy code (8 characters of Crockford's base32, random, read back as typed).
 */
class CopyWordsTest {
    @Test
    fun `the header names the owner, the book, the revision, the date and the code`() {
        assertThat(marks("Farida Rahman").header).isEqualTo("Farida Rahman · BRC 3/2026 · Revision 3 · 20 Dec 2026 · Copy 7F3KQ2QD")
        assertThat(marks("Farida Rahman").toString()).doesNotContain("Farida")
    }

    @Test
    fun `the cover line lists the changed items, the meeting's details and the lines gone, or nothing`() {
        val line = {
            numbers: List<String>,
            details: Boolean,
            removed: Int,
            ->
            CopyChanges.of(change(numbers, details, removed), entries()).coverLine
        }
        assertThat(line(listOf("3"), false, 0)).isEqualTo("Changed since your previous version: item 3")
        assertThat(line(listOf("3", "9"), false, 0)).isEqualTo("Changed since your previous version: items 3 and 9")
        assertThat(line(listOf("3", "5", "9"), true, 2))
            .isEqualTo("Changed since your previous version: items 3, 5 and 9; the meeting's details; 2 items no longer in your book")
        assertThat(line(emptyList(), false, 1)).isEqualTo("Changed since your previous version: 1 item no longer in your book")
        assertThat(line(emptyList(), false, 0)).isNull()
    }

    @Test
    fun `a changed line's tag goes on the first page of its first entry, and a line without pages has none`() {
        val change =
            BookChange(
                listOf(
                    ChangedLine(id(3), "3", setOf(ChangeFlag.PAPER_REPLACED)),
                    ChangedLine(id(9), "9", setOf(ChangeFlag.ADDED)),
                    ChangedLine(id(7), "7", setOf(ChangeFlag.RETITLED)),
                ),
                removed = 0,
                details = false,
            )
        val changes = CopyChanges.of(change, entries())
        assertThat(changes.tags).isEqualTo(mapOf(12 to ChangeTag.CHANGED, 20 to ChangeTag.NEW))
        assertThat(changes.tags.values.map { it.words }).containsExactly("Changed in this version", "New in this version")
        assertThat(CopyChanges.of(BookChange.NONE, entries())).isEqualTo(CopyChanges.NONE)
    }

    @Test
    fun `a copy code is 8 characters of Crockford's base32, random, and read back as typed`() {
        val codes = (1..CODES).map { CopyCode.random().value }
        codes.forEach { assertThat(it).hasSize(8).matches("[0-9A-HJKMNP-TV-Z]{8}") }
        assertThat(codes.toSet()).hasSize(CODES)
        assertThat(codes.flatMap { it.toList() }.toSet()).hasSize(32)
        assertThat(CopyCode.random(Random(1)).value).isEqualTo(CopyCode.random(Random(1)).value)

        assertThat(CopyCode.of("7F3KQ2QD").value).isEqualTo("7F3KQ2QD")
        assertThatThrownBy { CopyCode.of("7f3kq2qd") }.isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { CopyCode.of("7F3KQ2QU") }.isInstanceOf(IllegalArgumentException::class.java)
        assertThat(CopyCode.parse("7f3k-q2qd")).isEqualTo(CopyCode.of("7F3KQ2QD"))
        assertThat(CopyCode.parse(" iLo0 1234 ")).isEqualTo(CopyCode.of("11001234"))
        assertThat(CopyCode.parse("7F3KQ2Q")).isNull()
        assertThat(CopyCode.parse("7F3KQ2QU")).isNull()
    }

    private fun change(
        numbers: List<String>,
        details: Boolean,
        removed: Int,
    ) = BookChange(numbers.map { ChangedLine(id(it.toInt()), it, setOf(ChangeFlag.MOVED), oldNumber = "0") }, removed, details)

    /** Item 3's papers start at pages 12 and 15; item 9's placeholder is page 20; item 7 has no papers (no entry). */
    private fun entries() =
        listOf(
            BookEntry(0, BookEntryKind.COVER, null, null, null, null, 1, 1),
            BookEntry(1, BookEntryKind.SECTION, id(100), null, null, null, 11, 1),
            BookEntry(2, BookEntryKind.PAPER, id(100), id(3), id(30), id(31), 12, 3),
            BookEntry(3, BookEntryKind.PAPER, id(100), id(3), id(32), id(33), 15, 5),
            BookEntry(4, BookEntryKind.PLACEHOLDER, id(100), id(9), null, null, 20, 1),
        )

    private companion object {
        const val CODES = 2_000
    }
}
