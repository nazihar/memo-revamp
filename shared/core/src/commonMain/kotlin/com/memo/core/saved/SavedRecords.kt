package com.memo.core.saved

/** Where the signed final record of a saved memo is, so that it can be opened again without a connection. */
internal class SavedRecords(
    private val shelf: Shelf,
) {
    suspend fun of(memoId: String): SavedRecord? = shelf.use { index -> shelf.readable(index)[memoId]?.record }

    suspend fun keep(
        memoId: String,
        record: SavedRecord,
    ) = shelf.use { index ->
        val entry = index.entries[memoId]
        if (entry != null && entry.record != record) {
            shelf.store(index.copy(entries = index.entries + (memoId to entry.copy(record = record))))
        }
    }
}
