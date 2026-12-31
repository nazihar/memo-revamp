package com.memo.app.memos

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.memo.app.R
import com.memo.app.look.BigButton
import com.memo.app.look.BoxLine
import com.memo.app.look.ButtonKind
import com.memo.app.look.Line
import com.memo.app.look.Look
import com.memo.app.look.OnlyDirectTouches
import com.memo.app.look.rememberFullSheet
import com.memo.core.memos.DecisionKind
import com.memo.core.memos.DecisionPlace
import com.memo.core.memos.Memo

private const val LARGE_LETTERS = 1.5f

/** The buttons at the bottom of a memo and of its document (boards 3, 8 and 12). */
@Composable
fun ActionBar(
    memo: Memo,
    busy: Boolean,
    actions: MemoActions,
) {
    if (!canAct(memo)) return
    Column {
        Line()
        val around = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp)
        val between = Arrangement.spacedBy(10.dp)
        // With large letters the words would break inside the buttons: they go one under the other.
        if (LocalDensity.current.fontScale >= LARGE_LETTERS) {
            Column(around, between, Alignment.CenterHorizontally) { ActionButtons(memo, busy, actions, Modifier.fillMaxWidth()) }
        } else {
            Row(around, between, Alignment.CenterVertically) { ActionButtons(memo, busy, actions, Modifier.weight(1f)) }
        }
    }
}

internal fun canAct(memo: Memo) = memo.choices.isNotEmpty() || canClaim(memo) || canRelease(memo)

private fun canClaim(memo: Memo) = memo.myTask?.let { it.shared && it.claimedBy == null } == true

private fun canRelease(memo: Memo) = memo.choices.isNotEmpty() && memo.myTask?.let { it.shared && it.claimedBy != null } == true

/** The main buttons, each with [modifier], and ⋯ for the rest. Only what the server allows on this memo now. */
@Composable
fun ActionButtons(
    memo: Memo,
    busy: Boolean,
    actions: MemoActions,
    modifier: Modifier = Modifier,
) {
    var more by rememberSaveable(memo.id) { mutableStateOf(false) }
    val choices = memo.choices
    val main = choices.filter { it.place == DecisionPlace.MAIN || it.place == DecisionPlace.RETURN }
    // An author's own choices have the buttons only when there is nothing to decide.
    val buttons = main.sortedBy { it.place == DecisionPlace.MAIN }.ifEmpty { choices.filter { it.place == DecisionPlace.AUTHOR } }
    val rest = choices - buttons.toSet()
    buttons.forEach { kind ->
        BigButton(
            stringResource(labelOf(kind)),
            { actions.decide(kind) },
            modifier,
            buttonOf(kind),
            R.drawable.ic_check.takeIf { kind.confirmed },
            enabled = !busy,
        )
    }
    if (rest.isNotEmpty() || canClaim(memo) || canRelease(memo)) {
        OutlinedIconButton({ more = true }, Modifier.size(50.dp), enabled = !busy, border = BorderStroke(1.dp, Look.colours.buttonLine)) {
            Icon(painterResource(R.drawable.ic_ellipsis_vertical), stringResource(R.string.more), Modifier.size(20.dp), Look.colours.words)
        }
    }
    if (more) MoreMenu(memo, rest, actions) { more = false }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MoreMenu(
    memo: Memo,
    kinds: List<DecisionKind>,
    actions: MemoActions,
    onClose: () -> Unit,
) = ModalBottomSheet(
    onClose,
    sheetState = rememberFullSheet(),
    containerColor = Look.colours.ground,
) {
    OnlyDirectTouches()
    Column(Modifier.verticalScroll(rememberScrollState()).padding(start = 6.dp, end = 6.dp, bottom = 18.dp)) {
        kinds.forEachIndexed { index, kind ->
            if (index > 0) Line()
            val (icon, hint) = menuOf(kind)
            BoxLine(
                stringResource(labelOf(kind)),
                icon,
                detail = hint?.let { stringResource(it) },
                colour = if (kind == DecisionKind.REJECT) Look.colours.danger.words else Look.colours.words,
                onClick = {
                    onClose()
                    actions.decide(kind)
                },
                end = {},
            )
        }
        if (canClaim(memo) || canRelease(memo)) {
            if (kinds.isNotEmpty()) Line()
            val claim = canClaim(memo)
            BoxLine(
                stringResource(if (claim) R.string.act_claim else R.string.act_release),
                if (claim) R.drawable.ic_user_check else R.drawable.ic_users,
                detail = stringResource(if (claim) R.string.act_claim_hint else R.string.act_release_hint),
                onClick = {
                    onClose()
                    actions.claim(claim)
                },
                end = {},
            )
        }
    }
}

@StringRes
internal fun labelOf(kind: DecisionKind): Int =
    when (kind) {
        DecisionKind.APPROVE -> R.string.action_approve
        DecisionKind.RECOMMEND -> R.string.action_recommend
        DecisionKind.OPINION -> R.string.act_opinion
        DecisionKind.ANSWER -> R.string.act_answer
        DecisionKind.RETURN -> R.string.act_return
        DecisionKind.REJECT -> R.string.act_reject
        DecisionKind.SEND_BACK -> R.string.act_send_back
        DecisionKind.ASK -> R.string.act_ask
        DecisionKind.REFER -> R.string.act_refer
        DecisionKind.FORWARD -> R.string.act_forward
        DecisionKind.DELEGATE -> R.string.act_delegate
        DecisionKind.RECUSE -> R.string.act_recuse
        DecisionKind.WITHDRAW -> R.string.act_withdraw
        DecisionKind.RESUBMIT -> R.string.act_resubmit
    }

private fun buttonOf(kind: DecisionKind) =
    when {
        kind.confirmed -> ButtonKind.APPROVE
        kind.place == DecisionPlace.MAIN || kind == DecisionKind.RESUBMIT -> ButtonKind.PRIMARY
        else -> ButtonKind.PLAIN
    }

private class MenuLook(
    @param:DrawableRes val icon: Int,
    @param:StringRes val hint: Int?,
) {
    operator fun component1() = icon

    operator fun component2() = hint
}

private fun menuOf(kind: DecisionKind): MenuLook =
    when (kind) {
        DecisionKind.REJECT -> MenuLook(R.drawable.ic_circle_x, R.string.act_reject_hint)
        DecisionKind.SEND_BACK -> MenuLook(R.drawable.ic_undo_2, R.string.act_send_back_hint)
        DecisionKind.ASK -> MenuLook(R.drawable.ic_message_circle_question_mark, R.string.act_ask_hint)
        DecisionKind.REFER -> MenuLook(R.drawable.ic_messages_square, R.string.act_refer_hint)
        DecisionKind.FORWARD -> MenuLook(R.drawable.ic_forward, R.string.act_forward_hint)
        DecisionKind.DELEGATE -> MenuLook(R.drawable.ic_user_check, R.string.act_delegate_hint)
        DecisionKind.RECUSE -> MenuLook(R.drawable.ic_hand, R.string.act_recuse_hint)
        else -> MenuLook(R.drawable.ic_undo_2, null)
    }
