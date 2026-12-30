package com.memo.core.memos

import com.memo.core.api.Api
import com.memo.core.api.AppException
import com.memo.core.api.Call
import com.memo.core.api.coreJson
import com.memo.core.connect.ServerClock
import com.memo.core.saved.Saved
import com.memo.core.saved.SavedNotes
import com.memo.core.saved.orNothing
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable

private const val PAGE_SIZE = 100
private const val ROWS = 50
private const val SEARCH_ROWS = 20

/** More than this waiting at once is read on the web: 500 tasks. */
private const val WAITING_PAGES = 5

// The server's own defaults are smaller, so these are always sent.
@OptIn(ExperimentalSerializationApi::class)
@Serializable
private data class InboxQuery(
    @EncodeDefault val sort: String = "DUE",
    @EncodeDefault val limit: Int = PAGE_SIZE,
    val cursor: String? = null,
    val q: String? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
private data class MemoQuery(
    val view: String,
    @EncodeDefault val limit: Int = ROWS,
    val cursor: String? = null,
    val q: String? = null,
    val parts: List<String>? = null,
)

/** The three lists of the Memos tab, in the web's order and words, and searching them. */
class MemoLists internal constructor(
    private val api: Api,
    private val saved: Saved,
    private val notes: SavedNotes,
    private val clock: ServerClock,
) {
    /** "Waiting for you", most urgent first. Offline: the list as it was last read. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun waiting(): WaitingList =
        orSaved({ notes.waiting()?.copy(saved = saved.parts()) }) {
            val list = readWaiting(q = null)
            orNothing { notes.keepWaiting(list.copy(savedAt = clock.now())) }
            list.copy(saved = orNothing { saved.parts() }.orEmpty())
        }

    /** Memos the person has a part in that are still moving. Pass [MemoRows.next] for more. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun ongoing(after: String?): MemoRows = rows(MemoQuery("ONGOING", cursor = after))

    @Throws(AppException::class, CancellationException::class)
    suspend fun ended(after: String?): MemoRows = rows(MemoQuery("ENDED", cursor = after))

    /** The person's own memos that are still moving, the first few. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun mineInProgress(count: Int): List<MemoRow> =
        rows(MemoQuery("ONGOING", limit = count, parts = listOf("WROTE", "STARTED", "COAUTHORED"))).rows

    /** All three lists, by subject and number. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun search(text: String): SearchResults =
        coroutineScope {
            val q = text.trim()
            val waiting = async { readWaiting(q) }
            val ongoing = async { rows(MemoQuery("ONGOING", limit = SEARCH_ROWS, q = q)) }
            val ended = async { rows(MemoQuery("ENDED", limit = SEARCH_ROWS, q = q)) }
            SearchResults(waiting.await().rows, ongoing.await().rows, ended.await().rows)
        }

    private suspend fun readWaiting(q: String?): WaitingList =
        coroutineScope {
            val returned = async { mine(MemoQuery("RETURNED", limit = PAGE_SIZE, q = q)) }
            val tasks = mutableListOf<InboxItem>()
            var total = 0
            var cursor: String? = null
            var pages = 0
            do {
                val body = coreJson.encodeToString(InboxQuery(cursor = cursor, q = q))
                val page = api.post<InboxAnswer>("/api/v1/inbox/tasks/query", Call(body = body))
                tasks += page.items
                total = maxOf(total, page.total ?: tasks.size)
                cursor = page.nextCursor
            } while (cursor != null && ++pages < WAITING_PAGES)
            val back = returned.await()
            val rows = tasks.map { it.toRow() } + back.items.map { it.toReturnedRow() }
            WaitingList(rows.sortedWith(MOST_URGENT_FIRST), total + (back.total ?: back.items.size))
        }

    private suspend fun rows(query: MemoQuery) = mine(query).let { page -> MemoRows(page.items.map { it.toRow() }, page.nextCursor) }

    private suspend fun mine(query: MemoQuery): MyMemos = api.post("/api/v1/inbox/memos/query", Call(body = coreJson.encodeToString(query)))
}
