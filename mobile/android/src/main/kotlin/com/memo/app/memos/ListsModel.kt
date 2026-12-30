package com.memo.app.memos

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.memo.app.look.Loaded
import com.memo.app.look.load
import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.memos.MemoRow
import com.memo.core.memos.MemoRows
import com.memo.core.memos.SearchResults
import com.memo.core.memos.WaitingList
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds

enum class MemoListKind { WAITING, ONGOING, ENDED }

/** The person stopped typing for this long: now search. */
private val PAUSE = 300.milliseconds
private const val MINE = 3

/** The three lists of the Memos tab (boards 2, 6 and 11). */
class ListsModel(
    private val core: MemoCore,
) : ViewModel() {
    private val waitingNow = MutableStateFlow(Loaded<WaitingList>())
    private val mineNow = MutableStateFlow(Loaded<List<MemoRow>>())
    private val ongoingNow = MutableStateFlow(Loaded<MemoRows>())
    private val endedNow = MutableStateFlow(Loaded<MemoRows>())
    private val shown = MutableStateFlow(MemoListKind.WAITING)
    private var more: Job? = null

    val waiting: StateFlow<Loaded<WaitingList>> = waitingNow
    val mine: StateFlow<Loaded<List<MemoRow>>> = mineNow
    val ongoing: StateFlow<Loaded<MemoRows>> = ongoingNow
    val ended: StateFlow<Loaded<MemoRows>> = endedNow
    val kind: StateFlow<MemoListKind> = shown

    fun show(kind: MemoListKind) {
        shown.value = kind
        refresh(kind)
    }

    /** Reads the list on screen again, and what the tab counts. */
    fun refresh() {
        refresh(MemoListKind.WAITING)
        if (shown.value != MemoListKind.WAITING) refresh(shown.value)
    }

    fun nextRows(kind: MemoListKind) {
        val list = if (kind == MemoListKind.ONGOING) ongoingNow else endedNow
        val cursor = list.value.value?.next
        if (cursor == null || list.value.loading) return
        more?.cancel()
        more =
            viewModelScope.launch {
                try {
                    val page = if (kind == MemoListKind.ONGOING) core.lists.ongoing(cursor) else core.lists.ended(cursor)
                    list.update { now ->
                        // Read again from the top meanwhile, and it ends elsewhere: these rows do not follow it.
                        val rows = now.value?.takeIf { it.next == cursor } ?: return@update now
                        now.copy(value = MemoRows(rows.rows + page.rows, page.next))
                    }
                } catch (e: AppException) {
                    list.update { it.copy(problem = e) }
                }
            }
    }

    private fun refresh(kind: MemoListKind) {
        when (kind) {
            MemoListKind.WAITING -> {
                load(waitingNow) {
                    core.lists.waiting().also { if (it.rows.isEmpty() && it.savedAt == null) readMine() }
                }
            }

            MemoListKind.ONGOING -> {
                load(ongoingNow) { core.lists.ongoing(null) }
            }

            MemoListKind.ENDED -> {
                load(endedNow) { core.lists.ended(null) }
            }
        }
    }

    private fun readMine() = load(mineNow) { core.lists.mineInProgress(MINE) }
}

/** Searching the three lists by subject and number (board 11). */
class SearchModel(
    private val core: MemoCore,
) : ViewModel() {
    private val typed = MutableStateFlow("")
    private val found = MutableStateFlow(Loaded<Pair<String, SearchResults>>())
    private var running: Job? = null

    val text: StateFlow<String> = typed

    /** The results with the words they are for. */
    val results: StateFlow<Loaded<Pair<String, SearchResults>>> = found

    fun type(text: String) {
        typed.value = text
        search(PAUSE.takeIf { text.isNotBlank() })
    }

    fun again() = search(null)

    private fun search(after: Duration?) {
        running?.cancel()
        val words = typed.value.trim()
        if (words.isEmpty()) {
            found.value = Loaded()
            return
        }
        running =
            viewModelScope.launch {
                after?.let { delay(it) }
                found.update { it.copy(loading = true, problem = null) }
                try {
                    found.value = Loaded(words to core.lists.search(words))
                } catch (e: AppException) {
                    found.value = Loaded(problem = e)
                }
            }
    }
}
