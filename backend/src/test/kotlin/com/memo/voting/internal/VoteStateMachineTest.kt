package com.memo.voting.internal

import com.memo.common.web.RefusedException
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

/**
 * The vote's state machine (design §1.4; test plan T3 `VoteStateMachineTest`): every action in every state, the allowed
 * transitions to their state and the forbidden ones refused with the design's code.
 */
class VoteStateMachineTest {
    private val allowed =
        mapOf(
            (VoteState.PREPARED to VoteAction.EDIT) to VoteState.PREPARED,
            (VoteState.PREPARED to VoteAction.OPEN) to VoteState.OPEN,
            (VoteState.PREPARED to VoteAction.CANCEL) to VoteState.CANCELLED,
            (VoteState.OPEN to VoteAction.CAST) to VoteState.OPEN,
            (VoteState.OPEN to VoteAction.CLOSE) to VoteState.CLOSED,
            (VoteState.OPEN to VoteAction.CLOSE_TIED) to VoteState.AWAITING_CASTING_VOTE,
            (VoteState.OPEN to VoteAction.CANCEL) to VoteState.CANCELLED,
            (VoteState.AWAITING_CASTING_VOTE to VoteAction.CASTING) to VoteState.CLOSED,
            (VoteState.AWAITING_CASTING_VOTE to VoteAction.CANCEL) to VoteState.CANCELLED,
        )

    /** The code each action is refused with outside its states. */
    private val codes =
        mapOf(
            VoteAction.EDIT to "VOTE_NOT_PREPARED",
            VoteAction.OPEN to "WRONG_STATE",
            VoteAction.CLOSE to "VOTE_NOT_OPEN",
            VoteAction.CLOSE_TIED to "VOTE_NOT_OPEN",
            VoteAction.CASTING to "WRONG_STATE",
            VoteAction.CANCEL to "WRONG_STATE",
            VoteAction.CAST to "VOTE_NOT_OPEN",
        )

    @Test
    fun `every allowed transition reaches its state`() {
        allowed.forEach { (from, to) ->
            assertThat(VoteRules.next(from.first, from.second)).describedAs("$from").isEqualTo(to)
        }
    }

    @Test
    fun `every other action is refused with the design's code`() {
        VoteState.entries.forEach { state ->
            VoteAction.entries.filter { (state to it) !in allowed }.forEach { action ->
                val refused = runCatching { VoteRules.next(state, action) }.exceptionOrNull() as? RefusedException
                assertThat(refused?.reason).describedAs("$action in $state").isEqualTo(codes.getValue(action))
            }
        }
    }

    @Test
    fun `closed and cancelled are final, and active and open name the states the design gives them`() {
        listOf(VoteState.CLOSED, VoteState.CANCELLED).forEach { state ->
            assertThat(VoteAction.entries.filter { (state to it) in allowed }).describedAs("$state").isEmpty()
        }
        assertThat(VoteState.entries.filter { it.active })
            .containsExactly(VoteState.PREPARED, VoteState.OPEN, VoteState.AWAITING_CASTING_VOTE)
        assertThat(VoteState.entries.filter { it.open }).containsExactly(VoteState.OPEN, VoteState.AWAITING_CASTING_VOTE)
    }
}
