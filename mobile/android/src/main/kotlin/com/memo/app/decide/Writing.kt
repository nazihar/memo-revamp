package com.memo.app.decide

import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.memos.Colleague
import com.memo.core.memos.Decision
import com.memo.core.memos.DecisionKind
import com.memo.core.memos.DecisionTarget
import com.memo.core.memos.Memo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.milliseconds

private val PAUSE = 250.milliseconds
private const val SHORTEST_NAME = 2

/** The decision being written, if there is one, and what the person typed. */
class Writing {
    private val current = MutableStateFlow<Draft?>(null)

    /** What was written and not sent, by memo: closing the sheet or a refusal does not lose it. */
    private val kept = mutableMapOf<String, String>()
    val draft: StateFlow<Draft?> = current

    fun start(
        memo: Memo,
        kind: DecisionKind,
    ) {
        val step =
            memo.sendBackTargets
                .firstOrNull()
                ?.stepId
                .takeIf { kind.target == DecisionTarget.STEP }
        current.value = Draft(memo, Decision(memo.id, memo.myTask?.id, kind, kept[memo.id].orEmpty(), stepId = step))
    }

    /** One that was sent before and needs the code to go through. */
    fun resume(
        memo: Memo,
        decision: Decision,
    ) {
        current.value = Draft(memo, decision, asksCode = true)
    }

    fun close() {
        current.value?.let { keep(it.decision) }
        current.value = null
    }

    fun keep(decision: Decision) {
        kept[decision.memoId] = decision.remark
    }

    fun sent(decision: Decision) {
        kept.remove(decision.memoId)
        current.value = null
    }

    fun remark(text: String) = change { it.copy(decision = it.decision.copy(remark = text.take(DecisionKind.REMARK_MAX)), missing = null) }

    fun step(stepId: String) = change { it.copy(decision = it.decision.copy(stepId = stepId)) }

    fun code(code: String) = change { it.copy(code = code.filter(Char::isDigit).take(CODE_LENGTH), codeWrong = false, problem = null) }

    fun change(change: (Draft) -> Draft) = current.update { it?.let(change) }
}

/** Finding and choosing the people a decision goes to (board 8). */
class PeopleSearch(
    private val core: MemoCore,
    private val writing: Writing,
    private val scope: CoroutineScope,
) {
    private var looking: Job? = null

    fun look(name: String) {
        writing.change { it.copy(name = name, missing = null) }
        looking?.cancel()
        if (name.trim().length < SHORTEST_NAME) {
            writing.change { it.copy(found = null) }
            return
        }
        looking =
            scope.launch {
                delay(PAUSE)
                try {
                    val found = core.memos.people(name)
                    writing.change { d ->
                        d.copy(found = found.filter { one -> d.people.none { it.id == one.id } }, problem = null)
                    }
                } catch (e: AppException) {
                    writing.change { it.copy(found = null, problem = e) }
                }
            }
    }

    fun add(person: Colleague) =
        writing.change {
            val people = if (it.decision.kind.target == DecisionTarget.PEOPLE) it.people + person else listOf(person)
            it.copy(people = people, name = "", found = null, decision = it.decision.copy(to = people.map(Colleague::id)))
        }

    fun remove(person: Colleague) =
        writing.change {
            val people = it.people - person
            it.copy(people = people, decision = it.decision.copy(to = people.map(Colleague::id)))
        }
}

/** Whose name and signature an approval puts on the memo, as the server says now. */
internal class SigningDesk(
    private val core: MemoCore,
    private val writing: Writing,
) {
    suspend fun prepare() =
        reporting {
            val biometrics = core.confirming.usesBiometrics()
            writing.change { it.copy(withBiometrics = biometrics) }
            if (writing.draft.value
                    ?.decision
                    ?.kind
                    ?.signed == true
            ) {
                read()
            }
        }

    /** The signature was changed since it was shown: the person sees the new one before anything is signed. */
    suspend fun changed() {
        writing.change { it.copy(busy = false, signatureChanged = true, asksCode = false) }
        reporting { read() }
    }

    suspend fun read() {
        val memoId =
            writing.draft.value
                ?.memo
                ?.id ?: return
        val preview = core.decisions.signingPreview(memoId)
        val picture = if (preview.signatureId == null) null else core.decisions.signaturePicture()
        writing.change {
            it.copy(signing = Signing(preview, picture), decision = it.decision.copy(signatureId = preview.signatureId))
        }
    }

    private suspend fun reporting(read: suspend () -> Unit) =
        try {
            read()
        } catch (e: AppException) {
            // Without knowing whose signature goes on the memo nothing is approved.
            writing.change { it.copy(problem = e) }
        }
}
