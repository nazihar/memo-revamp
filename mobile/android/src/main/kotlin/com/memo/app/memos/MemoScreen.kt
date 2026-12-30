package com.memo.app.memos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import com.memo.app.R
import com.memo.app.Route
import com.memo.app.look.Bar
import com.memo.app.look.BigButton
import com.memo.app.look.BoxLine
import com.memo.app.look.Boxed
import com.memo.app.look.ButtonKind
import com.memo.app.look.EmptyPart
import com.memo.app.look.Heading
import com.memo.app.look.Line
import com.memo.app.look.Look
import com.memo.app.look.Note
import com.memo.app.look.StatusBadge
import com.memo.app.look.Waiting
import com.memo.app.look.Words
import com.memo.app.look.rememberWords
import com.memo.app.look.strong
import com.memo.core.memos.Decision
import com.memo.core.memos.DecisionKind
import com.memo.core.memos.Memo
import com.memo.core.memos.MemoPage
import com.memo.core.memos.MemoStatus
import com.memo.core.memos.RecordState
import com.memo.core.memos.Step
import com.memo.core.memos.StepOutcome
import com.memo.core.memos.StepState
import com.memo.core.memos.TaskRole

/** A memo on a phone (boards 3, 4, 8, 12 and 13). */
@Composable
fun MemoScreen(
    state: MemoState,
    actions: MemoActions,
    onBack: () -> Unit,
) {
    val page = state.page
    Column(Modifier.fillMaxSize()) {
        Bar(page?.memo?.reference ?: stringResource(R.string.memo_without_number), onBack = onBack)
        MemoOrWhy(state, actions, Modifier.weight(1f)) { shown ->
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(13.dp),
            ) {
                MemoNotes(state, actions.again)
                MemoHead(shown)
                AskedNote(shown)
                ReturnedNotes(shown)
                Parts(shown, actions.open)
                if (shown.memo.progress.isNotEmpty() && shown.memo.status.moving) WhoApproves(shown)
                if (shown.memo.status.moving) LatestRemark(shown)
            }
        }
        if (state.fresh && page != null) ActionBar(page.memo, state.sending, actions)
    }
}

private val MemoStatus.moving get() = this == MemoStatus.IN_REVIEW || this == MemoStatus.OTHER

/** The memo, or the reason there is none to show. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MemoOrWhy(
    state: MemoState,
    actions: MemoActions,
    modifier: Modifier = Modifier,
    content: @Composable (MemoPage) -> Unit,
) {
    val page = state.page
    when {
        page != null -> {
            PullToRefreshBox(state.loading, actions.reload, modifier) { content(page) }
        }

        state.gone -> {
            EmptyPart(R.drawable.ic_lock, stringResource(R.string.memo_gone), stringResource(R.string.memo_gone_text), modifier)
        }

        state.problem != null -> {
            EmptyPart(R.drawable.ic_wifi_off, stringResource(R.string.memo_failed), rememberWords().problem(state.problem), modifier) {
                BigButton(stringResource(R.string.try_again), actions.reload, Modifier.fillMaxWidth())
            }
        }

        else -> {
            Waiting(modifier)
        }
    }
}

/** What happened to a decision, above the memo; and that this is the phone's own copy. */
@Composable
fun MemoNotes(
    state: MemoState,
    onAgain: (Decision) -> Unit,
) {
    val words = rememberWords()
    val page = state.page ?: return
    val savedAt = page.savedAt
    if (savedAt != null) {
        val text = stringResource(R.string.saved_copy, words.moment(savedAt, inline = true))
        Note(AnnotatedString(text), R.drawable.ic_wifi_off)
    }
    when (state.notice) {
        MemoNotice.CHANGED -> {
            Note(
                strong(stringResource(R.string.changed_title), withRemark(stringResource(R.string.changed_text), state.remarkKept)),
                R.drawable.ic_refresh_cw,
                tone = Look.colours.warn,
            )
        }

        MemoNotice.NOT_YOURS -> {
            val rest = listOfNotNull(whoDecided(page, words), stringResource(R.string.not_yours_text)).joinToString(" ")
            Note(strong(stringResource(R.string.not_yours_title), rest), R.drawable.ic_users)
        }

        null -> {}
    }
    state.failed?.let { Note(AnnotatedString(words.problem(it)), R.drawable.ic_triangle_alert, tone = Look.colours.danger) }
    val unsent = state.unsent
    if (unsent != null) {
        Note(
            strong(stringResource(R.string.not_sent_title), notConfirmed(unsent)),
            R.drawable.ic_wifi_off,
            tone = Look.colours.warn,
        )
        BigButton(
            stringResource(R.string.try_again),
            { onAgain(unsent) },
            Modifier.fillMaxWidth(),
            ButtonKind.PRIMARY,
            busy = state.sending,
        )
    }
}

