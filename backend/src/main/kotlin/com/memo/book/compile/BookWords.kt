package com.memo.book.compile

import java.time.Instant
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
