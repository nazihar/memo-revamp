package com.memo.core.memos

import com.memo.core.Phone
import com.memo.core.Reply
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.platform.BiometricOutcome
import com.memo.core.problem
import kotlinx.coroutines.test.runTest
import okio.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val APPROVE = "POST /api/v1/tasks/t1/approve"
private const val ANSWER = """{"id":"$MEMO","subject":"Term loan","status":"APPROVED","type":{"id":"ty","name":"Credit"}}"""

class DecisionsTest {
    private val phone = Phone()
    private val decisions get() = phone.core.decisions
    private val approval = Decision(MEMO, "t1", DecisionKind.APPROVE, signatureId = "s1")

    private suspend fun ready(biometric: Boolean = false) {
        phone.server.on("GET /api/v1/app/device") { Reply("""{"id":"d1","biometricOn":$biometric,"savedMemoDays":7}""") }
        phone.signIn()
        phone.serveMemo()
        phone.server.on("POST /api/v1/app/challenges") { Reply("""{"challenge":"c"}""") }
        phone.server.on("POST /api/v1/app/step-up") { Reply() }
        phone.server.on(APPROVE) { Reply(ANSWER) }
    }

    private suspend fun problemOf(block: suspend () -> Unit) = assertFailsWith<AppException> { block() }.problem

    @Test
    fun anApprovalIsConfirmedFirstThenSentWithTheSignatureShown() =
        runTest {
            ready(biometric = true)
            assertEquals(MemoStatus.APPROVED, decisions.send(approval).status)
            val order = phone.server.asked.map { it.path.substringAfterLast('/') }
            assertTrue(order.indexOf("step-up") in 0..<order.indexOf("approve"))
            val sent = phone.server.calls(APPROVE).single()
            assertEquals("""{"signatureId":"s1"}""", sent.body)
            assertEquals(approval.key, sent.key)
            assertNull(
                decisions.notConfirmed(
                    phone.core.memos
                        .page(MEMO)
                        .memo,
                ),
            )
        }

    @Test
    fun aClosedPromptSendsNothing() =
        runTest {
            ready(biometric = true)
            phone.biometric.outcome = BiometricOutcome.CANCELLED
            assertEquals(AppProblem.CANCELLED, problemOf { decisions.send(approval) })
            assertTrue(phone.server.calls(APPROVE).isEmpty())
        }

    @Test
    fun aFaceTheServerDoesNotTakeAsksForTheCode() =
        runTest {
            ready(biometric = true)
            phone.server.on("POST /api/v1/app/step-up") { problem(401, "invalid-credentials") }
            assertEquals(AppProblem.BIOMETRIC_FAILED, problemOf { decisions.send(approval) })
            assertTrue(phone.server.calls(APPROVE).isEmpty())
            assertFalse(decisions.mayHaveArrived(approval))
        }

    @Test
    fun onlyWhatLeftThePhoneMayHaveArrived() =
        runTest {
            ready(biometric = true)
            phone.server.on("POST /api/v1/app/challenges") { throw IOException("no network") }
            assertEquals(AppProblem.OFFLINE, problemOf { decisions.send(approval) })
            assertFalse(decisions.mayHaveArrived(approval))
            phone.server.on(APPROVE) { throw IOException("lost") }
            assertEquals(AppProblem.OFFLINE, problemOf { decisions.sendConfirmed(approval) })
            assertTrue(decisions.mayHaveArrived(approval))
        }

    @Test
    fun aDecisionThePhoneCannotKeepIsNotSent() =
        runTest {
            ready()
            phone.secrets.broken = true
            assertEquals(AppProblem.NOT_SAVED, problemOf { decisions.sendConfirmed(approval) })
            assertTrue(phone.server.calls(APPROVE).isEmpty())
        }

