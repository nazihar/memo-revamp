package com.memo.app.decide

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.memo.app.R
import com.memo.app.look.BigButton
import com.memo.app.look.ButtonKind
import com.memo.app.look.Heading
import com.memo.app.look.Look
import com.memo.app.look.OnlyDirectTouches
import com.memo.app.look.rememberFullSheet

/** "Confirm it is you" with the six-digit code (board 8). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CodeSheet(
    code: String,
    wrong: Boolean,
    busy: Boolean,
    label: String,
    onType: (String) -> Unit,
    onSend: () -> Unit,
    onClose: () -> Unit,
    kind: ButtonKind = ButtonKind.PRIMARY,
    problem: @Composable () -> Unit = {},
) {
    val sending by rememberUpdatedState(busy)
    ModalBottomSheet(onClose, sheetState = rememberFullSheet { !sending }, containerColor = Look.colours.ground) {
        OnlyDirectTouches()
        Column(
            Modifier.verticalScroll(rememberScrollState()).imePadding().padding(start = 20.dp, end = 20.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Heading(stringResource(R.string.confirm_title))
            Text(stringResource(R.string.code_text), style = Look.text, color = Look.colours.quiet)
            CodeField(code, onType, onSend, wrong, !busy)
            problem()
            BigButton(label, onSend, Modifier.fillMaxWidth(), kind, R.drawable.ic_check, code.length == CODE_LENGTH || busy, busy)
            BigButton(stringResource(R.string.cancel), onClose, Modifier.fillMaxWidth(), enabled = !busy)
            Text(
                stringResource(R.string.code_changes),
                Modifier.fillMaxWidth(),
                style = Look.small,
                color = Look.colours.quiet,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/** Six boxes that are one field: pasting, filling in and reading aloud work as in any other (board 8). */
@Composable
fun CodeField(
    code: String,
    onType: (String) -> Unit,
    onDone: () -> Unit,
    wrong: Boolean,
    enabled: Boolean,
) = Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    val label = stringResource(R.string.code_label)
    val problem = stringResource(R.string.code_wrong)
    val field = remember { FocusRequester() }
    val state = rememberTextFieldState(code)
    LaunchedEffect(Unit) { field.requestFocus() }
    val known by rememberUpdatedState(code)
    // Emptying the field below is not typing: it must not take the message about the wrong code away.
    LaunchedEffect(state) { snapshotFlow { state.text.toString() }.collect { if (it != known) onType(it) } }
    // A wrong code is emptied for the next one.
    LaunchedEffect(code) { if (state.text.toString() != code) state.setTextAndPlaceCursorAtEnd(code) }
    BasicTextField(
        state,
        Modifier.fillMaxWidth().focusRequester(field).semantics {
            contentDescription = label
            contentType = ContentType.SmsOtpCode
            if (wrong) error(problem)
        },
        enabled = enabled,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
        inputTransformation = DigitsOnly,
        onKeyboardAction = { onDone() },
        lineLimits = TextFieldLineLimits.SingleLine,
        decorator = { Boxes(code, wrong) },
    )
    if (wrong) {
        Text(
            problem,
            Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            style = Look.small,
            color = Look.colours.danger.words,
        )
    }
}

/** Whatever is pasted, only its digits count: "407 216" is a code too. */
private val DigitsOnly =
    InputTransformation {
        val digits = asCharSequence().filter(Char::isDigit).take(CODE_LENGTH)
        if (!digits.contentEquals(asCharSequence())) replace(0, length, digits)
    }

/** Digits run from left to right in every language. */
@Composable
private fun Boxes(
    code: String,
    wrong: Boolean,
) = CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
    val c = Look.colours
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(9.dp, Alignment.CenterHorizontally)) {
        repeat(CODE_LENGTH) { index ->
            val (line, width) =
                when {
                    wrong -> c.danger.words to 1.dp
                    index == code.length -> c.info.words to 2.dp
                    else -> c.fieldLine to 1.dp
                }
            Box(
                Modifier
                    .weight(1f, fill = false)
                    .widthIn(min = 40.dp)
                    .heightIn(min = 56.dp)
                    .border(width, line, RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) { Text(code.getOrNull(index)?.toString().orEmpty(), style = Look.heading, color = c.words) }
        }
    }
}
