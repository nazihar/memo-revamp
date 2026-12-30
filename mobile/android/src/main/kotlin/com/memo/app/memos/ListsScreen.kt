package com.memo.app.memos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.memo.app.R
import com.memo.app.look.Bar
import com.memo.app.look.BigButton
import com.memo.app.look.EmptyPart
import com.memo.app.look.IconAction
import com.memo.app.look.Line
import com.memo.app.look.Loaded
import com.memo.app.look.Look
import com.memo.app.look.Note
import com.memo.app.look.Sign
import com.memo.app.look.Waiting
import com.memo.app.look.strong
import com.memo.core.memos.MemoRow
import com.memo.core.memos.MemoRows
import com.memo.core.memos.WaitingList

/** The Memos tab. [selected] is the memo open beside it on a tablet, where the first tab's name is short. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ListsScreen(
    model: ListsModel,
    savedDays: Int,
    onSearch: () -> Unit,
    onOpen: (String) -> Unit,
    selected: String? = null,
    narrow: Boolean = false,
) {
    val kind by model.kind.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxSize()) {
        Bar(stringResource(R.string.tab_memos)) {
            IconAction(R.drawable.ic_search, stringResource(R.string.search), onSearch)
        }
        PrimaryTabRow(kind.ordinal, containerColor = Look.colours.ground, contentColor = Look.colours.words) {
            MemoListKind.entries.forEach { one ->
                Tab(one == kind, { model.show(one) }, unselectedContentColor = Look.colours.quiet) {
                    Text(
                        stringResource(tabLabel(one, narrow)),
                        Modifier.padding(vertical = 13.dp, horizontal = 2.dp),
                        style = Look.label,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
        when (kind) {
            MemoListKind.WAITING -> WaitingPage(model, savedDays, selected, onOpen)
            MemoListKind.ONGOING -> RowsPage(model, kind, selected, onOpen)
            MemoListKind.ENDED -> RowsPage(model, kind, selected, onOpen)
        }
    }
}

private fun tabLabel(
    kind: MemoListKind,
    narrow: Boolean,
) = when (kind) {
    MemoListKind.WAITING -> if (narrow) R.string.list_waiting_short else R.string.list_waiting
    MemoListKind.ONGOING -> R.string.list_ongoing
    MemoListKind.ENDED -> R.string.list_ended
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WaitingPage(
    model: ListsModel,
    savedDays: Int,
    selected: String?,
    onOpen: (String) -> Unit,
) {
    val list by model.waiting.collectAsStateWithLifecycle()
    val mine by model.mine.collectAsStateWithLifecycle()
    val value = list.value
    PullToRefreshBox(list.loading && value != null, model::refresh, Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize()) {
            // The list came from the phone, or the last try to read it again failed: either way there is no connection.
            val offline = value != null && (value.savedAt != null || list.offline)
            if (offline) item(key = "offline") { OfflineNote(savedDays) }
            when {
                list.first -> item { Waiting() }
                value == null -> item { ListFailed(model::refresh) }
                value.rows.isEmpty() -> nothingWaiting(mine.value.orEmpty(), onOpen)
                else -> waitingRows(value, offline, selected, onOpen)
            }
        }
    }
}

private fun LazyListScope.waitingRows(
    list: WaitingList,
    offline: Boolean,
    selected: String?,
    onOpen: (String) -> Unit,
) = items(list.rows, key = { it.id }) {
    WaitingLine(it, onOpen, it.memoId == selected, offline, list.saved[it.memoId])
}

private fun LazyListScope.nothingWaiting(
    mine: List<MemoRow>,
    onOpen: (String) -> Unit,
) {
    item {
        EmptyPart(
            R.drawable.ic_circle_check,
            stringResource(R.string.nothing_waiting),
            stringResource(R.string.nothing_waiting_text),
            colour = Look.colours.tick,
        )
    }
    if (mine.isNotEmpty()) {
        item { GroupTitle(stringResource(R.string.your_memos_in_progress), strong = true) }
        item { Line() }
        items(mine, key = { it.memoId }) { OngoingLine(it, onOpen) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RowsPage(
    model: ListsModel,
    kind: MemoListKind,
    selected: String?,
    onOpen: (String) -> Unit,
) {
    val source = if (kind == MemoListKind.ONGOING) model.ongoing else model.ended
    val list: Loaded<MemoRows> by source.collectAsStateWithLifecycle()
    val value = list.value
    PullToRefreshBox(list.loading && value != null, model::refresh, Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize()) {
            if (value != null && list.offline) item(key = "offline") { NoConnection() }
            when {
                list.first -> {
                    item { Waiting() }
                }

                value == null -> {
                    item { ListFailed(model::refresh) }
                }

                value.rows.isEmpty() -> {
                    item { NoRows(kind) }
                }

                else -> {
                    items(value.rows, key = { it.memoId }) {
                        if (kind == MemoListKind.ONGOING) {
                            OngoingLine(it, onOpen, it.memoId == selected)
                        } else {
                            EndedLine(it, onOpen, it.memoId == selected)
                        }
                    }
                }
            }
            val next = value?.next
            if (next != null && list.problem == null) {
                item(key = "more") {
                    // Also once a refresh has ended: it may end in the same place.
                    LaunchedEffect(next, list.loading) { model.nextRows(kind) }
                    Waiting()
                }
            }
        }
    }
}

@Composable
private fun NoRows(kind: MemoListKind) =
    if (kind == MemoListKind.ONGOING) {
        EmptyPart(R.drawable.ic_inbox, stringResource(R.string.nothing_ongoing), stringResource(R.string.nothing_ongoing_text))
    } else {
        EmptyPart(R.drawable.ic_inbox, stringResource(R.string.nothing_ended), stringResource(R.string.nothing_ended_text))
    }

@Composable
fun ListFailed(onAgain: () -> Unit) =
    EmptyPart(R.drawable.ic_wifi_off, stringResource(R.string.list_failed), stringResource(R.string.list_failed_text)) {
        BigButton(stringResource(R.string.try_again), onAgain, Modifier.fillMaxWidth().padding(horizontal = 26.dp, vertical = 10.dp))
    }

@Composable
fun OfflineNote(days: Int) =
    Note(
        strong(
            stringResource(R.string.offline_title),
            if (days > 0) pluralStringResource(R.plurals.offline_text, days, days) else stringResource(R.string.offline_decisions),
        ),
        R.drawable.ic_wifi_off,
        Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
    )

@Composable
private fun NoConnection() =
    Note(
        strong(stringResource(R.string.offline_title), stringResource(R.string.list_failed_text)),
        R.drawable.ic_wifi_off,
        Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
    )

@Composable
fun GroupTitle(
    text: String,
    strong: Boolean = false,
) = Text(
    text,
    Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 6.dp).semantics { heading() },
    style = if (strong) Look.title else Look.small.copy(fontWeight = FontWeight.SemiBold),
    color = if (strong) Look.colours.words else Look.colours.quiet,
)

@Composable
fun SearchScreen(
    model: SearchModel,
    onBack: () -> Unit,
    onOpen: (String) -> Unit,
    selected: String? = null,
) {
    val text by model.text.collectAsStateWithLifecycle()
    val found by model.results.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxSize()) {
        SearchBar(text, model::type, model::again, onBack)
        val results = found.value
        when {
            found.problem != null -> {
                ListFailed(model::again)
            }

            results == null -> {
                if (found.loading) Waiting()
            }

            results.second.nothing -> {
                EmptyPart(
                    R.drawable.ic_search_x,
                    stringResource(R.string.search_none, results.first),
                    stringResource(R.string.search_none_text),
                )
            }

            else -> {
                val (words, lists) = results
                LazyColumn(Modifier.fillMaxSize()) {
                    if (lists.waiting.isNotEmpty()) item { GroupTitle(stringResource(R.string.list_waiting)) }
                    items(lists.waiting, key = { "w${it.id}" }) { WaitingLine(it, onOpen, it.memoId == selected, marked = words) }
                    if (lists.ongoing.isNotEmpty()) item { GroupTitle(stringResource(R.string.list_ongoing)) }
                    items(lists.ongoing, key = { "o${it.memoId}" }) { OngoingLine(it, onOpen, it.memoId == selected, words) }
                    if (lists.ended.isNotEmpty()) item { GroupTitle(stringResource(R.string.list_ended)) }
                    items(lists.ended, key = { "e${it.memoId}" }) { EndedLine(it, onOpen, it.memoId == selected, words) }
                }
            }
        }
    }
}

@Composable
private fun SearchBar(
    text: String,
    onType: (String) -> Unit,
    onSearch: () -> Unit,
    onBack: () -> Unit,
) {
    val label = stringResource(R.string.search)
    val field = remember { FocusRequester() }
    val focus = LocalFocusManager.current
    // The keyboard comes with the page, not again when the person returns to it from a memo.
    LaunchedEffect(Unit) { if (text.isEmpty()) field.requestFocus() }
    Row(
        Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 6.dp, bottom = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconAction(R.drawable.ic_arrow_left, stringResource(R.string.back), onBack)
        OutlinedTextField(
            text,
            onType,
            Modifier
                .weight(1f)
                .heightIn(min = 48.dp)
                .focusRequester(field)
                .semantics { contentDescription = label },
            textStyle = Look.text,
            placeholder = { Text(label, style = Look.text) },
            leadingIcon = { Sign(R.drawable.ic_search, size = 18.dp) },
            trailingIcon = {
                if (text.isNotEmpty()) IconAction(R.drawable.ic_x, stringResource(R.string.search_clear), { onType("") })
            },
            singleLine = true,
            shape = RoundedCornerShape(10.dp),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions =
                KeyboardActions(
                    onSearch = {
                        focus.clearFocus()
                        onSearch()
                    },
                ),
        )
    }
}