    @Test
    fun withoutBiometricsTheServerAsksForTheCodeAndTheSameKeyGoesAgain() =
        runTest {
            ready()
            phone.server.on(APPROVE) { problem(401, "step-up-required") }
            assertEquals(AppProblem.STEP_UP_REQUIRED, problemOf { decisions.send(approval) })
            assertNull(
                decisions.notConfirmed(
                    phone.core.memos
                        .page(MEMO)
                        .memo,
                ),
            )
            phone.server.on(APPROVE) { Reply(ANSWER) }
            decisions.sendConfirmed(approval)
            assertEquals(
                1,
                phone.server
                    .calls(APPROVE)
                    .map { it.key }
                    .toSet()
                    .size,
            )
        }

    @Test
    fun aLostAnswerIsKeptThroughARestartAndRepeatedWithTheSameKey() =
        runTest {
            ready()
            val memo =
                phone.core.memos
                    .page(MEMO)
                    .memo
            phone.server.on(APPROVE) { throw IOException("lost on the way back") }
            assertEquals(AppProblem.OFFLINE, problemOf { decisions.send(approval) })
            phone.restart()
            val waiting = assertNotNull(decisions.notConfirmed(memo))
            assertEquals(approval.copy(unconfirmed = true), waiting)
            phone.server.on(APPROVE) { Reply(ANSWER) }
            decisions.send(waiting)
            assertEquals(
                1,
                phone.server
                    .calls(APPROVE)
                    .map { it.key }
                    .toSet()
                    .size,
            )
            assertNull(decisions.notConfirmed(memo))
        }

    @Test
    fun aLostAnswerIsDroppedWhenTheTaskIsNoLongerTheirs() =
        runTest {
            ready()
            phone.server.on(APPROVE) { throw IOException("lost") }
            problemOf { decisions.send(approval) }
            phone.serveMemo(actions = "[]", task = "null")
            assertNull(
                decisions.notConfirmed(
                    phone.core.memos
                        .page(MEMO)
                        .memo,
                ),
            )
        }

    @Test
    fun aRefusedDecisionLeavesNothingWaiting() =
        runTest {
            ready()
            phone.server.on(APPROVE) { problem(409, "conflict", "SIGNATURE_CHANGED") }
            val refused = assertFailsWith<AppException> { decisions.send(approval) }
            assertEquals(AppProblem.CONFLICT to "SIGNATURE_CHANGED", refused.problem to refused.reason)
            assertNull(
                decisions.notConfirmed(
                    phone.core.memos
                        .page(MEMO)
                        .memo,
                ),
            )
        }

    @Test
    fun eachKindGoesToItsOwnAddressWithItsOwnBody() =
        runTest {
            ready()
            val cases =
                listOf(
                    Decision(MEMO, "t1", DecisionKind.RETURN, " Why ") to """tasks/t1/return {"remark":"Why"}""",
                    Decision(MEMO, "t1", DecisionKind.ASK, "Q", listOf("p")) to """tasks/t1/ask {"remark":"Q","to":"p"}""",
                    Decision(MEMO, "t1", DecisionKind.REFER, "Q", listOf("p", "r")) to """tasks/t1/refer {"remark":"Q","to":["p","r"]}""",
                    Decision(MEMO, "t1", DecisionKind.SEND_BACK, "W", stepId = "s") to
                        """tasks/t1/send-back {"remark":"W","targetStepId":"s"}""",
                    Decision(MEMO, null, DecisionKind.RESUBMIT) to """memos/$MEMO/resubmit {}""",
                )
            for ((decision, expected) in cases) {
                val (path, body) = expected.split(' ', limit = 2)
                phone.server.on("POST /api/v1/$path") { Reply(ANSWER) }
                decisions.send(decision)
                assertEquals(
                    path to body,
                    phone.server.asked
                        .last()
                        .let { it.path.removePrefix("/api/v1/") to it.body },
                )
            }
        }

    @Test
    fun whatIsMissingIsSaidBeforeSending() {
        assertEquals(Missing.REMARK, Decision(MEMO, "t", DecisionKind.RETURN, "  ").missing())
        assertEquals(Missing.PERSON, Decision(MEMO, "t", DecisionKind.DELEGATE).missing())
        assertEquals(Missing.STEP, Decision(MEMO, "t", DecisionKind.SEND_BACK, "x").missing())
        assertNull(Decision(MEMO, "t", DecisionKind.APPROVE).missing())
    }
}
