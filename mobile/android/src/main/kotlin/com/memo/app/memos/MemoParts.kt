package com.memo.app.memos

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.memo.app.R
import com.memo.app.Route
import com.memo.app.look.Badge
import com.memo.app.look.BoxLine
import com.memo.app.look.Boxed
import com.memo.app.look.Line
import com.memo.app.look.Look
import com.memo.app.look.rememberWords
import com.memo.core.memos.ActionKind
import com.memo.core.memos.Attachment
import com.memo.core.memos.MemoPage
import com.memo.core.memos.SheetEntry

/** The attachments (board 7). One the person may not see says so, and nothing else about it. */
@Composable
fun AttachmentList(
    page: MemoPage,
    onOpen: (Route) -> Unit,
) = Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 14.dp)) {
    val words = rememberWords()
    if (page.attachments.isEmpty()) {
        Text(stringResource(R.string.no_attachments), style = Look.text, color = Look.colours.quiet)
    } else {
        Boxed {
            page.attachments.forEachIndexed { index, file ->
                if (index > 0) Line()
                val fileId = file.fileId
                val versionId = file.versionId
                if (file.restricted || fileId == null || versionId == null) {
                    BoxLine(
                        stringResource(R.string.restricted_file),
                        R.drawable.ic_lock,
                        detail = stringResource(R.string.restricted_file_text),
                    )
                } else {
                    val (icon, kind) = fileLook(file)
                    val title = file.title ?: kind
                    BoxLine(
                        title,
                        icon,
                        detail = listOfNotNull(kind, file.sizeBytes?.let(words::size)).joined(),
                        onClick = { onOpen(Route.File(page.memo.id, fileId, versionId, title)) },
                    )
                }
            }
        }
    }
}

private class FileLook(
    @param:DrawableRes val icon: Int,
    val kind: String,
) {
    operator fun component1() = icon

    operator fun component2() = kind
}

@Composable
private fun fileLook(file: Attachment): FileLook {
    val type = file.mediaType.orEmpty()
    return when {
        type == "application/pdf" -> FileLook(R.drawable.ic_file_text, "PDF")
        type.startsWith("image/") -> FileLook(R.drawable.ic_image, stringResource(R.string.kind_picture))
        "spreadsheet" in type || "excel" in type -> FileLook(R.drawable.ic_file_spreadsheet, "Excel")
        "wordprocessing" in type || "msword" in type -> FileLook(R.drawable.ic_file_text, "Word")
        "presentation" in type || "powerpoint" in type -> FileLook(R.drawable.ic_file_text, "PowerPoint")
        else -> FileLook(R.drawable.ic_file_text, stringResource(R.string.kind_file))
    }
}

/** Every decision and remark, the newest first, by round (board 7). */
@Composable
fun NoteSheet(page: MemoPage) =
    LazyColumn(Modifier.fillMaxSize()) {
        if (page.sheet.isEmpty()) {
            item {
                Text(stringResource(R.string.no_remarks), Modifier.padding(20.dp), style = Look.text, color = Look.colours.quiet)
            }
        }
        page.sheet.forEach { round ->
            item { GroupTitle(stringResource(R.string.round, round.round)) }
            items(round.entries) { Entry(it, page.me) }
        }
    }

@Composable
private fun Entry(
    entry: SheetEntry,
    me: String,
) = Row(
    Modifier.padding(horizontal = 20.dp, vertical = 9.dp).height(IntrinsicSize.Min),
    horizontalArrangement = Arrangement.spacedBy(13.dp),
) {
    val c = Look.colours
    VerticalDivider(Modifier.fillMaxHeight(), thickness = 3.dp, color = c.neutral.line)
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            val name = if (entry.by.id == me) stringResource(R.string.you) else entry.by.name
            Text(name, style = Look.small.copy(fontWeight = FontWeight.SemiBold), color = c.words)
            entry.actingFor?.let { Text(stringResource(R.string.acting_for, it.name), style = Look.small, color = c.quiet) }
            Did(entry, me)
            if (entry.correction) Badge(stringResource(R.string.correction), c.neutral)
            if (entry.corrected) Badge(stringResource(R.string.corrected), c.warn)
        }
        Text(rememberWords().moment(entry.at), style = Look.small, color = c.quiet)
        val remark = entry.remark
        if (!remark.isNullOrBlank()) {
            Text(
                remark,
                Modifier.padding(top = 4.dp),
                style = Look.text,
                color = if (entry.corrected) c.quiet else c.words,
            )
        }
        entry.reason?.let {
            Text(stringResource(R.string.correction_reason, it), style = Look.small, color = c.quiet)
        }
    }
}

@Composable
private fun Did(
    entry: SheetEntry,
    me: String,
) {
    val c = Look.colours
    when (entry.kind) {
        ActionKind.APPROVE -> {
            Badge(stringResource(R.string.done_approve), c.ok, icon = R.drawable.ic_check)
        }

        ActionKind.RECOMMEND -> {
            Badge(stringResource(R.string.done_recommend), c.ok, icon = R.drawable.ic_check)
        }

        ActionKind.RETURN -> {
            Badge(stringResource(R.string.done_return), c.warn, icon = R.drawable.ic_undo_2)
        }

        ActionKind.REJECT -> {
            Badge(stringResource(R.string.done_reject), c.danger, icon = R.drawable.ic_circle_x)
        }

        else -> {
            val words = didWords(entry.kind) ?: return
            val you = stringResource(R.string.you_inline)
            val to = entry.to.joinToString(", ") { if (it.id == me) you else it.name }.ifEmpty { stringResource(R.string.someone) }
            Text(stringResource(words, to), style = Look.small, color = c.quiet)
        }
    }
}

private fun didWords(kind: ActionKind): Int? =
    when (kind) {
        ActionKind.SUBMIT -> R.string.did_submit
        ActionKind.RESUBMIT -> R.string.did_resubmit
        ActionKind.WITHDRAW -> R.string.did_withdraw
        ActionKind.SEND_BACK -> R.string.did_send_back
        ActionKind.FORWARD -> R.string.did_forward
        ActionKind.DELEGATE -> R.string.did_delegate
        ActionKind.ASK -> R.string.did_ask
        ActionKind.ANSWER -> R.string.did_answer
        ActionKind.REFER -> R.string.did_refer
        ActionKind.OPINION -> R.string.did_opinion
        ActionKind.RECUSE -> R.string.did_recuse
        ActionKind.RECALL -> R.string.did_recall
        ActionKind.FORUM_DECIDED -> R.string.did_forum
        ActionKind.NOTE -> R.string.did_note
        else -> null
    }
