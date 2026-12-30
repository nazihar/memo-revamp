package com.memo.core.memos

import com.memo.core.api.Api
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.api.Call
import com.memo.core.saved.Saved
import io.ktor.http.parameters
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.Serializable

private const val PEOPLE = 20

@Serializable
private data class Me(
    val id: String,
)

/** A memo's page, from the server; without a connection, from what this phone saved. */
class Memos internal constructor(
    private val api: Api,
    private val saved: Saved,
) {
    private var me: String? = null

    /** A memo's page. Reading it from the server saves it on the phone; offline, the saved copy is shown. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun page(memoId: String): MemoPage =
        orSaved({ saved.page(memoId) }) {
            try {
                readPage(memoId).also { saved.keep(it) }
            } catch (e: AppException) {
                if (e.problem == AppProblem.NOT_FOUND || e.problem == AppProblem.REFUSED) saved.drop(memoId)
                throw e
            }
        }

    /** People to ask, forward to or delegate to. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun people(text: String): List<Colleague> {
        val query =
            parameters {
                append("q", text.trim())
                append("kind", "USERS")
                append("limit", "$PEOPLE")
            }
        return api.get<DirectoryAnswer>("/api/v1/directory/search", Call(query)).users.map { (person, position) ->
            val place = position?.let { listOfNotNull(it.title, it.unitName).filter(String::isNotBlank).joinToString(", ") }
            Colleague(person.id, person.displayName, place?.ifEmpty { null })
        }
    }

    internal fun forget() {
        me = null
    }

    private suspend fun readPage(memoId: String): MemoPage =
        coroutineScope {
            val path = "/api/v1/memos/$memoId"
            val attachments = async { api.get<List<Attachment>>("$path/attachments") }
            val history = async { api.get<List<HistoryRound>>("$path/history") }
            val notes = async { api.get<NoteSheetAnswer>("$path/notes") }
            val person = async { me ?: api.get<Me>("/api/v1/me").id.also { me = it } }
            val memo = api.get<Memo>(path)
            MemoPage(
                memo = memo,
                attachments = attachments.await().sortedBy { it.position },
                sheet = sheetOf(history.await(), notes.await().entries),
                asked = askedOf(memo.myTask?.role, history.await(), person.await()),
            )
        }
}

/** The saved copy when there is no connection, if there is one. */
internal suspend fun <T : Any> orSaved(
    copy: suspend () -> T?,
    read: suspend () -> T,
): T =
    try {
        read()
    } catch (e: AppException) {
        if (e.problem != AppProblem.OFFLINE) throw e
        copy() ?: throw e
    }
