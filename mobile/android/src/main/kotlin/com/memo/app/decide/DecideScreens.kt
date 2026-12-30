package com.memo.app.decide

import android.graphics.BitmapFactory
import androidx.annotation.StringRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.memo.app.R
import com.memo.app.look.Bar
import com.memo.app.look.BigButton
import com.memo.app.look.Boxed
import com.memo.app.look.ButtonKind
import com.memo.app.look.Field
import com.memo.app.look.Heading
import com.memo.app.look.IconAction
import com.memo.app.look.Line
import com.memo.app.look.Look
import com.memo.app.look.Note
import com.memo.app.look.PersonLine
import com.memo.app.look.Sign
import com.memo.app.look.rememberFullSheet
import com.memo.app.look.rememberWords
import com.memo.app.look.strong
import com.memo.app.memos.WaitingLine
import com.memo.app.memos.labelOf
import com.memo.core.api.AppException
import com.memo.core.memos.DecisionKind
import com.memo.core.memos.DecisionTarget
import com.memo.core.memos.Memo
import com.memo.core.memos.MemoStatus
import com.memo.core.memos.Missing
import com.memo.core.memos.SendBackTarget
import com.memo.core.memos.StepState

/** Whether the decision needs a page of its own: choosing people or a step does (boards 8 and 12). */
val Draft.onPage: Boolean get() = decision.kind.target != DecisionTarget.NOBODY && !asksCode

/** A decision over the memo it is about (boards 4, 8 and 12). It cannot be swiped away while it is being sent. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DecideSheet(
    draft: Draft,
    actions: DecideActions,
) {
    if (draft.asksCode) {
        val kind = draft.decision.kind
        val label = stringResource(labelOf(kind))
        CodeSheet(draft.code, draft.codeWrong, draft.busy, label, actions.type, actions.sendWithCode, actions.close, toneOf(kind)) {
            Problem(draft.problem)
        }
        return
    }
    val busy by rememberUpdatedState(draft.busy)
    val state = rememberFullSheet { !busy }
    ModalBottomSheet(actions.close, sheetState = state, containerColor = Look.colours.ground) {
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(start = 20.dp, end = 20.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            DecisionForm(draft, actions)
        }
    }
}

/** The same as a page, when someone or a step has to be chosen. */
@Composable
fun DecidePage(
    draft: Draft,
    actions: DecideActions,
) = Column(Modifier.fillMaxSize()) {
    Bar(titleOf(draft), onBack = { if (!draft.busy) actions.close() })
    Column(
        Modifier
            .weight(1f)
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = 20.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(13.dp),
    ) {
        Lead(draft)
        if (draft.decision.kind.target == DecisionTarget.STEP) StepChoice(draft, actions.choose) else PeopleChoice(draft, actions)
        RemarkField(draft, actions.write)
        Problem(draft.problem)
        SendButton(draft, actions.send)
    }
}

@Composable
private fun ColumnScope.DecisionForm(
    draft: Draft,
    actions: DecideActions,
) {
    Heading(titleOf(draft))
    if (draft.needsSignature) {
        Note(
            strong(stringResource(R.string.signature_needed), stringResource(signatureHint(draft.decision.kind))),
            R.drawable.ic_signature,
            tone = Look.colours.warn,
        )
        BigButton(
            stringResource(R.string.open_on_web),
            actions.webSignature,
            Modifier.fillMaxWidth(),
            ButtonKind.PRIMARY,
            R.drawable.ic_globe,
        )
    } else {
        Lead(draft)
        RemarkField(draft, actions.write)
        if (draft.signatureChanged) {
            Note(AnnotatedString(stringResource(R.string.signature_changed)), R.drawable.ic_signature, tone = Look.colours.warn)
        }
        draft.signing?.let { OnTheMemo(it) }
        Problem(draft.problem)
        SendButton(draft, actions.send)
    }
    CancelButton(draft, actions.close)
}

@Composable
private fun CancelButton(
    draft: Draft,
    onClose: () -> Unit,
) = BigButton(stringResource(R.string.cancel), onClose, Modifier.fillMaxWidth(), enabled = !draft.busy)

@Composable
private fun Problem(problem: AppException?) {
    if (problem == null) return
    val text = if (problem.reason == BEING_EDITED) stringResource(R.string.being_edited) else rememberWords().problem(problem)
    Note(AnnotatedString(text), R.drawable.ic_triangle_alert, tone = Look.colours.danger)
}

