package com.memo.core.saved

import com.memo.core.memos.Decision
import com.memo.core.memos.WaitingList
import com.memo.core.saved.Shelf.Companion.WAITING

private const val UNSENT = "unsent-"

/** What the phone keeps besides memos: the last waiting list, and decisions whose answer never came. */
internal class SavedNotes(
    private val shelf: Shelf,
) {
    suspend fun waiting(): WaitingList? =
        shelf.use { index ->
            shelf.read<WaitingList>(WAITING)?.takeIf { list -> list.savedAt?.let { shelf.isCurrent(it, index) } == true }
        }

    suspend fun keepWaiting(list: WaitingList) = shelf.use { index -> if (index.days > 0) shelf.write(WAITING, list) }

    /** The decision on this memo whose answer never came. */
    suspend fun unsent(memoId: String): Decision? = shelf.use { shelf.read<Decision>(UNSENT + memoId) }

    suspend fun setUnsent(
        memoId: String,
        decision: Decision?,
    ) = shelf.use {
        if (decision == null) shelf.vault.delete(UNSENT + memoId) else shelf.write(UNSENT + memoId, decision)
    }
}
