package com.memo.app.memos

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.memo.app.R
import com.memo.app.look.Badge
import com.memo.app.look.DueBadge
import com.memo.app.look.Line
import com.memo.app.look.Look
import com.memo.app.look.StatusBadge
import com.memo.app.look.Words
import com.memo.app.look.rememberWords
import com.memo.core.memos.MemoRow
import com.memo.core.memos.MemoStatus
import com.memo.core.memos.SavedParts
import com.memo.core.memos.WaitingAction
import com.memo.core.memos.WaitingRow

private val MARKED = Color(0xFFFEF08A)

/** The row of every list: what it is about and when, the subject, then the number and the person. */
@Composable
private fun ListRow(
    what: String,
    subject: AnnotatedString,
    under: String,
    selected: Boolean,
    onOpen: (() -> Unit)?,
    end: @Composable () -> Unit,
) {
    val c = Look.colours
    Column(
        Modifier
            .fillMaxWidth()
            .then(if (selected) Modifier.background(c.info.ground) else Modifier)
            .drawBehind {
                if (!selected) return@drawBehind
                val width = 3.dp.toPx()
                val x = if (layoutDirection == LayoutDirection.Rtl) size.width - width / 2 else width / 2
                drawLine(c.info.words, start = center.copy(x, 0f), end = center.copy(x, size.height), strokeWidth = width)
            }.then(if (onOpen != null) Modifier.clickable(role = Role.Button, onClick = onOpen) else Modifier.alpha(OFF))
            .padding(horizontal = 20.dp, vertical = 13.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 22.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(what, Modifier.weight(1f), style = Look.small, color = c.quiet)
            end()
        }
        Text(subject, style = Look.title, color = c.words)
        if (under.isNotEmpty()) Text(under, style = Look.small, color = c.quiet)
    }
    Line()
}

private const val OFF = 0.6f

/** One line of "Waiting for you". [saved] is given when there is no connection: what of it this phone holds. */
@Composable
fun WaitingLine(
    row: WaitingRow,
    onOpen: (String) -> Unit,
    selected: Boolean = false,
    offline: Boolean = false,
    saved: SavedParts? = null,
    marked: String = "",
) {
    val words = rememberWords()
    val subject = row.subject ?: stringResource(R.string.row_restricted)
    val open = if (row.canOpen && (!offline || saved != null)) ({ onOpen(row.memoId) }) else null
    val person =
        when {
            row.action == WaitingAction.CHANGE_AND_RESUBMIT && row.from != null && !row.remark.isNullOrBlank() -> {
                stringResource(R.string.row_said, row.from.orEmpty(), row.remark.orEmpty())
            }

            else -> {
                listOfNotNull(row.reference, row.from).joined()
            }
        }
    val under =
        when {
            !offline -> person
            saved != null -> listOfNotNull(row.reference, savedText(saved, words)).joined()
            else -> stringResource(R.string.not_opened)
        }
    ListRow(stringResource(actionLabel(row.action)), marking(subject, marked), under, selected, open) {
        if (!offline) {
            WaitingEnd(row, words)
        } else if (saved != null) {
            Badge(stringResource(R.string.on_this_phone), Look.colours.neutral, icon = R.drawable.ic_arrow_down_to_line)
        }
    }
}

/** When it came back, or when it is due. */
@Composable
private fun WaitingEnd(
    row: WaitingRow,
    words: Words,
) {
    val dueAt = row.dueAt
    if (row.action == WaitingAction.CHANGE_AND_RESUBMIT) {
        Quiet(stringResource(R.string.row_sent_back, words.day(row.at, inline = true)))
    } else if (dueAt != null) {
        DueBadge(dueAt, words) { Quiet(it) }
    }
}

@Composable
private fun savedText(
    saved: SavedParts,
    words: Words,
): String {
    val document = stringResource(R.string.saved_document).takeIf { saved.document }
    val files = saved.files.takeIf { it > 0 }?.let { words.count(R.plurals.saved_files, it) }
    return when {
        document != null && files != null -> stringResource(R.string.saved_and, document, files)
        else -> document ?: files.orEmpty()
    }
}

/** One line of Ongoing: who has it, and for how long. */
@Composable
fun OngoingLine(
    row: MemoRow,
    onOpen: (String) -> Unit,
    selected: Boolean = false,
    marked: String = "",
) = ListRow(whereIs(row, rememberWords()), marking(row.subject, marked), under(row), selected, { onOpen(row.memoId) }) {
    if (row.status == MemoStatus.RETURNED) StatusBadge(row.status)
}

/** One line of Ended: when, and how. */
@Composable
fun EndedLine(
    row: MemoRow,
    onOpen: (String) -> Unit,
    selected: Boolean = false,
    marked: String = "",
) = ListRow(rememberWords().day(row.since), marking(row.subject, marked), under(row), selected, { onOpen(row.memoId) }) {
    StatusBadge(row.status)
}

@Composable
private fun whereIs(
    row: MemoRow,
    words: Words,
): String {
    val who = row.with.joinToString(", ")
    val forum = row.withForum
    val days = words.daysAgo(row.since)
    return when {
        row.status == MemoStatus.RETURNED -> stringResource(R.string.row_sent_back_to, row.author.orEmpty())
        forum != null -> stringResource(R.string.row_with, forum)
        who.isEmpty() -> stringResource(R.string.status_in_review)
        days < 1 -> stringResource(R.string.row_with, who)
        else -> pluralStringResource(R.plurals.row_with_days, days, who, days)
    }
}

@Composable
private fun under(row: MemoRow): String =
    listOfNotNull(row.reference, if (row.mine) stringResource(R.string.row_yours) else row.author).joined()

@Composable
private fun Quiet(text: String) = Text(text, style = Look.small, color = Look.colours.quiet)

internal fun List<String>.joined(): String = filter { it.isNotBlank() }.joinToString(" · ")

internal fun actionLabel(action: WaitingAction): Int =
    when (action) {
        WaitingAction.APPROVE -> R.string.action_approve
        WaitingAction.RECOMMEND -> R.string.action_recommend
        WaitingAction.GIVE_OPINION -> R.string.action_give_opinion
        WaitingAction.ANSWER -> R.string.action_answer
        WaitingAction.CHANGE_AND_RESUBMIT -> R.string.action_resubmit
        WaitingAction.OTHER -> R.string.action_other
    }

/** The searched words marked in a subject. */
internal fun marking(
    text: String,
    marked: String,
): AnnotatedString =
    buildAnnotatedString {
        var from = 0
        while (marked.isNotEmpty()) {
            val at = text.indexOf(marked, from, ignoreCase = true)
            if (at < 0) break
            append(text.substring(from, at))
            withStyle(SpanStyle(background = MARKED, color = Color.Black)) { append(text.substring(at, at + marked.length)) }
            from = at + marked.length
        }
        append(text.substring(from))
    }