@Composable
private fun SendButton(
    draft: Draft,
    onSend: () -> Unit,
) {
    val kind = draft.decision.kind
    val biometrics = kind.confirmed && draft.withBiometrics
    val label =
        when {
            biometrics && kind == DecisionKind.APPROVE -> R.string.approve_with
            biometrics -> R.string.recommend_with
            kind == DecisionKind.ANSWER -> R.string.act_send_answer
            else -> labelOf(kind)
        }
    val icon =
        when {
            biometrics -> R.drawable.ic_fingerprint_pattern
            kind.confirmed -> R.drawable.ic_check
            kind == DecisionKind.RETURN -> R.drawable.ic_reply
            else -> null
        }
    BigButton(stringResource(label), onSend, Modifier.fillMaxWidth(), toneOf(kind), icon, busy = draft.busy)
}

private fun toneOf(kind: DecisionKind) =
    when (kind) {
        DecisionKind.APPROVE, DecisionKind.RECOMMEND -> ButtonKind.APPROVE
        DecisionKind.RETURN, DecisionKind.SEND_BACK -> ButtonKind.WARN
        DecisionKind.REJECT, DecisionKind.WITHDRAW -> ButtonKind.DANGER
        else -> ButtonKind.PRIMARY
    }

@Composable
private fun RemarkField(
    draft: Draft,
    onWrite: (String) -> Unit,
) {
    val (label, hint) = remarkWords(draft.decision.kind)
    Field(
        stringResource(label),
        draft.decision.remark,
        onWrite,
        hint = stringResource(hint),
        problem = stringResource(R.string.missing_remark).takeIf { draft.missing == Missing.REMARK },
        lines = 3,
        enabled = !draft.busy,
    )
}

/** The signature, name and position an approval puts on the memo, as on the web. */
@Composable
private fun OnTheMemo(signing: Signing) =
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        val c = Look.colours
        val preview = signing.preview
        Text(stringResource(R.string.on_the_memo), style = Look.label, color = c.words)
        Boxed {
            Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                val picture =
                    remember(signing) {
                        signing.picture?.let { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() }
                    }
                if (picture != null) {
                    // Signatures are dark ink on nothing: on a dark page the ink turns light.
                    val ink = if (c.dark) ColorFilter.colorMatrix(INVERTED) else null
                    Image(picture, stringResource(R.string.your_signature), Modifier.height(62.dp), colorFilter = ink)
                }
                val name = preview.actingFor?.let { "${preview.name} ${stringResource(R.string.acting_for, it)}" } ?: preview.name
                val position = preview.position
                Text(
                    if (position == null) name else stringResource(R.string.name_and_place, name, position),
                    style = Look.small.copy(fontWeight = FontWeight.Medium),
                    color = c.words,
                )
            }
        }
    }

@Suppress("MagicNumber")
private val INVERTED =
    ColorMatrix(floatArrayOf(-1f, 0f, 0f, 0f, 255f, 0f, -1f, 0f, 0f, 255f, 0f, 0f, -1f, 0f, 255f, 0f, 0f, 0f, 1f, 0f))

/** Who looks at it again (board 12). */
@Composable
private fun StepChoice(
    draft: Draft,
    onChoose: (String) -> Unit,
) = Boxed(Modifier.selectableGroup()) {
    draft.memo.sendBackTargets.forEachIndexed { index, step ->
        if (index > 0) Line()
        StepLine(step, step.stepId == draft.decision.stepId) { onChoose(step.stepId) }
    }
}

