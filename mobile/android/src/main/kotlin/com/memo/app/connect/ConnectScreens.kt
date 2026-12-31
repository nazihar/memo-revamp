package com.memo.app.connect

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.memo.app.R
import com.memo.app.look.BigButton
import com.memo.app.look.ButtonKind
import com.memo.app.look.Field
import com.memo.app.look.Heading
import com.memo.app.look.Look
import com.memo.app.look.Note
import com.memo.app.look.Saying
import com.memo.app.look.rememberWords
import com.memo.app.notifications.PhoneNotifications
import com.memo.app.notifications.rememberAskAndroid
import com.memo.core.api.AppProblem

/** The app's mark: an M on the primary colour. */
@Composable
fun Mark() =
    Box(
        Modifier.size(64.dp).background(Look.colours.primary, RoundedCornerShape(16.dp)).clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Text("M", fontSize = 30.sp, fontWeight = FontWeight.Bold, color = Look.colours.onPrimary)
    }

@Composable
fun AddressScreen(
    state: ConnectState,
    onType: (String) -> Unit,
    onScan: () -> Unit,
    onContinue: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 56.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Mark()
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Heading(stringResource(R.string.app_name))
            Text(stringResource(R.string.connect_lead), style = Look.text, color = Look.colours.quiet)
        }
        Column(Modifier.widthIn(max = 420.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            BigButton(
                stringResource(R.string.connect_scan),
                onScan,
                Modifier.fillMaxWidth(),
                ButtonKind.PRIMARY,
                R.drawable.ic_qr_code,
                enabled = !state.busy,
            )
            Text(
                stringResource(R.string.connect_or),
                Modifier.fillMaxWidth(),
                style = Look.small,
                color = Look.colours.quiet,
                textAlign = TextAlign.Center,
            )
            Field(
                label = stringResource(R.string.connect_address),
                value = state.address,
                onChange = onType,
                hint = stringResource(R.string.connect_address_example),
                problem = addressProblem(state),
                keyboard =
                    KeyboardOptions(
                        capitalization = KeyboardCapitalization.None,
                        autoCorrectEnabled = false,
                        keyboardType = KeyboardType.Uri,
                        imeAction = ImeAction.Go,
                    ),
                onKeyboard = KeyboardActions(onGo = { onContinue() }),
            )
            BigButton(stringResource(R.string.connect_continue), onContinue, Modifier.fillMaxWidth(), busy = state.busy)
        }
    }
}

@Composable
private fun addressProblem(state: ConnectState): String? {
    val words =
        when (state.trouble) {
            ConnectTrouble.NO_BROWSER -> {
                R.string.connect_no_browser
            }

            ConnectTrouble.NOT_FINISHED -> {
                R.string.connect_not_finished
            }

            null -> {
                when (state.problem) {
                    null -> return null
                    AppProblem.BAD_ADDRESS -> R.string.connect_not_address
                    AppProblem.OFFLINE -> R.string.connect_unreachable
                    AppProblem.SUSPENDED -> R.string.connect_suspended
                    AppProblem.NOT_MEMO -> R.string.connect_not_memo
                    AppProblem.TOO_MANY_TRIES -> R.string.too_many_tries
                    else -> R.string.connect_not_finished
                }
            }
        }
    return stringResource(words)
}

@Composable
fun UpdateScreen(onUpdate: () -> Unit) =
    Saying(R.drawable.ic_circle_arrow_up, stringResource(R.string.update_title), stringResource(R.string.update_text)) {
        BigButton(stringResource(R.string.update_button), onUpdate, Modifier.fillMaxWidth(), ButtonKind.PRIMARY)
    }

@Composable
fun DeclinedScreen(onAgain: () -> Unit) =
    Saying(R.drawable.ic_smartphone, stringResource(R.string.declined_title), stringResource(R.string.declined_text)) {
        BigButton(stringResource(R.string.try_again), onAgain, Modifier.fillMaxWidth(), ButtonKind.PRIMARY)
    }

@Composable
fun SignedOutScreen(onAgain: () -> Unit) =
    Saying(R.drawable.ic_log_out, stringResource(R.string.signed_out_title), stringResource(R.string.signed_out_text)) {
        BigButton(stringResource(R.string.signed_out_button), onAgain, Modifier.fillMaxWidth(), ButtonKind.PRIMARY)
    }

/** Before Android asks its own question, which can be answered only once: what the notifications say. */
@Composable
fun NotificationsOffer(
    notifications: PhoneNotifications,
    onAnswer: (Boolean) -> Unit,
) {
    val context = LocalContext.current
    val ask = rememberAskAndroid(notifications, onAnswer)
    Saying(R.drawable.ic_bell_ring, stringResource(R.string.push_title), stringResource(R.string.push_text)) {
        BigButton(stringResource(R.string.push_use), { ask(context) }, Modifier.fillMaxWidth(), ButtonKind.PRIMARY)
        BigButton(stringResource(R.string.push_later), { onAnswer(false) }, Modifier.fillMaxWidth())
    }
}

@Composable
fun BiometricsScreen(
    state: ConnectState,
    onUse: () -> Unit,
    onLater: () -> Unit,
) {
    val words = rememberWords()
    Saying(
        R.drawable.ic_fingerprint_pattern,
        stringResource(R.string.biometric_title),
        stringResource(R.string.biometric_text),
    ) {
        Note(AnnotatedString(stringResource(R.string.biometric_private)), R.drawable.ic_shield_check)
        state.biometricProblem?.let {
            Note(AnnotatedString(words.problem(it)), R.drawable.ic_triangle_alert, tone = Look.colours.danger)
        }
        BigButton(
            stringResource(R.string.biometric_use),
            onUse,
            Modifier.fillMaxWidth(),
            ButtonKind.PRIMARY,
            busy = state.busy,
        )
        BigButton(stringResource(R.string.biometric_later), onLater, Modifier.fillMaxWidth())
    }
}

@Composable
fun LockScreen(onOpen: () -> Unit) =
    Column(Modifier.fillMaxSize().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Column(
            Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Mark()
            Heading(stringResource(R.string.app_name))
            Text(stringResource(R.string.locked), style = Look.text, color = Look.colours.quiet)
        }
        BigButton(
            stringResource(R.string.lock_open),
            onOpen,
            Modifier.fillMaxWidth(),
            ButtonKind.PRIMARY,
            R.drawable.ic_fingerprint_pattern,
        )
    }

/** The grey behind the camera, whatever the theme. */
internal val ScanGround = Color(0xFF1C1C1C)
