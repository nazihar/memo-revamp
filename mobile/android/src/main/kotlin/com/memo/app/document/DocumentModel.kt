package com.memo.app.document

import android.app.Application
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.memo.app.Route
import com.memo.app.look.Loaded
import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException
import kotlin.time.Duration.Companion.seconds

private val FIRST_WAIT = 2.seconds
private val LONGEST_WAIT = 15.seconds

/** The document or attachment being read. Only one is open at a time, and it closes with its page. */
class DocumentModel(
    private val core: MemoCore,
    private val app: Application,
    private val work: CoroutineDispatcher = Dispatchers.IO,
) : ViewModel() {
    private val current = MutableStateFlow(Loaded<Pages>())
    private var route: Route.File? = null
    private var opening: Job? = null
    val pages: StateFlow<Loaded<Pages>> = current

    fun open(file: Route.File) {
        if (route == file && current.value.problem == null) return
        close()
        route = file
        read(file)
    }

    fun again() {
        route?.let(::read)
    }

    fun close() {
        opening?.cancel()
        route = null
        current.value.value?.close()
        current.value = Loaded()
    }

    override fun onCleared() = close()

    /** While the server still prepares it, asks again by itself, a little later each time (board 13). */
    private fun read(file: Route.File) {
        opening?.cancel()
        current.value = Loaded(loading = true)
        opening =
            viewModelScope.launch {
                var wait = FIRST_WAIT
                while (true) {
                    val next = attempt(file)
                    current.value = next
                    if (next.problem?.problem != AppProblem.NOT_READY) return@launch
                    delay(wait)
                    wait = (wait * 2).coerceAtMost(LONGEST_WAIT)
                }
            }
    }

    private suspend fun attempt(file: Route.File): Loaded<Pages> {
        var opened: Pages? = null
        return try {
            val readable =
                if (file.fileId.isEmpty()) {
                    core.documents.openRecord(file.memoId)
                } else {
                    core.documents.open(file.memoId, file.fileId, file.versionId)
                }
            withContext(work) { opened = pagesOf(app, readable) }
            Loaded(opened)
        } catch (e: CancellationException) {
            opened?.close()
            throw e
        } catch (e: AppException) {
            Loaded(problem = e)
        } catch (e: IOException) {
            Loaded(problem = AppException(AppProblem.INVALID, cause = e))
        } catch (e: SecurityException) {
            // A PDF with a password of its own.
            Loaded(problem = AppException(AppProblem.INVALID, cause = e))
        }
    }
}
