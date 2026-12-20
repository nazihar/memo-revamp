package com.memo.signature.internal

import com.memo.common.web.RefusedException
import java.util.UUID

/** Where a request is (design E06 §1.2). */
enum class SignatureRequestState {
    OPEN,
    COMPLETE,
    SUPERSEDED,
    CANCELLED,
    ;

    val closed: Boolean get() = this != OPEN
}

/** Where a slot is (design E06 §1.2). */
enum class SignatureSlotState {
    WAITING,
    APPLYING,
    SIGNED,
    FAILED,
    VOID,
}

/** A slot as the rules see it: whose it is and where it is. */
data class SlotFacts(
    val id: UUID,
    val signerId: UUID?,
    val state: SignatureSlotState,
)

/**
 * The request's state machine and the slot rules (design E06 §1.2), pure: each move answers the state it leads to, or
 * refuses with the design's code. The database's guard triggers refuse the same moves again (SignatureRlsIT).
 */
object SignatureRequestRules {
    /** A request that is not OPEN takes no change (409 `NOT_OPEN`). */
    fun requireOpen(state: SignatureRequestState) {
        if (state.closed) throw RefusedException(NOT_OPEN, "These signatures are closed: nothing more can be done on them.")
    }

    /** A secretary cancels: OPEN only, and not while a slot is being signed (409 `BUSY`). */
    fun cancel(
        state: SignatureRequestState,
        slots: List<SlotFacts>,
    ): SignatureRequestState {
        requireOpen(state)
        if (slots.any { it.state == SignatureSlotState.APPLYING }) {
            throw RefusedException(BUSY, "A signature is being applied: cancel once it is done.")
        }
        return SignatureRequestState.CANCELLED
    }

    /** A newer record version is READY: an OPEN request becomes SUPERSEDED; a closed one stays as it is (null). */
    fun supersede(state: SignatureRequestState): SignatureRequestState? =
        SignatureRequestState.SUPERSEDED.takeIf {
            state ==
                SignatureRequestState.OPEN
        }

    /** After a slot is signed: COMPLETE when no slot is left to sign (every one SIGNED or VOID), else still OPEN. */
    fun afterSigning(
        state: SignatureRequestState,
        slots: List<SlotFacts>,
    ): SignatureRequestState {
        requireOpen(state)
        return if (slots.all {
                it.state == SignatureSlotState.SIGNED || it.state == SignatureSlotState.VOID
            }
        ) {
            SignatureRequestState.COMPLETE
        } else {
            state
        }
    }

    /** What a slot becomes when its request closes without it: WAITING and FAILED are void, the rest stay. */
    fun onClose(slot: SignatureSlotState): SignatureSlotState =
        if (slot == SignatureSlotState.WAITING ||
            slot == SignatureSlotState.FAILED
        ) {
            SignatureSlotState.VOID
        } else {
            slot
        }

    /**
     * Why [actor] may not take [slot] of a request in [state] now (null: they may): `NOT_OPEN`; `ALREADY_SIGNED` (a SIGNED
     * slot); `BUSY` (APPLYING); `NOT_A_SIGNER` (named for someone else, or open and [actor] not [eligible], or VOID);
     * `ALREADY_SIGNER` (an open slot while [actor] holds another of the request).
     */
    fun refusal(
        state: SignatureRequestState,
        slot: SlotFacts,
        actor: UUID,
        eligible: Boolean,
        slots: List<SlotFacts>,
    ): String? =
        when {
            state.closed -> NOT_OPEN
            slot.state == SignatureSlotState.SIGNED -> ALREADY_SIGNED
            slot.state == SignatureSlotState.APPLYING -> BUSY
            slot.state == SignatureSlotState.VOID -> NOT_A_SIGNER
            slot.signerId != null && slot.signerId != actor -> NOT_A_SIGNER
            slot.signerId == null && !eligible -> NOT_A_SIGNER
            slot.signerId == null && slots.any { it.id != slot.id && it.signerId == actor } -> ALREADY_SIGNER
            else -> null
        }

    /**
     * Whether a slot may move from [from] to [to] (design E06 §1.2; the guard trigger refuses the rest): WAITING → APPLYING
     * (authorised) or VOID (closed); APPLYING → SIGNED or FAILED (the job); FAILED → APPLYING (tried again) or VOID. SIGNED and
     * VOID are final.
     */
    fun slotMove(
        from: SignatureSlotState,
        to: SignatureSlotState,
    ): Boolean = to in SLOT_MOVES[from].orEmpty()

    private val SLOT_MOVES =
        mapOf(
            SignatureSlotState.WAITING to setOf(SignatureSlotState.APPLYING, SignatureSlotState.VOID),
            SignatureSlotState.APPLYING to setOf(SignatureSlotState.SIGNED, SignatureSlotState.FAILED),
            SignatureSlotState.FAILED to setOf(SignatureSlotState.APPLYING, SignatureSlotState.VOID),
        )

    const val NOT_OPEN = "NOT_OPEN"
    const val BUSY = "BUSY"
    const val ALREADY_SIGNED = "ALREADY_SIGNED"
    const val NOT_A_SIGNER = "NOT_A_SIGNER"
    const val ALREADY_SIGNER = "ALREADY_SIGNER"
}
