package com.memo.actions.internal

import com.memo.memo.MemoReaders
import org.springframework.stereotype.Component
import java.util.UUID

/** The source of an action without a committee, for a reader who may open it now. */
data class OpenedSource(
    /** The memo's number, or its subject while it has none. */
    val label: String,
    /** The memo's subject. */
    val title: String,
    val memoId: UUID,
)

/**
 * What a reader is told of where an action without a committee comes from: the memo's own number and subject, with its id,
 * when the memo's read rule lets them open it at this moment; nothing otherwise, and the action then shows its stored label
 * ("A memo", "A meeting"), which names nothing. Read at every request, never copied onto the action.
 */
@Component
class ActionSources(
    private val memos: MemoReaders,
) {
    /** The sources of [rows] the signed-in reader may open, by action id (one query). */
    fun of(rows: Collection<ActionRow>): Map<UUID, OpenedSource> {
        val from = rows.filter { it.withoutCommittee && it.source == ActionSource.MEMO }
        if (from.isEmpty()) return emptyMap()
        val readable = memos.readable(from.mapNotNull { it.memoId }.toSet())
        return from
            .mapNotNull { row ->
                readable[row.memoId]?.let { row.id to OpenedSource(it.reference ?: it.subject, it.subject, it.id) }
            }.toMap()
    }
}