@Composable
private fun notConfirmed(decision: Decision): String {
    val what =
        when (decision.kind) {
            DecisionKind.APPROVE -> R.string.not_sent_approval
            DecisionKind.RECOMMEND -> R.string.not_sent_recommendation
            else -> R.string.not_sent_text
        }
    return withRemark(stringResource(what), decision.remark.isNotBlank())
}

/** Says that the remark is kept, when there is one. */
@Composable
private fun withRemark(
    text: String,
    kept: Boolean,
) = if (kept) "$text ${stringResource(R.string.remark_kept)}" else text

/** "Kamal Hossain approved it at 9:38 AM.", from the step decided last. */
@Composable
private fun whoDecided(
    page: MemoPage,
    words: Words,
): String? {
    val step =
        page.memo.progress
            .filter { it.actedAt != null }
            .maxByOrNull { it.actedAt!! }
    val at = step?.actedAt
    val by = step?.actedBy
    val sentence =
        when (step?.outcome) {
            StepOutcome.APPROVED -> R.string.did_approve_at
            StepOutcome.RECOMMENDED -> R.string.did_recommend_at
            StepOutcome.RETURNED -> R.string.did_return_at
            StepOutcome.REJECTED -> R.string.did_reject_at
            else -> null
        }
    return if (at == null || by == null || sentence == null) {
        null
    } else {
        stringResource(sentence, if (by.id == page.me) stringResource(R.string.you) else by.name, words.since(at))
    }
}

@Composable
private fun MemoHead(page: MemoPage) {
    val memo = page.memo
    val words = rememberWords()
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        FlowRow(
            Modifier.padding(bottom = 3.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            StatusBadge(memo.status)
            WhenLine(page, words)
        }
        Heading(memo.subject)
        val author = memo.initiator
        if (author != null && author.id != page.me) {
            val from = memo.originUnit?.let { stringResource(R.string.name_and_place, author.name, it.name) } ?: author.name
            Text(stringResource(R.string.memo_from, from), style = Look.text, color = Look.colours.quiet)
        }
    }
}

/** Beside the status: when it ended, when it came back, or when it is due. */
@Composable
private fun WhenLine(
    page: MemoPage,
    words: Words,
) {
    val memo = page.memo
    val endedAt = memo.endedAt
    val dueAt = memo.dueAt
    val (text, colour) =
        when {
            endedAt != null -> {
                words.moment(endedAt) to Look.colours.quiet
            }

            memo.status == MemoStatus.RETURNED -> {
                page.latestRemark()?.let { words.day(it.at) } to Look.colours.quiet
            }

            dueAt != null -> {
                words.due(dueAt).let { (due, said) ->
                    said to
                        if (due.overdue) Look.colours.danger.words else Look.colours.quiet
                }
            }

            else -> {
                null to Look.colours.quiet
            }
        }
    if (text != null) Text(text, style = Look.small, color = colour)
}

@Composable
fun AskedNote(page: MemoPage) {
    val asked = page.asked ?: return
    val lead = if (page.memo.myTask?.role == TaskRole.OPINION) R.string.asked_opinion else R.string.asked_question
    Note(
        strong(stringResource(lead, asked.by.name), stringResource(R.string.quoted, asked.text)),
        R.drawable.ic_message_circle_question_mark,
    )
}

@Composable
fun ReturnedNotes(page: MemoPage) {
    if (page.memo.status != MemoStatus.RETURNED) return
    page.latestRemark()?.let {
        Note(
            strong("${it.by.name}:", stringResource(R.string.quoted, it.remark.orEmpty())),
            R.drawable.ic_reply,
            tone = Look.colours.warn,
        )
    }
    if (page.memo.choices.any { it == DecisionKind.RESUBMIT }) {
        Note(AnnotatedString(stringResource(R.string.change_on_web)), R.drawable.ic_globe)
    }
}

@Composable
private fun LatestRemark(page: MemoPage) {
    val entry = page.latestRemark() ?: return
    Note(AnnotatedString(stringResource(R.string.row_said, entry.by.name, entry.remark.orEmpty())), R.drawable.ic_reply)
}

