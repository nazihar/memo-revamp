package com.memo.app.memos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.memo.app.R
import com.memo.app.Route
import com.memo.app.document.DocumentModel
import com.memo.app.document.DocumentPages
import com.memo.app.look.EmptyPart
import com.memo.app.look.Heading
import com.memo.app.look.Look
import com.memo.app.look.rememberWords
import com.memo.core.memos.MemoPage
import com.memo.core.memos.RecordState

private const val DOCUMENT = 0
private const val ATTACHMENTS = 1
private const val NOTE_SHEET = 2

/** A memo beside the list (board 5): its buttons above, its parts as tabs. */
@Composable
fun TabletMemo(
    state: MemoState,
    actions: MemoActions,
    documents: DocumentModel,
    startsAt: Route?,
) = MemoOrWhy(state, actions, Modifier.fillMaxSize()) { page ->
    // Turned from a phone's page of its own: the same part is open.
    val first =
        when (startsAt) {
            is Route.Attachments -> ATTACHMENTS
            is Route.Sheet -> NOTE_SHEET
            else -> DOCUMENT
        }
    var tab by rememberSaveable(page.memo.id) { mutableIntStateOf(first) }
    Column(Modifier.fillMaxSize()) {
        TabletHead(state, page, actions)
        Column(
            Modifier.padding(horizontal = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            MemoNotes(state, actions.again)
            AskedNote(page)
            ReturnedNotes(page)
        }
        val titles =
            listOf(
                stringResource(R.string.document),
                stringResource(R.string.memo_attachments_count, page.attachments.size),
                stringResource(R.string.memo_notes_count, remarksOf(page)),
                stringResource(R.string.who_approves),
            )
        PrimaryScrollableTabRow(tab, containerColor = Look.colours.ground, contentColor = Look.colours.words, edgePadding = 8.dp) {
            titles.forEachIndexed { index, title ->
                Tab(index == tab, { tab = index }, unselectedContentColor = Look.colours.quiet) {
                    Text(title, Modifier.padding(horizontal = 14.dp, vertical = 13.dp), style = Look.label)
                }
            }
        }
        Box(Modifier.weight(1f)) {
            when (tab) {
                DOCUMENT -> TabletDocument(page, documents, actions)
                ATTACHMENTS -> AttachmentList(page, actions.open)
                NOTE_SHEET -> NoteSheet(page)
                else -> Column(Modifier.verticalScroll(rememberScrollState()).padding(20.dp)) { Steps(page) }
            }
        }
    }
}

/** An ended memo shows its signed final record in the document's place: it holds the document and the note sheet. */
@Composable
private fun TabletDocument(
    page: MemoPage,
    documents: DocumentModel,
    actions: MemoActions,
) {
    val memo = page.memo
    val file =
        when {
            memo.rendition == RecordState.READY -> Route.File(memo.id, "", "", "")
            memo.document != null -> documentRoute(memo)
            else -> null
        }
    if (file == null) return EmptyPart(R.drawable.ic_file_text, stringResource(R.string.memo_no_document), "")
    val pages by documents.pages.collectAsStateWithLifecycle()
    LaunchedEffect(file) { documents.open(file) }
    DocumentPages(pages, rememberLazyListState(), documents::again, actions.web)
}

@Composable
private fun TabletHead(
    state: MemoState,
    page: MemoPage,
    actions: MemoActions,
) = Row(
    Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 16.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    val memo = page.memo
    val words = rememberWords()
    Column(Modifier.weight(1f)) {
        val from = memo.initiator?.let { stringResource(R.string.memo_from, it.name) }
        val due = memo.dueAt?.let { words.due(it).second }
        Text(listOfNotNull(memo.reference, from, due).joined(), style = Look.small, color = Look.colours.quiet)
        Heading(memo.subject)
    }
    if (state.fresh) ActionButtons(memo, state.sending, actions)
}
