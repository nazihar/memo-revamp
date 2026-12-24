package com.memo.memo

import java.time.Instant
import java.util.UUID

/** A memo offered for a link (owner's update 28), with enough to tell it from the others. */
data class MemoPick(
    val memoId: UUID,
    val reference: String?,
    val subject: String,
    val typeName: String,
    /** Who raised it; for an imported memo with nobody here, the name its old system gave. */
    val authorName: String?,
    val status: String,
    /** When it was raised; for an imported memo, the day its old system says. */
    val createdAt: Instant,
)

/**
 * Finding a memo to link to (owner's update 28), for the search module, which adds its own index. The reader is the
 * signed-in user; every answer applies the read rule (ADR-0050) and leaves out drafts and discarded memos. Inside a tenant
 * transaction.
 */
interface MemoPicks {
    /** The memos the reader opened or changed last, newest first. */
    fun recent(limit: Int): List<UUID>

    /**
     * Memos where every one of [words] is part of the number or the subject, or starts a word of the author's name, the
     * last changed first: among the memos the reader takes part in, however common the words; and, for those who read whole
     * units, by the author's name alone.
     */
    fun matching(
        words: List<String>,
        limit: Int,
    ): List<UUID>

    /** What to show of [memoIds], in their order, without those the reader may not read. */
    fun views(memoIds: List<UUID>): List<MemoPick>

    /** [memoId] and the memos it links to: never offered for a link from it. Empty when the reader may not read it. */
    fun linkedFrom(memoId: UUID): Set<UUID>
}
