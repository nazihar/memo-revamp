package com.memo.book.copy

import com.memo.book.compile.BookEntry
import com.memo.book.compile.BookWords
import java.time.LocalDate
import java.util.UUID

/**
 * What a copy's watermark says (E02 design §1.1): its owner's [name], the book's [label] (the meeting's, as its running
 * foot), the [revision] the book was first built for, the [issued] date and the copy's [code]. The name is drawn, never
 * stored or logged (invariant 7). [signInName] (the sign-in email's local part) is drawn instead of a name the font cannot
 * draw (E10 C11, the owner's Q1 (a)): see [markName].
 */
data class CopyMarks(
    val name: String,
    val label: String,
    val revision: Int,
    val issued: LocalDate,
    val code: CopyCode,
    val signInName: String? = null,
) {
    /** "{name} · {label} · Revision {n} · {issued} · Copy {code}", at the head of every page. */
    val header: String get() = BookWords.copyHeader(name, label, revision, issued, code.value)

    /** The name, the sign-in name and the label redacted, so a log line holding the marks names nobody (invariant 7). */
    override fun toString(): String =
        "CopyMarks(name=$REDACTED, label=$REDACTED, revision=$revision, issued=$issued, code=$code, signInName=$REDACTED)"

    private companion object {
        const val REDACTED = "[redacted]"
    }
}

/** The tag on a changed line's first page. */
enum class ChangeTag(
    val words: String,
) {
    NEW(BookWords.NEW_IN_VERSION),
    CHANGED(BookWords.CHANGED_IN_VERSION),
}

/** The change marks of one copy: a tag per page (from 1) and the cover's line, if any. */
data class CopyChanges(
    val tags: Map<Int, ChangeTag>,
    val coverLine: String?,
) {
    companion object {
        val NONE = CopyChanges(emptyMap(), null)

        /**
         * The marks for [change] in a book of [entries]: each changed line's tag on the first page of its first entry
         * ("New in this version" for an added line, "Changed in this version" otherwise; a line with no pages has no tag),
         * and the cover's "Changed since your previous version: items …" with the numbers of every changed line.
         */
        fun of(
            change: BookChange,
            entries: List<BookEntry>,
        ): CopyChanges {
            if (change.empty) return NONE
            val firstPages = HashMap<UUID, Int>()
            entries.forEach { entry -> entry.itemId?.let { firstPages.merge(it, entry.firstPage, ::minOf) } }
            val tags =
                change.items
                    .mapNotNull { line ->
                        val tag = if (ChangeFlag.ADDED in line.flags) ChangeTag.NEW else ChangeTag.CHANGED
                        firstPages[line.itemId]?.let { it to tag }
                    }.toMap()
            return CopyChanges(tags, BookWords.changedSince(change.items.map { it.number }, change.details, change.removed))
        }
    }
}
