package com.memo.core.memos

import kotlinx.serialization.Serializable
import kotlin.uuid.ExperimentalUuidApi
import kotlin.uuid.Uuid

enum class RemarkRule { REQUIRED, OPTIONAL }

enum class DecisionTarget { NOBODY, ONE_PERSON, PEOPLE, STEP }

/** Where a decision's button is (boards 3, 7, 8 and 12). */
enum class DecisionPlace { MAIN, RETURN, MORE, AUTHOR }

/**
 * What a person can decide or do in the app, in the order the ⋯ menu lists them. The rules are the web's
 * (`decision-kinds.ts`); the server checks each of them again.
 */
enum class DecisionKind(
    internal val action: String,
    internal val path: String,
    val place: DecisionPlace,
    val remark: RemarkRule,
    val target: DecisionTarget = DecisionTarget.NOBODY,
    /** Confirmed with a face, a fingerprint or a code. */
    val confirmed: Boolean = false,
) {
    APPROVE("APPROVE", "approve", DecisionPlace.MAIN, RemarkRule.OPTIONAL, confirmed = true),

    /** A review step's approval: the server records which one it was. It puts no signature on the memo. */
    RECOMMEND("RECOMMEND", "approve", DecisionPlace.MAIN, RemarkRule.OPTIONAL, confirmed = true),
    OPINION("OPINION", "opinion", DecisionPlace.MAIN, RemarkRule.REQUIRED),
    ANSWER("ANSWER", "answer", DecisionPlace.MAIN, RemarkRule.REQUIRED),
    RETURN("RETURN", "return", DecisionPlace.RETURN, RemarkRule.REQUIRED),
    REJECT("REJECT", "reject", DecisionPlace.MORE, RemarkRule.REQUIRED),
    SEND_BACK("SEND_BACK", "send-back", DecisionPlace.MORE, RemarkRule.REQUIRED, DecisionTarget.STEP),
    ASK("ASK", "ask", DecisionPlace.MORE, RemarkRule.REQUIRED, DecisionTarget.ONE_PERSON),
    REFER("REFER", "refer", DecisionPlace.MORE, RemarkRule.REQUIRED, DecisionTarget.PEOPLE),
    FORWARD("FORWARD", "forward", DecisionPlace.MORE, RemarkRule.REQUIRED, DecisionTarget.ONE_PERSON),
    DELEGATE("DELEGATE", "delegate", DecisionPlace.MORE, RemarkRule.OPTIONAL, DecisionTarget.ONE_PERSON),
    RECUSE("RECUSE", "recuse", DecisionPlace.MORE, RemarkRule.REQUIRED),
    WITHDRAW("WITHDRAW", "withdraw", DecisionPlace.AUTHOR, RemarkRule.OPTIONAL),
    RESUBMIT("RESUBMIT", "resubmit", DecisionPlace.AUTHOR, RemarkRule.OPTIONAL),
    ;

    /** Puts the person's name and signature on the memo: [Decisions.signingPreview] says which. */
    val signed: Boolean get() = this == APPROVE

    companion object {
        /** The longest remark the server keeps. */
        const val REMARK_MAX = 4000

        /** The most people asked for opinions at once. */
        const val PEOPLE_MAX = 10
    }
}

private val PEOPLE = setOf(DecisionTarget.ONE_PERSON, DecisionTarget.PEOPLE)

/** What is still missing before a decision can be sent. */
enum class Missing { REMARK, PERSON, STEP }

/**
 * A decision being written. [key] is made with it and stays with it through every retry, so a decision whose answer was
 * lost is never made twice.
 */
@Serializable
data class Decision(
    val memoId: String,
    val taskId: String?,
    val kind: DecisionKind,
    val remark: String = "",
    val to: List<String> = emptyList(),
    val stepId: String? = null,
    /** The signature the person was shown, for an approval. */
    val signatureId: String? = null,
    val key: String = newKey(),
    /** It was sent and no answer came: it may or may not have been recorded. */
    val unconfirmed: Boolean = false,
) {
    fun missing(): Missing? =
        when {
            kind.target == DecisionTarget.STEP && stepId == null -> Missing.STEP
            kind.target in PEOPLE && to.isEmpty() -> Missing.PERSON
            kind.remark == RemarkRule.REQUIRED && remark.isBlank() -> Missing.REMARK
            else -> null
        }
}

@OptIn(ExperimentalUuidApi::class)
internal fun newKey(): String = Uuid.random().toString()
