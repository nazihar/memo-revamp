package com.memo.app.memos

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.memos.Decision
import com.memo.core.memos.Memo
import com.memo.core.memos.MemoPage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Why a decision was not sent: the memo is on screen again as it is now (board 12). */
enum class MemoNotice { CHANGED, NOT_YOURS }

data class MemoState(
    val memoId: String? = null,
    val page: MemoPage? = null,
    val loading: Boolean = false,
    val problem: AppException? = null,
    val notice: MemoNotice? = null,
    /** What was written for the decision that was not sent is there when it is started again. */
    val remarkKept: Boolean = false,
    /** Sent, but no answer came: "Not sent yet" (board 4). */
    val unsent: Decision? = null,
    val sending: Boolean = false,
    /** A small action, such as taking the task, did not work. */
    val failed: AppException? = null,
) {
    /** The person may no longer read it, or it is not there. */
    val gone: Boolean get() = problem?.problem == AppProblem.NOT_FOUND || problem?.problem == AppProblem.REFUSED

    /** The page is what the server says now, so its buttons can be used. */
    val fresh: Boolean get() = page != null && page.savedAt == null && problem == null
}

/** The memo whose pages are open: only one at a time. */
class MemoModel(
    private val core: MemoCore,
) : ViewModel() {
    private val current = MutableStateFlow(MemoState())
    val state: StateFlow<MemoState> = current

    fun open(memoId: String) {
        if (current.value.memoId != memoId) current.value = MemoState(memoId)
        reload()
    }

    fun reload() {
        val memoId = current.value.memoId ?: return
        viewModelScope.launch { read(memoId) }
    }

    /** The memo as the server has it now, after a decision was refused: say why nothing was sent. */
    suspend fun readAfterRefusal(decision: Decision) {
        val memo = read(decision.memoId)
        val stillTheirs = memo != null && decision.kind in memo.choices
        change(decision.memoId) {
            it.copy(notice = if (stillTheirs) MemoNotice.CHANGED else MemoNotice.NOT_YOURS, remarkKept = decision.remark.isNotBlank())
        }
    }

    fun notConfirmed(decision: Decision) = change(decision.memoId) { it.copy(unsent = decision.copy(unconfirmed = true)) }

    fun startWriting() = current.update { it.copy(notice = null, failed = null) }

    fun sending(now: Boolean) = current.update { it.copy(sending = now) }

    fun failed(e: AppException) = current.update { it.copy(failed = e) }

    fun settled(memoId: String) = change(memoId) { it.copy(unsent = null, notice = null) }

    /** Takes a task that others can act on too, or gives it back. */
    fun claim(take: Boolean) {
        val state = current.value
        val task = state.page?.memo?.myTask
        if (state.memoId == null || task == null || state.sending) return
        sending(true)
        viewModelScope.launch {
            try {
                if (take) core.decisions.claim(task.id) else core.decisions.release(task.id)
            } catch (e: AppException) {
                change(state.memoId) { it.copy(failed = e) }
            }
            sending(false)
            read(state.memoId)
        }
    }

    private suspend fun read(memoId: String): Memo? {
        change(memoId) { it.copy(loading = true) }
        return try {
            val page = core.memos.page(memoId)
            val unsent = if (page.savedAt == null) core.decisions.notConfirmed(page.memo) else current.value.unsent
            change(memoId) { it.copy(page = page, loading = false, problem = null, unsent = unsent) }
            page.memo
        } catch (e: AppException) {
            // A page that is on screen stays there, unless the person may no longer read it.
            change(memoId) {
                val next = it.copy(loading = false, problem = e)
                if (next.gone) next.copy(page = null, unsent = null) else next
            }
            null
        }
    }

    /** An answer about a memo that is no longer the open one changes nothing on screen. */
    private fun change(
        memoId: String,
        change: (MemoState) -> MemoState,
    ) = current.update { if (it.memoId == memoId) change(it) else it }
}
