package com.memo.core.memos

import com.memo.core.api.Api
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.api.Call
import com.memo.core.api.coreJson
import com.memo.core.connect.Confirming
import com.memo.core.saved.SavedNotes
import io.ktor.client.statement.bodyAsBytes
import io.ktor.http.HttpMethod
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable

@Serializable
private data class DecisionRequest(
    val remark: String? = null,
    val signatureId: String? = null,
    val targetStepId: String? = null,
)

@Serializable
private data class HandOnRequest(
    val remark: String? = null,
    val to: String,
)

@Serializable
private data class ReferRequest(
    val remark: String? = null,
    val to: List<String>,
)

/**
 * Sending decisions. The app says "done" only when the server has confirmed it: a decision whose answer is lost stays
 * on the phone as not confirmed, and sending it again with the same key cannot make it twice.
 */
class Decisions internal constructor(
    private val api: Api,
    private val notes: SavedNotes,
    private val confirming: Confirming,
) {
    /** Whose name, position and signature an approval puts on the memo. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun signingPreview(memoId: String): SigningPreview = api.get("/api/v1/memos/$memoId/signing-preview")

    /** The picture of the person's signature; null when there is none. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun signaturePicture(): ByteArray? =
        try {
            api.stream(HttpMethod.Get, "/api/v1/me/signature/picture", Call(accept = "image/*")) { it.bodyAsBytes() }
        } catch (e: AppException) {
            if (e.problem == AppProblem.NOT_FOUND) null else throw e
        }

    /**
     * Confirms with a face or a fingerprint where the decision needs it and this phone uses it, then sends it. Problems
     * the screen answers:
     * - `STEP_UP_REQUIRED` or `BIOMETRIC_FAILED`: ask for the code ([Confirming.withCode]), then [sendConfirmed];
     * - `CANCELLED`: nothing was sent;
     * - `OFFLINE` or `SERVER`: not known to have arrived when [mayHaveArrived], and then it is kept, see [notConfirmed];
     *   otherwise it never left the phone;
     * - `CONFLICT`: the memo changed, nothing was sent; read it again.
     */
    @Throws(AppException::class, CancellationException::class)
    suspend fun send(decision: Decision): Memo {
        // Without biometrics the server knows whether the last code is still fresh enough.
        if (decision.kind.confirmed && confirming.usesBiometrics()) confirming.withBiometrics()
        return sendConfirmed(decision)
    }

    /** The same without asking for a face or a fingerprint: the person has just given the code. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun sendConfirmed(decision: Decision): Memo {
        require(decision.missing() == null) { "The decision is not complete" }
        // Kept before it leaves: the app may be closed before the answer comes.
        notes.setUnsent(decision.memoId, decision.copy(unconfirmed = true))
        val answer =
            try {
                api.ask(HttpMethod.Post, pathOf(decision), Call(body = bodyOf(decision), idempotencyKey = decision.key))
            } catch (e: AppException) {
                settle(decision, e)
                throw e
            }
        withContext(NonCancellable) { notes.setUnsent(decision.memoId, null) }
        return api.decode(answer)
    }

    /**
     * The decision on this memo that was sent without an answer, for "Not sent yet"; null when there is none, or when
     * [memo], just read from the server, shows it is no longer the person's to make.
     */
    @Throws(AppException::class, CancellationException::class)
    suspend fun notConfirmed(memo: Memo): Decision? {
        val decision = notes.unsent(memo.id) ?: return null
        val stillTheirs = decision.kind in memo.choices && (decision.taskId == null || decision.taskId == memo.myTask?.id)
        if (!stillTheirs) notes.setUnsent(memo.id, null)
        return decision.takeIf { stillTheirs }
    }

    /** After a problem: whether [decision] left the phone, so that it may have arrived although no answer came. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun mayHaveArrived(decision: Decision): Boolean = notes.unsent(decision.memoId)?.key == decision.key

    /** The person gave up on it. It may still have arrived. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun discard(memoId: String) = notes.setUnsent(memoId, null)

    /** Takes a task that others can act on too, or gives it back. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun claim(taskId: String): Memo = api.post("/api/v1/tasks/$taskId/claim", Call(idempotencyKey = newKey()))

    @Throws(AppException::class, CancellationException::class)
    suspend fun release(taskId: String): Memo = api.post("/api/v1/tasks/$taskId/release", Call(idempotencyKey = newKey()))

    /** After a refusal nothing waits, except where an earlier try may have arrived or this one still can. */
    private suspend fun settle(
        decision: Decision,
        problem: AppException,
    ) = withContext(NonCancellable) {
        val mayHaveArrived = problem.problem == AppProblem.OFFLINE || problem.problem == AppProblem.SERVER
        val askedAgain = decision.unconfirmed && problem.problem == AppProblem.STEP_UP_REQUIRED
        // A sign-out has already erased it, with everything else.
        if (!mayHaveArrived && !askedAgain && problem.problem != AppProblem.SIGNED_OUT) notes.setUnsent(decision.memoId, null)
    }
}

private fun pathOf(decision: Decision) =
    if (decision.kind.place == DecisionPlace.AUTHOR) {
        "/api/v1/memos/${decision.memoId}/${decision.kind.path}"
    } else {
        "/api/v1/tasks/${requireNotNull(decision.taskId) { "A decision on a task needs its id" }}/${decision.kind.path}"
    }

private fun bodyOf(decision: Decision): String {
    val remark = decision.remark.trim().ifEmpty { null }
    return when (decision.kind.target) {
        DecisionTarget.PEOPLE -> {
            coreJson.encodeToString(ReferRequest(remark, decision.to))
        }

        DecisionTarget.ONE_PERSON -> {
            coreJson.encodeToString(HandOnRequest(remark, decision.to.first()))
        }

        DecisionTarget.STEP, DecisionTarget.NOBODY -> {
            coreJson.encodeToString(
                DecisionRequest(remark, decision.signatureId.takeIf { decision.kind.confirmed }, decision.stepId),
            )
        }
    }
}
