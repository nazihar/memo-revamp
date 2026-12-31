package com.memo.app.you

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.memo.app.BuildConfig
import com.memo.app.PhoneActions
import com.memo.app.R
import com.memo.app.decide.CodeSheet
import com.memo.app.look.Bar
import com.memo.app.look.BigButton
import com.memo.app.look.BoxLine
import com.memo.app.look.Boxed
import com.memo.app.look.ButtonKind
import com.memo.app.look.Initials
import com.memo.app.look.Line
import com.memo.app.look.Look
import com.memo.app.look.Note
import com.memo.app.look.OnlyDirectTouches
import com.memo.app.look.rememberWords
import com.memo.app.notifications.PhoneNotifications
import com.memo.app.notifications.rememberAskAndroid
import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.connect.DeviceInfo
import com.memo.core.connect.Server
import com.memo.core.memos.Profile
import com.memo.core.saved.SavedSummary
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class YouState(
    val profile: Profile? = null,
    val device: DeviceInfo? = null,
    val phoneCan: Boolean = false,
    val saved: SavedSummary? = null,
    val busy: Boolean = false,
    val problem: AppException? = null,
    /** Turning it on needs a fresh confirmation: the code. */
    val asksCode: Boolean = false,
    val code: String = "",
    val codeWrong: Boolean = false,
    /** Null where notifications cannot come at all: then the page does not speak of them. */
    val notifies: Boolean? = null,
    /** Android said no, and does not ask twice: only its settings help. */
    val androidRefuses: Boolean = false,
)

class YouModel(
    private val core: MemoCore,
    val notifications: PhoneNotifications,
) : ViewModel() {
    private val current = MutableStateFlow(YouState())
    val state: StateFlow<YouState> = current

    fun refresh() {
        current.update { it.copy(phoneCan = core.confirming.phoneCan) }
        // Each on its own: without a connection the phone still knows what it saved.
        ask { core.savedSummary().let { saved -> current.update { it.copy(saved = saved) } } }
        ask { core.memos.profile().let { me -> current.update { it.copy(profile = me) } } }
        ask { core.confirming.device().let { device -> current.update { it.with(device, notifications) } } }
    }

    fun setBiometrics(on: Boolean) = change { if (on) core.confirming.turnOnBiometrics() else core.confirming.turnOffBiometrics() }

    fun turnOffNotifications() = change { notifications.turnOff() }

    /** Android's answer, after the person turned the switch on. */
    fun androidAnswered(yes: Boolean) {
        if (!yes) return current.update { it.copy(androidRefuses = true) }
        notifications.answer(yes = true)
        current.update { it.copy(notifies = notifications.on, androidRefuses = false) }
    }

    fun type(code: String) = current.update { it.copy(code = code, codeWrong = false) }

    fun sendCode() =
        change {
            core.confirming.withCode(current.value.code)
            current.update { it.copy(asksCode = false) }
            core.confirming.turnOnBiometrics()
        }

    fun closeCode() = current.update { it.copy(asksCode = false, code = "", codeWrong = false, problem = null) }

    fun erase() =
        ask {
            core.eraseSaved()
            current.update { it.copy(saved = core.savedSummary()) }
        }

    fun signOut() = change { core.connection.signOut() }

    private fun change(act: suspend () -> Unit) {
        if (current.value.busy) return
        current.update { it.copy(busy = true, problem = null) }
        viewModelScope.launch {
            try {
                act()
                val device = core.confirming.device()
                current.update { it.with(device, notifications).copy(code = "") }
            } catch (e: AppException) {
                current.update {
                    when (e.problem) {
                        AppProblem.STEP_UP_REQUIRED -> it.copy(asksCode = true, code = "")
                        AppProblem.WRONG_CODE -> it.copy(code = "", codeWrong = true)
                        AppProblem.CANCELLED, AppProblem.SIGNED_OUT -> it
                        else -> it.copy(problem = e)
                    }
                }
            }
            current.update { it.copy(busy = false) }
        }
    }

    private fun ask(read: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                read()
            } catch (_: AppException) {
                // The line it is for stays as it was.
            }
        }
    }
}

private fun YouState.with(
    device: DeviceInfo,
    notifications: PhoneNotifications,
) = copy(
    device = device,
    notifies = if (notifications.canCome(device)) notifications.on else null,
    androidRefuses = androidRefuses && !notifications.allowed,
)