/** The lines that open the document, the final record, the attachments and the note sheet. */
@Composable
private fun Parts(
    page: MemoPage,
    onOpen: (Route) -> Unit,
) {
    val memo = page.memo
    val words = rememberWords()
    Boxed {
        val document = memo.document
        if (document == null) {
            BoxLine(stringResource(R.string.memo_no_document), R.drawable.ic_file_text)
        } else {
            val version = stringResource(R.string.version, document.number)
            val pages = page.documentPages?.let { words.count(R.plurals.pages, it) }
            BoxLine(
                stringResource(R.string.memo_document),
                R.drawable.ic_file_text,
                detail = listOfNotNull(pages, version).joined(),
                onClick = { onOpen(documentRoute(memo)) },
            )
        }
        if (memo.rendition == RecordState.READY) {
            Line()
            val title = stringResource(R.string.memo_record)
            BoxLine(
                title,
                R.drawable.ic_archive,
                detail = stringResource(R.string.memo_record_text),
                onClick = { onOpen(Route.File(memo.id, "", "", title)) },
            )
        }
        Line()
        val files = page.attachments.size
        BoxLine(
            stringResource(R.string.memo_attachments),
            R.drawable.ic_paperclip,
            detail = if (files == 0) stringResource(R.string.no_attachments) else words.count(R.plurals.saved_files, files),
            onClick = if (files == 0) null else ({ onOpen(Route.Attachments(memo.id)) }),
        )
        Line()
        val remarks = remarksOf(page)
        BoxLine(
            stringResource(R.string.memo_notes),
            R.drawable.ic_message_square_text,
            detail = if (remarks == 0) stringResource(R.string.no_remarks) else words.count(R.plurals.remarks, remarks),
            onClick = { onOpen(Route.Sheet(memo.id)) },
        )
    }
}

internal fun remarksOf(page: MemoPage) = page.sheet.sumOf { round -> round.entries.count { !it.remark.isNullOrBlank() } }

/** The document's own page: its title is the word "Document", which the page writes itself. */
internal fun documentRoute(memo: Memo) = Route.File(memo.id, memo.document?.fileId.orEmpty(), memo.document?.versionId.orEmpty(), "")

@Composable
private fun WhoApproves(page: MemoPage) =
    Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
        Text(
            stringResource(R.string.who_approves),
            Modifier.semantics { heading() },
            style = Look.title,
            color = Look.colours.words,
        )
        Steps(page)
    }

/** The steps in order: who decided and when, whose turn it is, who comes after. */
@Composable
fun Steps(page: MemoPage) {
    val steps = page.memo.progress
    val next = steps.firstOrNull { it.state == StepState.UPCOMING }
    Boxed {
        steps.forEachIndexed { index, step ->
            if (index > 0) Line()
            BoxLine(stepTitle(step, page.me), stepIcon(step.state), detail = stepDetail(step, page.me, step === next))
        }
    }
}

@Composable
private fun stepTitle(
    step: Step,
    me: String,
): String {
    val people = step.actedBy?.let { listOf(it) } ?: step.who
    return when {
        step.forum != null -> {
            step.forum!!.name
        }

        people.isEmpty() -> {
            step.title
        }

        else -> {
            val you = stringResource(R.string.you)
            people.joinToString(", ") { if (it.id == me) you else it.name }
        }
    }
}

private fun stepIcon(state: StepState) =
    when (state) {
        StepState.DONE -> R.drawable.ic_circle_check
        StepState.CURRENT -> R.drawable.ic_circle_dot
        StepState.RETURNED -> R.drawable.ic_undo_2
        StepState.REJECTED, StepState.STOPPED -> R.drawable.ic_circle_x
        else -> R.drawable.ic_clock
    }

@Composable
private fun stepDetail(
    step: Step,
    me: String,
    next: Boolean,
): String {
    val words = rememberWords()
    val at = step.actedAt?.let { words.moment(it, inline = true) }.orEmpty()
    return when (step.state) {
        StepState.CURRENT -> {
            val yours = step.who.any { it.id == me }
            stringResource(if (yours) R.string.step_your_turn else R.string.step_now, step.ordinal, step.of)
        }

        StepState.DONE -> {
            stringResource(if (step.outcome == StepOutcome.RECOMMENDED) R.string.step_recommended else R.string.step_approved, at)
        }

        StepState.RETURNED -> {
            stringResource(R.string.step_returned, at)
        }

        StepState.REJECTED -> {
            stringResource(R.string.step_rejected, at)
        }

        StepState.STOPPED -> {
            stringResource(R.string.step_stopped)
        }

        StepState.NOT_REACHED -> {
            stringResource(R.string.step_not_reached)
        }

        else -> {
            stringResource(if (next) R.string.step_next else R.string.step_later)
        }
    }.trim()
}
