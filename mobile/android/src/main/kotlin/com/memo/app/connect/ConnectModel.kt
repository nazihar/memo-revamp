package com.memo.app.connect

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.memo.app.notifications.PhoneNotifications
import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.connect.SignInPage
import com.memo.core.connect.SignInStage
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Which of the connecting pages is shown (boards 1 and 10). */
enum class ConnectPage { ADDRESS, SCAN, UPDATE, DECLINED }

enum class ConnectTrouble { NO_BROWSER, NOT_FINISHED }

data class ConnectState(
    val page: ConnectPage = ConnectPage.ADDRESS,
    val address: String = "",
    val busy: Boolean = false,
    val problem: AppProblem? = null,
    val trouble: ConnectTrouble? = null,
    /** Just signed in: offer fingerprint or face before the memos. */
    val offerBiometrics: Boolean = false,
    val biometricProblem: AppException? = null,
    /** After that: ask whether the phone may say that something is new. */
    val offerNotifications: Boolean = false,
)

class ConnectModel(
    private val core: MemoCore,
    private val notifications: PhoneNotifications,
    private val signedIn: () -> Unit,
) : ViewModel() {
    private val current = MutableStateFlow(ConnectState())
    val state: StateFlow<ConnectState> = current
    private val toOpen = Channel<SignInPage>(Channel.CONFLATED)

    /** Pages for the browser, each opened once. */
    val pages: Flow<SignInPage> = toOpen.receiveAsFlow()

    fun type(address: String) = current.update { it.copy(address = address, problem = null, trouble = null) }

    fun show(page: ConnectPage) = current.update { it.copy(page = page, problem = null, trouble = null) }

    fun scanned(address: String) {
        if (current.value.busy) return
        current.update { it.copy(page = ConnectPage.ADDRESS, address = address) }
        connect()
    }

    fun connect() {
        if (current.value.busy) return
        current.update { it.copy(busy = true, problem = null, trouble = null) }
        viewModelScope.launch {
            try {
                toOpen.send(core.connection.begin(core.connection.find(current.value.address)))
            } catch (e: AppException) {
                fail(e.problem)
            }
        }
    }

    fun finish(callback: String) {
        current.update { it.copy(busy = true) }
        viewModelScope.launch {
            try {
                // Before the sign-in is there, or the lock page shows first and asks who it is. Never for a phone that is
                // signed in: any app can send a callback.
                if (core.connection.state.value.stage != SignInStage.SIGNED_IN) signedIn()
                core.connection.finish(callback)
                current.value = offers(core, notifications)
            } catch (e: AppException) {
                if (e.problem == AppProblem.REFUSED) stopped(ConnectTrouble.NOT_FINISHED) else fail(e.problem)
            }
        }
    }

    /** The app is on screen again. With no answer from the browser, the person closed it: the button works again. */
    fun cameBack() = current.update { it.copy(busy = false) }

    fun stopped(trouble: ConnectTrouble) = current.update { it.copy(busy = false, trouble = trouble) }

    fun useBiometrics() {
        current.update { it.copy(busy = true, biometricProblem = null) }
        viewModelScope.launch {
            try {
                core.confirming.turnOnBiometrics()
                leaveBiometrics()
            } catch (e: AppException) {
                current.update { it.copy(busy = false, biometricProblem = e.takeIf { e.problem != AppProblem.CANCELLED }) }
            }
        }
    }

    fun leaveBiometrics() {
        current.value = ConnectState(offerNotifications = current.value.offerNotifications)
    }

    fun answerNotifications(yes: Boolean) {
        notifications.answer(yes)
        current.value = ConnectState()
    }

    private fun fail(problem: AppProblem) =
        current.update {
            when (problem) {
                AppProblem.UPDATE_NEEDED -> it.copy(busy = false, page = ConnectPage.UPDATE)
                AppProblem.DECLINED -> it.copy(busy = false, page = ConnectPage.DECLINED)
                else -> it.copy(busy = false, problem = problem)
            }
        }
}

/** What the person is asked before the memos, once they have signed in. */
private suspend fun offers(
    core: MemoCore,
    notifications: PhoneNotifications,
): ConnectState =
    try {
        val device = core.confirming.device()
        ConnectState(
            offerBiometrics = core.confirming.phoneCan && device.biometricAllowed,
            offerNotifications = notifications.shouldAsk(device),
        )
    } catch (_: AppException) {
        ConnectState()
    }
