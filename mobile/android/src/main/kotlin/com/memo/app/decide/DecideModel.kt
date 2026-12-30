package com.memo.app.decide

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.memo.app.memos.MemoModel
import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.memos.Colleague
import com.memo.core.memos.Decision
import com.memo.core.memos.DecisionKind
import com.memo.core.memos.Memo
import com.memo.core.memos.Missing
import com.memo.core.memos.SigningPreview
import com.memo.core.memos.WaitingRow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

const val CODE_LENGTH = 6

/** What an approval puts on the memo, with the signature's picture. */
class Signing(
    val preview: SigningPreview,
    val picture: ByteArray?,
)

/** A decision being written, and what the person sees of it. */
data class Draft(
    val memo: Memo,
    val decision: Decision,
    val people: List<Colleague> = emptyList(),
    val name: String = "",
    val found: List<Colleague>? = null,
    val signing: Signing? = null,
    val signatureChanged: Boolean = false,
    /** Asking for the six-digit code (board 8). */
    val asksCode: Boolean = false,
    val code: String = "",
    val codeWrong: Boolean = false,
    /** Set once the person pressed the button with something missing. */
    val missing: Missing? = null,
    val busy: Boolean = false,
    val problem: AppException? = null,
    /** The button says "with fingerprint or face". */
    val withBiometrics: Boolean = false,
) {
    /** The memo type needs a signature the person has not given yet (board 12). */
    val needsSignature: Boolean get() = signing?.preview?.let { it.required && it.signatureId == null } == true

    /** What goes on the memo could not be read yet. Someone already typing the code has seen it. */
    val lacksSigning: Boolean get() = decision.kind.signed && signing == null && !asksCode
}

/** The server has it (board 4): what the memo is now, and what waits next. */
data class Done(
    val kind: DecisionKind,
    val memo: Memo,
    val next: WaitingRow? = null,
)

/** Sending a decision (boards 4, 7, 8 and 12). It says "done" only once the server does. */
class DecideModel(
    private val core: MemoCore,
    private val memos: MemoModel,
    private val decided: () -> Unit,
) : ViewModel() {
    private val finished = MutableStateFlow<Done?>(null)
    val writing = Writing()
    val people = PeopleSearch(core, writing, viewModelScope)
    private val signing = SigningDesk(core, writing)
    val draft: StateFlow<Draft?> get() = writing.draft
    val done: StateFlow<Done?> = finished

    fun start(
        memo: Memo,
        kind: DecisionKind,
    ) {
        memos.startWriting()
        writing.start(memo, kind)
        if (kind.confirmed) viewModelScope.launch { signing.prepare() }
    }

    fun close() = writing.close()

    fun leaveDone() {
        finished.value = null
    }

    fun send() {
        val draft = draft.value ?: return
        val missing = draft.decision.missing()
        when {
            draft.busy || draft.needsSignature -> {}

            missing != null -> {
                writing.change { it.copy(missing = missing) }
            }

            else -> {
                attempt(draft.decision) { core.decisions.send(draft.decision) }
            }
        }
    }

    fun sendWithCode() {
        val draft = draft.value ?: return
        if (draft.busy || draft.code.length < CODE_LENGTH) return
        attempt(draft.decision) {
            core.confirming.withCode(draft.code)
            core.decisions.sendConfirmed(draft.decision)
        }
    }

    /** "Try again" on a decision that was not confirmed: the same one, so it can never be made twice. */
    fun again(
        memo: Memo,
        decision: Decision,
    ) {
        if (memos.state.value.sending) return
        memos.sending(true)
        viewModelScope.launch {
            try {
                finish(decision, core.decisions.send(decision))
            } catch (e: AppException) {
                when {
                    e.problem in CODE_NEEDED -> {
                        writing.resume(memo, decision)
                    }

                    // There is no sheet open: the person sees whose signature it is now, and decides again.
                    e.reason in SIGNATURE -> {
                        writing.keep(decision)
                        writing.start(memo, decision.kind)
                        signing.changed()
                    }

                    else -> {
                        refused(decision, e)
                    }
                }
            } finally {
                memos.sending(false)
            }
        }
    }

    private fun attempt(
        decision: Decision,
        send: suspend () -> Memo,
    ) {
        writing.change { it.copy(busy = true, problem = null, codeWrong = false) }
        viewModelScope.launch {
            try {
                if (draft.value?.lacksSigning == true) {
                    // It did not load the first time: the person sees it before anything is signed.
                    signing.read()
                    writing.change { it.copy(busy = false) }
                } else {
                    finish(decision, send())
                }
            } catch (e: AppException) {
                refused(decision, e)
            }
        }
    }

    private suspend fun finish(
        decision: Decision,
        memo: Memo,
    ) {
        writing.sent(decision)
        memos.settled(decision.memoId)
        finished.value = Done(decision.kind, memo)
        decided()
        memos.reload()
        val next = nextAfter(decision.memoId)
        finished.update { it?.copy(next = next) }
    }

    private suspend fun nextAfter(memoId: String): WaitingRow? =
        try {
            core.lists
                .waiting()
                .takeIf { it.savedAt == null }
                ?.nextAfter(memoId)
        } catch (_: AppException) {
            null
        }

    private suspend fun refused(
        decision: Decision,
        e: AppException,
    ) {
        writing.keep(decision)
        when {
            e.problem in CODE_NEEDED -> {
                writing.change { it.copy(busy = false, asksCode = true, code = "", problem = null) }
            }

            e.reason in SIGNATURE -> {
                signing.changed()
            }

            e.problem in MEMO_CHANGED && e.reason != BEING_EDITED -> {
                writing.close()
                memos.readAfterRefusal(decision)
            }

            e.problem in NOT_KNOWN && mayHaveArrived(decision) -> {
                writing.close()
                memos.notConfirmed(decision)
            }

            draft.value == null -> {
                memos.failed(e)
            }

            else -> {
                writing.change { it.staysOpen(e) }
            }
        }
    }

    /** A connection lost before the decision itself was sent leaves nothing in doubt. */
    private suspend fun mayHaveArrived(decision: Decision): Boolean =
        try {
            core.decisions.mayHaveArrived(decision)
        } catch (_: AppException) {
            true
        }

    private companion object {
        val CODE_NEEDED = setOf(AppProblem.STEP_UP_REQUIRED, AppProblem.BIOMETRIC_FAILED)
        val SIGNATURE = setOf("SIGNATURE_CHANGED", "SIGNATURE_REQUIRED")
        val MEMO_CHANGED = setOf(AppProblem.CONFLICT, AppProblem.NOT_FOUND, AppProblem.REFUSED)

        /** No answer came: it may have arrived. */
        val NOT_KNOWN = setOf(AppProblem.OFFLINE, AppProblem.SERVER)
    }
}

/** Someone has the document open in the editor: nothing changed, it only has to wait. */
internal const val BEING_EDITED = "DOCUMENT_BEING_EDITED"

/** The sheet stays and says what was wrong; closing the phone's own prompt needs no words. */
private fun Draft.staysOpen(e: AppException) =
    when (e.problem) {
        AppProblem.WRONG_CODE -> copy(busy = false, code = "", codeWrong = true)
        AppProblem.CANCELLED -> copy(busy = false)
        else -> copy(busy = false, problem = e)
    }
