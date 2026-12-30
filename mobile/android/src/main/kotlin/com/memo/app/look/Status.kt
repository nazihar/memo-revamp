package com.memo.app.look

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import com.memo.app.R
import com.memo.core.memos.MemoStatus
import kotlin.time.Instant

/** A memo's status in the web's words, colours and icons. */
@Composable
fun StatusBadge(
    status: MemoStatus,
    modifier: Modifier = Modifier,
) {
    val c = Look.colours
    val (label, tone, icon) =
        when (status) {
            MemoStatus.DRAFT, MemoStatus.DISCARDED -> Triple(R.string.status_draft, c.neutral, null)
            MemoStatus.IN_REVIEW -> Triple(R.string.status_in_review, c.info, null)
            MemoStatus.RETURNED -> Triple(R.string.status_returned, c.warn, R.drawable.ic_undo_2)
            MemoStatus.APPROVED -> Triple(R.string.status_approved, c.ok, R.drawable.ic_circle_check)
            MemoStatus.REJECTED -> Triple(R.string.status_rejected, c.danger, R.drawable.ic_circle_x)
            MemoStatus.WITHDRAWN -> Triple(R.string.status_withdrawn, c.neutral, null)
            MemoStatus.CANCELLED -> Triple(R.string.status_cancelled, c.neutral, null)
            MemoStatus.CLOSED -> Triple(R.string.status_closed, c.neutral, null)
            MemoStatus.OTHER -> return
        }
    Badge(stringResource(label), tone, modifier, icon)
}

/** Red when overdue, amber for today and tomorrow; other dates are plain words beside the row. */
@Composable
fun DueBadge(
    at: Instant,
    words: Words,
    plain: @Composable (String) -> Unit,
) {
    val (due, text) = words.due(at)
    when {
        due.overdue -> Badge(text, Look.colours.danger, icon = R.drawable.ic_triangle_alert)
        due.soon -> Badge(text, Look.colours.warn, icon = R.drawable.ic_clock)
        else -> plain(text)
    }
}
