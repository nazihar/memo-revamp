package com.memo.book.compile

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The words a book prints (English only, overview §10); one wording for every reason a line's papers are left out. */
internal object BookWords {
    const val BOOK = "Board book"
    const val COVER = "Cover"
    const val CONTENTS = "Contents"
    const val WHEN = "When"
    const val MODE = "Mode"
    const val PLACE = "Place"
    const val CLASSIFICATION = "Classification"
    const val REVISION = "Agenda"
    const val MEMBERS_ONLY = "Members only"
    const val MEMBERS_ONLY_TEXT = "This section is for the committee's members only."
    const val RESTRICTED_ITEM = "Restricted item"
    const val NOT_IN_BOOK = "The papers of this item are not in your book."
    const val COULD_NOT_INCLUDE = "This paper could not be included in the book. Open it from the agenda."
    const val COULD_NOT_INCLUDE_SHORT = "could not be included"
    const val NO_PAPERS = "No papers"
    const val NOTHING = "Nothing on the agenda is in your book."
    const val AGENDA = "Agenda"
    const val COLUMN_ITEM = "Item"
    const val COLUMN_TITLE = "Title"
    const val COLUMN_PAGE = "Page"
    const val UNTITLED = "Untitled"

    private val DAY: DateTimeFormatter = DateTimeFormatter.ofPattern("EEEE d MMMM uuuu, HH:mm", Locale.ENGLISH)
    private val TIME: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH)
    private val ISSUED: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM uuuu", Locale.ENGLISH)

    /** The tag on the first page of a line new in a copy's book (E02 design §1.1). */
    const val NEW_IN_VERSION = "New in this version"

    /** The tag on the first page of a line changed since the copy's owner's previous copy. */
    const val CHANGED_IN_VERSION = "Changed in this version"

    /** A copy's header line (E02 design §1.1): "{name} · {label} · Revision {n} · {issued} · Copy {code}". */
    fun copyHeader(
        name: String,
        label: String,
        revision: Int,
        issued: LocalDate,
        code: String,
    ) = listOf(name, label, revision(revision), ISSUED.format(issued), "Copy $code").filter { it.isNotEmpty() }.joinToString(" · ")

    /**
     * The cover line of a copy that follows an earlier one: "Changed since your previous version: items 3 and 9", then
     * "the meeting's details" and "n items no longer in your book" where they apply, the parts apart by semicolons. Item
     * numbers only, never a title. Null when there is nothing to say.
     */
    fun changedSince(
        numbers: List<String>,
        details: Boolean,
        removed: Int,
    ): String? {
        val parts =
            listOfNotNull(
                numbers.takeIf { it.isNotEmpty() }?.let { (if (it.size == 1) "item " else "items ") + words(it) },
                "the meeting's details".takeIf { details },
                removed.takeIf { it > 0 }?.let { if (it == 1) "1 item no longer in your book" else "$it items no longer in your book" },
            )
        return if (parts.isEmpty()) null else "Changed since your previous version: ${parts.joinToString("; ")}"
    }

    /** "3", "3 and 9", "3, 5 and 9". */
    private fun words(numbers: List<String>): String =
        if (numbers.size == 1) numbers.single() else "${numbers.dropLast(1).joinToString(", ")} and ${numbers.last()}"

    /**
     * The cover's mode line of a review room (Phase 5 E09 design §2), on its clock: "Review room · Closes Thursday 24
     * December 2026, 17:00 (Asia/Dhaka)".
     */
    fun reviewRoom(
        closes: Instant,
        zone: String,
    ): String {
        val id = runCatching { ZoneId.of(zone) }.getOrDefault(ZoneId.of("UTC"))
        return "Review room · Closes ${DAY.format(closes.atZone(id))} (${id.id})"
    }

    fun revision(revision: Int) = "Revision $revision"

    fun item(number: String) = "Item $number"

    fun line(
        number: String,
        title: String,
    ) = "$number. $title"

    /** "{label} · Page n of N", the running line at the foot of every page. */
    fun page(
        label: String,
        page: Int,
        pages: Int,
    ) = "$label · Page $page of $pages"

    /** "Tuesday 3 March 2026, 10:00 – 12:00 (Asia/Dhaka)", the end in full when it falls on another day. */
    fun time(
        start: Instant,
        end: Instant?,
        zone: String,
    ): String {
        val id = runCatching { ZoneId.of(zone) }.getOrDefault(ZoneId.of("UTC"))
        val from = start.atZone(id)
        val to = end?.atZone(id)
        val until =
            when {
                to == null -> ""
                to.toLocalDate() == from.toLocalDate() -> " – ${TIME.format(to)}"
                else -> " – ${DAY.format(to)}"
            }
        return "${DAY.format(from)}$until (${id.id})"
    }
}
