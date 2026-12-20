package com.memo.signature.internal

import com.memo.signature.internal.SignatureSlotState.APPLYING
import com.memo.signature.internal.SignatureSlotState.FAILED
import com.memo.signature.internal.SignatureSlotState.SIGNED
import com.memo.signature.internal.SignatureSlotState.VOID
import com.memo.signature.internal.SignatureSlotState.WAITING
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

/**
 * A slot's moves (design E06 §1.2; test plan T4 `SignatureSlotStateTest`): WAITING → APPLYING → SIGNED, APPLYING → FAILED
 * → APPLYING, WAITING and FAILED → VOID, and every other move refused; the database's guard trigger refuses the same
 * (SignatureRlsIT), and the store checks each move against these before it writes.
 */
class SignatureSlotStateTest {
    private val allowed =
        setOf(
            WAITING to APPLYING,
            WAITING to VOID,
            APPLYING to SIGNED,
            APPLYING to FAILED,
            FAILED to APPLYING,
            FAILED to VOID,
        )

    @Test
    fun `a slot is signed, fails and is tried again, or is void, and moves nowhere else`() {
        val moves =
            SignatureSlotState.entries.flatMap { from ->
                SignatureSlotState.entries.map { to -> (from to to) to SignatureRequestRules.slotMove(from, to) }
            }
        assertThat(moves.filter { it.second }.map { it.first }).containsExactlyInAnyOrderElementsOf(allowed)
        assertThat(moves.filter { !it.second }).hasSize(SignatureSlotState.entries.size * SignatureSlotState.entries.size - allowed.size)
    }

    @Test
    fun `signed and void are final, and an applying slot is never void or waiting again`() {
        listOf(SIGNED, VOID).forEach { final ->
            assertThat(SignatureSlotState.entries.filter { SignatureRequestRules.slotMove(final, it) }).isEmpty()
        }
        assertThat(SignatureRequestRules.slotMove(APPLYING, VOID)).isFalse()
        assertThat(SignatureRequestRules.slotMove(APPLYING, WAITING)).isFalse()
        assertThat(SignatureRequestRules.slotMove(FAILED, SIGNED)).isFalse()
        assertThat(SignatureRequestRules.onClose(APPLYING)).isEqualTo(APPLYING)
    }

    @Test
    fun `whoever may take a slot finds it in a state that moves to applying`() {
        SignatureSlotState.entries.forEach { state ->
            val facts = SlotFacts(java.util.UUID.randomUUID(), null, state)
            val takes =
                SignatureRequestRules.refusal(SignatureRequestState.OPEN, facts, java.util.UUID.randomUUID(), true, listOf(facts)) == null
            if (takes) assertThat(SignatureRequestRules.slotMove(state, APPLYING)).describedAs(state.name).isTrue()
        }
    }
}
