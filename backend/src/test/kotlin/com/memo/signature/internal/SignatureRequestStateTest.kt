package com.memo.signature.internal

import com.memo.common.web.RefusedException
import com.memo.signature.internal.SignatureRequestRules.ALREADY_SIGNED
import com.memo.signature.internal.SignatureRequestRules.ALREADY_SIGNER
import com.memo.signature.internal.SignatureRequestRules.BUSY
import com.memo.signature.internal.SignatureRequestRules.NOT_A_SIGNER
import com.memo.signature.internal.SignatureRequestRules.NOT_OPEN
import com.memo.signature.internal.SignatureRequestState.CANCELLED
import com.memo.signature.internal.SignatureRequestState.COMPLETE
import com.memo.signature.internal.SignatureRequestState.OPEN
import com.memo.signature.internal.SignatureRequestState.SUPERSEDED
import com.memo.signature.internal.SignatureSlotState.APPLYING
import com.memo.signature.internal.SignatureSlotState.FAILED
import com.memo.signature.internal.SignatureSlotState.SIGNED
import com.memo.signature.internal.SignatureSlotState.VOID
import com.memo.signature.internal.SignatureSlotState.WAITING
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * The request's state machine and the slot rules (design E06 §1.2; test plan T3 `SignatureRequestStateTest`): OPEN moves
 * to COMPLETE, SUPERSEDED or CANCELLED and nowhere else; a closed request takes no move; which slot an actor may take.
 */
class SignatureRequestStateTest {
    private val chair = UUID.randomUUID()
    private val secretary = UUID.randomUUID()

    private fun slot(
        state: SignatureSlotState,
        signer: UUID? = null,
    ) = SlotFacts(UUID.randomUUID(), signer, state)

    private fun refused(block: () -> Any?): String? = (runCatching(block).exceptionOrNull() as? RefusedException)?.reason

    @Test
    fun `an open request completes once every slot is signed or void, and stays open before`() {
        assertThat(SignatureRequestRules.afterSigning(OPEN, listOf(slot(SIGNED, chair), slot(SIGNED, secretary)))).isEqualTo(COMPLETE)
        assertThat(SignatureRequestRules.afterSigning(OPEN, listOf(slot(SIGNED, chair), slot(VOID)))).isEqualTo(COMPLETE)
        SignatureSlotState.entries.filter { it != SIGNED && it != VOID }.forEach { left ->
            assertThat(SignatureRequestRules.afterSigning(OPEN, listOf(slot(SIGNED, chair), slot(left)))).isEqualTo(OPEN)
        }
    }

    @Test
    fun `an open request is superseded or cancelled, and a closed one is left as it is or refused`() {
        assertThat(SignatureRequestRules.supersede(OPEN)).isEqualTo(SUPERSEDED)
        assertThat(SignatureRequestRules.cancel(OPEN, listOf(slot(WAITING), slot(SIGNED, chair), slot(FAILED)))).isEqualTo(CANCELLED)
        listOf(COMPLETE, SUPERSEDED, CANCELLED).forEach { closed ->
            assertThat(closed.closed).isTrue()
            assertThat(SignatureRequestRules.supersede(closed)).isNull()
            assertThat(refused { SignatureRequestRules.cancel(closed, emptyList()) }).isEqualTo(NOT_OPEN)
            assertThat(refused { SignatureRequestRules.afterSigning(closed, listOf(slot(SIGNED, chair))) }).isEqualTo(NOT_OPEN)
            assertThat(refused { SignatureRequestRules.requireOpen(closed) }).isEqualTo(NOT_OPEN)
        }
        assertThat(OPEN.closed).isFalse()
        assertThat(refused { SignatureRequestRules.requireOpen(OPEN) }).isNull()
    }

    @Test
    fun `no cancel while a signature is being applied`() {
        assertThat(refused { SignatureRequestRules.cancel(OPEN, listOf(slot(APPLYING, chair), slot(WAITING))) }).isEqualTo(BUSY)
    }

    @Test
    fun `closing voids the waiting and failed slots and keeps the rest`() {
        assertThat(SignatureSlotState.entries.associateWith(SignatureRequestRules::onClose)).isEqualTo(
            mapOf(WAITING to VOID, APPLYING to APPLYING, SIGNED to SIGNED, FAILED to VOID, VOID to VOID),
        )
    }

    @Test
    fun `who may take a slot`() {
        val named = slot(WAITING, chair)
        val open = slot(WAITING)
        val all = listOf(named, open)

        fun refusal(
            state: SignatureRequestState = OPEN,
            of: SlotFacts,
            actor: UUID,
            eligible: Boolean = true,
            slots: List<SlotFacts> = all,
        ) = SignatureRequestRules.refusal(state, of, actor, eligible, slots)

        // Their own named slot, or an open one they are eligible for; a failed one is tried again.
        assertThat(refusal(of = named, actor = chair)).isNull()
        assertThat(refusal(of = open, actor = secretary)).isNull()
        assertThat(refusal(of = slot(FAILED, chair), actor = chair)).isNull()
        // Someone else's slot, an open one they are not eligible for, or a void one.
        assertThat(refusal(of = named, actor = secretary)).isEqualTo(NOT_A_SIGNER)
        assertThat(refusal(of = open, actor = secretary, eligible = false)).isEqualTo(NOT_A_SIGNER)
        assertThat(refusal(of = slot(VOID), actor = secretary)).isEqualTo(NOT_A_SIGNER)
        // One person signs once: the chair holding the named slot may not also take the open one.
        assertThat(refusal(of = open, actor = chair)).isEqualTo(ALREADY_SIGNER)
        // Signed, being applied, or the request closed.
        assertThat(refusal(of = slot(SIGNED, chair), actor = chair)).isEqualTo(ALREADY_SIGNED)
        assertThat(refusal(of = slot(APPLYING, chair), actor = chair)).isEqualTo(BUSY)
        listOf(COMPLETE, SUPERSEDED, CANCELLED).forEach {
            assertThat(refusal(state = it, of = named, actor = chair)).isEqualTo(NOT_OPEN)
        }
    }
}
