package com.memo.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.memo.app.connect.AddressScreen
import com.memo.app.connect.BiometricsScreen
import com.memo.app.connect.ConnectModel
import com.memo.app.connect.ConnectPage
import com.memo.app.connect.DeclinedScreen
import com.memo.app.connect.LockScreen
import com.memo.app.connect.NotificationsOffer
import com.memo.app.connect.ScanScreen
import com.memo.app.connect.SignedOutScreen
import com.memo.app.connect.UpdateScreen
import com.memo.app.look.BigButton
import com.memo.app.look.ButtonKind
import com.memo.app.look.Look
import com.memo.app.look.Saying
import com.memo.core.connect.SignInStage

/** Which page is shown: the lock and connecting come before any memo. */
@Composable
fun AppScreen(
    app: MemoApp,
    connect: ConnectModel,
    phone: PhoneActions,
) = Box(Modifier.fillMaxSize().background(Look.colours.ground)) {
    val signIn by app.core.connection.state
        .collectAsStateWithLifecycle()
    val locked by app.lock.locked.collectAsStateWithLifecycle()
    val connecting by connect.state.collectAsStateWithLifecycle()
    val person: PersonModels = viewModel { PersonModels() }
    // Kept above the lock, so that the same page is there once it opens.
    val navigator = rememberNavigator()
    var phoneLocks by remember { mutableStateOf(phone.hasLock()) }
    LifecycleResumeEffect(Unit) {
        phoneLocks = phone.hasLock()
        onPauseOrDispose {}
    }
    var wasSignedIn by remember { mutableStateOf(false) }
    LaunchedEffect(signIn.stage) {
        val signedIn = signIn.stage == SignInStage.SIGNED_IN
        if (!signedIn) {
            person.forget()
            navigator.show(Tab.MEMOS)
            if (wasSignedIn || signIn.stage == SignInStage.SIGNED_OUT) app.notifications.signedOut()
        }
        wasSignedIn = signedIn
    }
    val fromNotification by app.fromNotification.collectAsStateWithLifecycle()
    LaunchedEffect(fromNotification, signIn.stage) {
        if (fromNotification && signIn.stage == SignInStage.SIGNED_IN) navigator.show(Tab.NOTIFICATIONS)
        app.fromNotification.value = false
    }
    when {
        !phoneLocks -> NoLockScreen(phone.openLockSettings)
        signIn.stage == SignInStage.SIGNED_OUT -> Framed { SignedOutScreen(app.core.connection::acknowledge) }
        signIn.stage == SignInStage.NOT_CONNECTED -> Connecting(connect, phone)
        locked -> Locked(phone.unlock)
        connecting.offerBiometrics -> Framed { BiometricsScreen(connecting, connect::useBiometrics, connect::leaveBiometrics) }
        connecting.offerNotifications -> Framed { NotificationsOffer(app.notifications, connect::answerNotifications) }
        else -> HomeScreen(app.core, app.notifications, person, navigator, phone)
    }
}

@Composable
internal fun Framed(content: @Composable BoxScope.() -> Unit) = Box(Modifier.fillMaxSize().safeDrawingPadding(), content = content)

/** Without a screen lock anyone who finds the phone could read the memos on it. */
@Composable
fun NoLockScreen(onSettings: () -> Unit) =
    Framed {
        Saying(R.drawable.ic_lock, stringResource(R.string.no_lock_title), stringResource(R.string.no_lock_text)) {
            BigButton(stringResource(R.string.open_settings), onSettings, Modifier.fillMaxWidth(), ButtonKind.PRIMARY)
        }
    }

/** The phone's prompt comes by itself; the button is for when it was closed. */
@Composable
private fun Locked(onUnlock: () -> Unit) {
    LifecycleResumeEffect(Unit) {
        onUnlock()
        onPauseOrDispose {}
    }
    Framed { LockScreen(onUnlock) }
}

@Composable
private fun Connecting(
    connect: ConnectModel,
    phone: PhoneActions,
) {
    val state by connect.state.collectAsStateWithLifecycle()
    BackHandler(state.page != ConnectPage.ADDRESS) { connect.show(ConnectPage.ADDRESS) }
    when (state.page) {
        // The camera's picture fills the screen.
        ConnectPage.SCAN -> {
            ScanScreen(connect::scanned) { connect.show(ConnectPage.ADDRESS) }
        }

        ConnectPage.ADDRESS -> {
            Framed { AddressScreen(state, connect::type, { connect.show(ConnectPage.SCAN) }, connect::connect) }
        }

        ConnectPage.UPDATE -> {
            Framed { UpdateScreen(phone.openStore) }
        }

        ConnectPage.DECLINED -> {
            Framed { DeclinedScreen { connect.show(ConnectPage.ADDRESS) } }
        }
    }
}