@Composable
private fun StepLine(
    step: SendBackTarget,
    chosen: Boolean,
    onChoose: () -> Unit,
) = Row(
    Modifier
        .fillMaxWidth()
        .selectable(chosen, role = Role.RadioButton, onClick = onChoose)
        .heightIn(min = 56.dp)
        .padding(horizontal = 14.dp, vertical = 10.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    RadioButton(chosen, onClick = null)
    Column {
        Text(step.holder.name, style = Look.text.copy(fontWeight = FontWeight.Medium), color = Look.colours.words)
        step.name?.let { Text(it, style = Look.small, color = Look.colours.quiet) }
    }
}

/** Typing a name and choosing from who is found (board 8). */
@Composable
private fun PeopleChoice(
    draft: Draft,
    actions: DecideActions,
) {
    val several = draft.decision.kind.target == DecisionTarget.PEOPLE
    if (draft.people.isNotEmpty()) {
        Boxed {
            draft.people.forEachIndexed { index, person ->
                if (index > 0) Line()
                PersonLine(person.name, person.position) {
                    val label = stringResource(R.string.remove_person, person.name)
                    IconAction(R.drawable.ic_x, label, { actions.remove(person) })
                }
            }
        }
    }
    val max = if (several) DecisionKind.PEOPLE_MAX else 1
    if (draft.people.size < max) {
        Field(
            stringResource(R.string.to),
            draft.name,
            actions.look,
            hint = stringResource(R.string.to_hint),
            problem = stringResource(R.string.missing_person).takeIf { draft.missing == Missing.PERSON },
            enabled = !draft.busy,
        )
    }
    if (several) {
        Text(
            stringResource(R.string.chosen_of, draft.people.size, DecisionKind.PEOPLE_MAX),
            style = Look.small,
            color = Look.colours.quiet,
        )
    }
    val found = draft.found ?: return
    if (found.isEmpty()) {
        Text(stringResource(R.string.nobody_found), style = Look.small, color = Look.colours.quiet)
    } else {
        Boxed {
            found.forEachIndexed { index, person ->
                if (index > 0) Line()
                PersonLine(person.name, person.position, Modifier.clickable(role = Role.Button) { actions.add(person) })
            }
        }
    }
}

/** What the decision does, in a sentence. */
@Composable
private fun Lead(draft: Draft) {
    val memo = draft.memo
    val text =
        when (val kind = draft.decision.kind) {
            DecisionKind.APPROVE, DecisionKind.RECOMMEND -> {
                val version = memo.document?.let { stringResource(R.string.lead_version, it.number) }
                listOfNotNull(version, whoIsNext(memo)).joinToString(" ")
            }

            DecisionKind.OPINION -> {
                val holder = memo.holders.firstOrNull()?.name
                if (holder == null) stringResource(R.string.lead_opinion) else stringResource(R.string.lead_opinion_for, holder)
            }

            else -> {
                stringResource(leadOf(kind))
            }
        }
    if (text.isNotEmpty()) Text(text, style = Look.text, color = Look.colours.quiet)
}

@Composable
private fun whoIsNext(memo: Memo): String? {
    val now = memo.progress.firstOrNull { it.state == StepState.CURRENT } ?: return null
    val next = memo.progress.firstOrNull { it.ordinal > now.ordinal && it.state == StepState.UPCOMING }
    val who = next?.forum?.name ?: next?.who?.joinToString(", ") { it.name }?.ifEmpty { null }
    return when {
        next == null -> stringResource(R.string.lead_last).takeIf { now.ordinal == now.of }
        else -> stringResource(R.string.lead_next, who ?: next.title)
    }
}

@StringRes
private fun leadOf(kind: DecisionKind): Int =
    when (kind) {
        DecisionKind.RETURN -> R.string.lead_return
        DecisionKind.REJECT -> R.string.lead_reject
        DecisionKind.SEND_BACK -> R.string.lead_send_back
        DecisionKind.ASK -> R.string.lead_ask
        DecisionKind.REFER -> R.string.lead_refer
        DecisionKind.FORWARD -> R.string.lead_forward
        DecisionKind.DELEGATE -> R.string.lead_delegate
        DecisionKind.RECUSE -> R.string.lead_recuse
        DecisionKind.ANSWER -> R.string.lead_answer
        DecisionKind.WITHDRAW -> R.string.lead_withdraw
        DecisionKind.RESUBMIT -> R.string.lead_resubmit
        DecisionKind.APPROVE, DecisionKind.RECOMMEND, DecisionKind.OPINION -> R.string.lead_opinion
    }

@Composable
private fun titleOf(draft: Draft): String {
    val memo = draft.memo
    val name = memo.reference ?: stringResource(R.string.this_memo)
    return when (draft.decision.kind) {
        DecisionKind.APPROVE -> stringResource(R.string.title_approve, name)
        DecisionKind.RECOMMEND -> stringResource(R.string.title_recommend, name)
        DecisionKind.RETURN -> stringResource(R.string.title_return, memo.initiator?.name ?: stringResource(R.string.its_author))
        DecisionKind.REJECT -> stringResource(R.string.title_reject, name)
        DecisionKind.SEND_BACK -> stringResource(R.string.title_send_back, name)
        DecisionKind.ASK -> stringResource(R.string.title_ask, name)
        DecisionKind.REFER -> stringResource(R.string.title_refer, name)
        DecisionKind.FORWARD -> stringResource(R.string.title_forward, name)
        DecisionKind.DELEGATE -> stringResource(R.string.title_delegate, name)
        DecisionKind.RECUSE -> stringResource(R.string.title_recuse, name)
        DecisionKind.OPINION -> stringResource(R.string.title_opinion, name)
        DecisionKind.ANSWER -> stringResource(R.string.title_answer, name)
        DecisionKind.WITHDRAW -> stringResource(R.string.title_withdraw)
        DecisionKind.RESUBMIT -> stringResource(R.string.title_resubmit)
    }
}

/** The remark's name and what to write there, by decision. */
private fun remarkWords(kind: DecisionKind): Pair<Int, Int> =
    when (kind) {
        DecisionKind.RETURN -> {
            R.string.remark_return to R.string.hint_return
        }

        DecisionKind.REJECT -> {
            R.string.remark_reject to R.string.hint_reject
        }

        DecisionKind.SEND_BACK -> {
            R.string.remark to R.string.hint_send_back
        }

        DecisionKind.ASK -> {
            R.string.remark_question to R.string.hint_ask
        }

        DecisionKind.REFER -> {
            R.string.remark to R.string.hint_refer
        }

        DecisionKind.FORWARD -> {
            R.string.remark to R.string.hint_forward
        }

        DecisionKind.DELEGATE -> {
            R.string.remark_optional to R.string.hint_delegate
        }

        DecisionKind.RECUSE -> {
            R.string.remark_interest to R.string.hint_recuse
        }

        DecisionKind.OPINION -> {
            R.string.remark_opinion to R.string.hint_opinion
        }

        DecisionKind.ANSWER -> {
            R.string.remark_answer to R.string.hint_answer
        }

        DecisionKind.APPROVE, DecisionKind.RECOMMEND, DecisionKind.WITHDRAW, DecisionKind.RESUBMIT -> {
            R.string.remark_optional to R.string.hint_note_sheet
        }
    }

/** Done, where the memo went, and what waits next (board 4). */
@Composable
fun DoneScreen(
    done: Done,
    onBack: () -> Unit,
    onNext: (String) -> Unit,
) = Column(Modifier.fillMaxSize()) {
    val next = done.next
    Column(
        Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 110.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Sign(R.drawable.ic_circle_check, size = 72.dp, colour = Look.colours.tick)
        Heading(stringResource(doneWord(done.kind)), textAlign = TextAlign.Center)
        val text = whereItWent(done.kind, done.memo)
        if (text != null) {
            Text(
                text,
                Modifier.padding(horizontal = 30.dp),
                style = Look.text,
                color = Look.colours.quiet,
                textAlign = TextAlign.Center,
            )
        }
        if (next != null) {
            Column(Modifier.padding(horizontal = 20.dp, vertical = 44.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                Text(stringResource(R.string.next_for_you), style = Look.label, color = Look.colours.words)
                Boxed { WaitingLine(next, onNext) }
            }
        }
    }
    Line()
    Row(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        BigButton(stringResource(R.string.back_to_memos), onBack, Modifier.weight(1f))
        if (next != null) {
            BigButton(stringResource(R.string.open_next), { onNext(next.memoId) }, Modifier.weight(1f), ButtonKind.PRIMARY)
        }
    }
}

@Composable
private fun whereItWent(
    kind: DecisionKind,
    memo: Memo,
): String? {
    val name = memo.reference ?: stringResource(R.string.this_memo)
    val with = memo.withForum ?: memo.holders.joinToString(", ") { it.name }.ifEmpty { null }
    return when {
        memo.endedAt != null -> {
            stringResource(endWord(memo.status), name)
        }

        with != null && (kind == DecisionKind.OPINION || kind == DecisionKind.ANSWER) -> {
            stringResource(
                R.string.done_opinion_read,
                with,
                name,
            )
        }

        with != null -> {
            stringResource(R.string.done_with, name, with)
        }

        else -> {
            null
        }
    }
}

@StringRes
private fun endWord(status: MemoStatus): Int =
    when (status) {
        MemoStatus.APPROVED -> R.string.done_approved
        MemoStatus.REJECTED -> R.string.done_rejected
        MemoStatus.WITHDRAWN -> R.string.done_withdrawn
        else -> R.string.done_ended
    }

@StringRes
private fun signatureHint(kind: DecisionKind): Int =
    if (kind == DecisionKind.RECOMMEND) R.string.signature_needed_recommend else R.string.signature_needed_text

@StringRes
private fun doneWord(kind: DecisionKind): Int =
    when (kind) {
        DecisionKind.APPROVE -> R.string.done_approve
        DecisionKind.RECOMMEND -> R.string.done_recommend
        DecisionKind.RETURN -> R.string.done_return
        DecisionKind.REJECT -> R.string.done_reject
        DecisionKind.SEND_BACK -> R.string.done_send_back
        DecisionKind.ASK -> R.string.done_ask
        DecisionKind.REFER -> R.string.done_refer
        DecisionKind.FORWARD -> R.string.done_forward
        DecisionKind.DELEGATE -> R.string.done_delegate
        DecisionKind.RECUSE -> R.string.done_recuse
        DecisionKind.OPINION -> R.string.done_opinion
        DecisionKind.ANSWER -> R.string.done_answer
        DecisionKind.WITHDRAW -> R.string.done_withdraw
        DecisionKind.RESUBMIT -> R.string.done_resubmit
    }
