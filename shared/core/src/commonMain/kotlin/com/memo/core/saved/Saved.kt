package com.memo.core.saved

import com.memo.core.connect.ServerClock
import com.memo.core.memos.MemoPage
import com.memo.core.memos.SavedParts
import com.memo.core.saved.Shelf.Companion.FILE
import com.memo.core.saved.Shelf.Companion.PAGE
import kotlinx.coroutines.withContext

/** For "6 memos, 14 MB · kept 7 days" on the You tab. */
data class SavedSummary(
    val memos: Int,
    val bytes: Long,
    /** 0 when the organisation saves nothing on phones. */
    val days: Int,
)

/** Files read while saving is off: gone at the next start at the latest. */
private const val PASSING = "passing-"
private const val UNFINISHED = ".part"

/**
 * The memos this phone keeps for reading without a connection: only those the person opened, and of each only the files
 * they opened, for some days after they last read it from the server. Reading a copy does not make it stay longer.
 */
internal class Saved(
    private val shelf: Shelf,
    private val clock: ServerClock,
) {
    private val vault get() = shelf.vault

    /** What is past its time is erased; so are the files read while saving was off. Called at every start. */
    suspend fun tidy() {
        if (!shelf.signedIn()) return
        shelf.use { index ->
            vault.names().filter { it.startsWith(PASSING) || it.endsWith(UNFINISHED) }.forEach(vault::delete)
            shelf.store(index)
        }
    }

    suspend fun setDays(days: Int) = shelf.use { index -> if (index.days != days) shelf.store(index.copy(days = days.coerceAtLeast(0))) }

    suspend fun parts(): Map<String, SavedParts> =
        shelf.use { index ->
            shelf.readable(index).mapValues { (_, memo) ->
                SavedParts(document = memo.document in memo.files, files = memo.files.count { it != memo.document })
            }
        }

    suspend fun summary(): SavedSummary = shelf.use { index -> SavedSummary(shelf.readable(index).size, vault.bytes(), index.days) }

    /** Every saved memo, and nothing else. */
    suspend fun clear() = shelf.use { index -> shelf.store(index.copy(entries = emptyMap())) }

    suspend fun page(memoId: String): MemoPage? =
        shelf.use { index ->
            shelf.readable(index)[memoId]?.let { entry ->
                shelf.read<MemoPage>(PAGE + memoId)?.copy(savedAt = entry.openedAt)
            }
        }

    suspend fun keep(page: MemoPage) =
        shelf.use { index ->
            if (index.days > 0) {
                val id = page.memo.id
                shelf.write(PAGE + id, page)
                // Only the files the memo still has: an older version of the document goes.
                val now = page.attachments.mapNotNull { it.versionId } + listOfNotNull(page.memo.document?.versionId)
                val files =
                    index.entries[id]
                        ?.files
                        .orEmpty()
                        .intersect(now.toSet())
                shelf.store(index.copy(entries = index.entries + (id to SavedMemo(clock.now(), files, page.memo.document?.versionId))))
            }
        }

    /** The server no longer lets the person read it. */
    suspend fun drop(memoId: String) = shelf.use { index -> shelf.store(index.copy(entries = index.entries - memoId)) }

    /** The saved file, for a memo that is itself still readable. */
    suspend fun file(
        memoId: String,
        versionId: String,
    ): VaultFile? =
        shelf.use { index ->
            if (versionId in shelf.readable(index)[memoId]?.files.orEmpty()) vault.open(FILE + versionId) else null
        }

    /** Writes a file as it arrives and opens it. It stays only when its memo is saved. */
    suspend fun receive(
        memoId: String,
        versionId: String,
        fill: suspend (VaultWriter) -> Unit,
    ): VaultFile? {
        val keep = shelf.use { index -> index.days > 0 && memoId in index.entries }
        val name = (if (keep) FILE else PASSING) + versionId
        withContext(shelf.work) {
            vault.write(name).use {
                fill(it)
                it.finish()
            }
        }
        return shelf.use { index ->
            index.entries[memoId]?.takeIf { keep }?.let { entry ->
                val added = entry.copy(files = entry.files + versionId)
                shelf.store(index.copy(entries = index.entries + (memoId to added)))
            }
            vault.open(name)
        }
    }
}