/** The person's sign-in on this phone (board 9). The rest of their settings is on the web. */
@Composable
fun YouScreen(
    model: YouModel,
    server: Server?,
    phone: PhoneActions,
    onWeb: () -> Unit,
) {
    val state by model.state.collectAsStateWithLifecycle()
    var leaving by rememberSaveable { mutableStateOf(false) }
    var erasing by rememberSaveable { mutableStateOf(false) }
    // Also on the way back from Android's settings.
    LifecycleStartEffect(model) {
        model.refresh()
        onStopOrDispose {}
    }
    Column(Modifier.fillMaxSize()) {
        Bar(stringResource(R.string.tab_you))
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(13.dp),
        ) {
            state.profile?.let { Person(it, server) }
            state.problem?.takeIf { !state.asksCode }?.let {
                Note(AnnotatedString(rememberWords().problem(it)), R.drawable.ic_triangle_alert, tone = Look.colours.danger)
            }
            Boxed {
                BiometricLine(state, model::setBiometrics)
                state.notifies?.let {
                    Line()
                    NotificationsLine(it, state.androidRefuses, !state.busy, askAndroid(model, phone, state.androidRefuses))
                }
            }
            Boxed {
                SavedLine(state.saved) { erasing = true }
                Line()
                BoxLine(stringResource(R.string.you_web), R.drawable.ic_globe, detail = server?.host, onClick = onWeb)
            }
            BigButton(
                stringResource(R.string.you_sign_out),
                { leaving = true },
                Modifier.fillMaxWidth(),
                ButtonKind.DANGER,
                R.drawable.ic_log_out,
                enabled = !state.busy,
            )
            Text(
                stringResource(R.string.you_version, BuildConfig.VERSION_NAME),
                Modifier.fillMaxWidth(),
                style = Look.small,
                color = Look.colours.quiet,
                textAlign = TextAlign.Center,
            )
        }
    }
    if (leaving) {
        Question(R.string.you_sign_out_question, R.string.you_sign_out_text, R.string.you_sign_out_yes, { leaving = false }, model::signOut)
    }
    if (erasing) {
        Question(R.string.you_erase_question, R.string.you_erase_text, R.string.you_erase, { erasing = false }, model::erase)
    }
    if (state.asksCode) {
        CodeSheet(
            state.code,
            state.codeWrong,
            state.busy,
            stringResource(R.string.connect_continue),
            model::type,
            model::sendCode,
            model::closeCode,
        ) {
            state.problem?.let {
                Note(AnnotatedString(rememberWords().problem(it)), R.drawable.ic_triangle_alert, tone = Look.colours.danger)
            }
        }
    }
}

@Composable
private fun Person(
    profile: Profile,
    server: Server?,
) = Row(horizontalArrangement = Arrangement.spacedBy(13.dp), verticalAlignment = Alignment.CenterVertically) {
    Initials(profile.displayName, 52.dp)
    Column {
        Text(profile.displayName, style = Look.title, color = Look.colours.words)
        Text(profile.email, style = Look.small, color = Look.colours.quiet)
        server?.let { Text(it.organisation, style = Look.small, color = Look.colours.quiet) }
    }
}

@Composable
private fun BiometricLine(
    state: YouState,
    onChange: (Boolean) -> Unit,
) {
    val device = state.device
    val allowed = device?.biometricAllowed != false
    val on = device?.biometricOn == true && allowed && state.phoneCan
    val can = device != null && allowed && state.phoneCan && !state.busy
    val detail =
        when {
            !allowed -> R.string.you_biometric_not_allowed
            !state.phoneCan -> R.string.you_biometric_none
            else -> R.string.you_biometric_text
        }
    SwitchLine(stringResource(R.string.you_biometric), R.drawable.ic_fingerprint_pattern, stringResource(detail), on, can, onChange)
}

@Composable
private fun SwitchLine(
    label: String,
    icon: Int,
    detail: String,
    on: Boolean,
    enabled: Boolean,
    onChange: (Boolean) -> Unit,
) = BoxLine(
    label,
    icon,
    // The whole line is the switch, so that it is one thing to hear and to touch.
    Modifier.toggleable(on, enabled = enabled, role = Role.Switch, onValueChange = onChange),
    detail = detail,
    end = {
        val colours = SwitchDefaults.colors(checkedTrackColor = Look.colours.approve, checkedThumbColor = Color.White)
        Switch(on, onCheckedChange = null, enabled = enabled, colors = colours)
    },
)

/** What the switch does: off at once, on after Android's own question. */
@Composable
private fun askAndroid(
    model: YouModel,
    phone: PhoneActions,
    refused: Boolean,
): (Boolean) -> Unit {
    val context = LocalContext.current
    val ask = rememberAskAndroid(model.notifications, model::androidAnswered)
    return { on ->
        when {
            !on -> model.turnOffNotifications()
            refused -> phone.openNotificationSettings()
            else -> ask(context)
        }
    }
}

@Composable
private fun NotificationsLine(
    on: Boolean,
    refused: Boolean,
    enabled: Boolean,
    onChange: (Boolean) -> Unit,
) = SwitchLine(
    stringResource(R.string.you_push),
    R.drawable.ic_bell,
    stringResource(if (refused) R.string.you_push_refused else R.string.you_push_text),
    on,
    enabled,
    onChange,
)

@Composable
private fun SavedLine(
    saved: SavedSummary?,
    onErase: () -> Unit,
) {
    val words = rememberWords()
    val detail =
        when {
            saved == null -> {
                null
            }

            saved.days == 0 -> {
                stringResource(R.string.you_saved_off)
            }

            else -> {
                pluralStringResource(
                    R.plurals.you_saved_days,
                    saved.days,
                    words.count(R.plurals.you_saved_memos, saved.memos),
                    words.size(saved.bytes),
                    saved.days,
                )
            }
        }
    BoxLine(stringResource(R.string.you_saved), R.drawable.ic_arrow_down_to_line, detail = detail) {
        if (saved != null && saved.memos > 0) {
            TextButton(onErase) { Text(stringResource(R.string.you_erase), style = Look.label, color = Look.colours.info.words) }
        }
    }
}

/** Asks before something that cannot be taken back. */
@Composable
private fun Question(
    title: Int,
    text: Int,
    yes: Int,
    onClose: () -> Unit,
    onYes: () -> Unit,
) = AlertDialog(
    onDismissRequest = onClose,
    title = { Text(stringResource(title), style = Look.heading) },
    text = {
        OnlyDirectTouches()
        Text(stringResource(text), style = Look.text)
    },
    confirmButton = {
        TextButton(
            {
                onClose()
                onYes()
            },
        ) { Text(stringResource(yes), style = Look.button, color = Look.colours.danger.words) }
    },
    dismissButton = { TextButton(onClose) { Text(stringResource(R.string.cancel), style = Look.button) } },
    containerColor = Look.colours.raised,
)
