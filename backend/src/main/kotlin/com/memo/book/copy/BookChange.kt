package com.memo.book.copy

import tools.jackson.databind.JsonNode
import tools.jackson.databind.SerializationFeature
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/** How a line of a book differs from the same line in the reader's previous book (E02 design §1.4). */
enum class ChangeFlag {
    /** The line was not in the previous book. */
    ADDED,

    /** The line was a placeholder and now has its papers. */
    NOW_IN_BOOK,

    /** The line had its papers and is now a placeholder. */
    NOW_PLACEHOLDER,

    /** Its title changed (only when both titles are visible). */
    RETITLED,

    /** Its number changed ([ChangedLine.oldNumber]). */
    MOVED,

    /** It has a paper the previous book did not. */
    PAPER_ADDED,

    /** One of its papers is another version. */
    PAPER_REPLACED,

    /** Papers it had are gone ([ChangedLine.papersRemoved]). */
    PAPER_REMOVED,
}

/**
 * A changed line of the newer book: its item and number there, its [flags], the number it had ([ChangeFlag.MOVED]) and
 * how many papers left it ([ChangeFlag.PAPER_REMOVED]). No title: titles are read from the newer plan when shown.
 */
data class ChangedLine(
    val itemId: UUID,
    val number: String,
    val flags: Set<ChangeFlag>,
    val oldNumber: String? = null,
    val papersRemoved: Int = 0,
)

/**
 * What changed between a reader's previous book and their new one (the `book_change.summary` of E02 design §1.4): the
 * changed lines in the newer book's order, how many lines left the book ([removed], never named), and whether the cover's
 * time, place or mode changed ([details]). Its texts are item numbers of the newer plan and old numbers only (invariant 5).
 */
data class BookChange(
    val items: List<ChangedLine>,
    val removed: Int,
    val details: Boolean,
) {
    /** Nothing changed (a first copy, or two books of the same plan). */
    val empty: Boolean get() = items.isEmpty() && removed == 0 && !details

    /** The `book_change.items_changed` column. */
    val itemsChanged: Int get() = items.size

    /** The stored JSON, keys sorted: `{"details":false,"items":[{"flags":[…],"item":"…","number":"5",…}],"removed":1}`. */
    fun json(): String =
        JSON.writeValueAsString(
            mapOf(
                "items" to
                    items.map { line ->
                        listOfNotNull(
                            "item" to line.itemId.toString(),
                            "number" to line.number,
                            "flags" to line.flags.sorted().map { it.name },
                            line.oldNumber?.let { "oldNumber" to it },
                            line.papersRemoved.takeIf { it > 0 }?.let { "papersRemoved" to it },
                        ).toMap()
                    },
                "removed" to removed,
                "details" to details,
            ),
        )

    companion object {
        /** No change: a reader's first copy. */
        val NONE = BookChange(emptyList(), 0, false)

        private val JSON: JsonMapper = JsonMapper.builder().enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS).build()

        /** A change from its stored JSON. */
        fun parse(json: String): BookChange {
            val node = JSON.readTree(json)
            return BookChange(
                node.required("items").values().map(::line),
                node.required("removed").asInt(),
                node.required("details").asBoolean(),
            )
        }

        private fun line(node: JsonNode) =
            ChangedLine(
                itemId = UUID.fromString(node.required("item").asString()),
                number = node.required("number").asString(),
                flags =
                    node
                        .required("flags")
                        .values()
                        .map { ChangeFlag.valueOf(it.asString()) }
                        .toSet(),
                oldNumber = node.get("oldNumber")?.asString(),
                papersRemoved = node.get("papersRemoved")?.asInt() ?: 0,
            )
    }
}
