package com.memo.core.notifications

import com.memo.core.Phone
import com.memo.core.Reply
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.connect.SignInStage
import com.memo.core.memos.MEMO
import com.memo.core.memos.serveMemo
import com.memo.core.problem
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.test.runTest
import okio.Path.Companion.toPath
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

private const val PUT = "PUT /api/v1/app/device/push"
private const val DELETE = "DELETE /api/v1/app/device/push"
private const val TOKEN = "POST /api/v1/app/oauth/token"

class PushTest {
    private val phone = Phone()
    private val push get() = phone.core.push

    @Test
    fun theAddressGoesToTheServerOnlyAfterAYes() =
        runTest {
            phone.signIn()
            phone.server.on(PUT) { Reply() }
            assertFalse(push.asked)
            push.register("an-address")
            assertTrue(phone.server.calls(PUT).isEmpty())
            push.answer(yes = true)
            phone.restart()
            push.register("an-address")
            assertEquals(
                """{"address":"an-address"}""",
                phone.server
                    .calls(PUT)
                    .single()
                    .body,
            )
        }

    @Test
    fun theyStayOnUntilTheServerWasTold() =
        runTest {
            phone.signIn()
            push.answer(yes = true)
            phone.server.on(DELETE) { problem(503, "unavailable") }
            assertFailsWith<AppException> { push.turnOff() }
            assertTrue(push.wanted)
            phone.server.on(DELETE) { Reply() }
            push.turnOff()
            assertFalse(push.wanted)
            assertTrue(push.asked)
        }

    @Test
    fun theNextPersonIsAskedAgain() =
        runTest {
            phone.signIn()
            push.answer(yes = true)
            phone.core.connection.signOut()
            assertFalse(push.wanted)
            phone.signIn()
            assertFalse(push.asked)
        }

    @Test
    fun aForgedCheckErasesNothing() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            phone.core.memos.page(MEMO)
            push.check()
            assertEquals(2, phone.server.tokensGiven)
            phone.server.online = false
            assertEquals(AppProblem.OFFLINE, assertFailsWith<AppException> { push.check() }.problem)
            assertEquals(
                "Term loan",
                phone.core.memos
                    .page(MEMO)
                    .memo.subject,
            )
        }

    @Test
    fun aRemovedPhoneErasesItselfAtTheCheckAlsoWithoutItsMemosKey() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            phone.core.memos.page(MEMO)
            phone.restart()
            phone.secrets.locked = true
            phone.server.on(TOKEN) { Reply("""{"error":"invalid_grant"}""", HttpStatusCode.BadRequest) }
            assertEquals(AppProblem.SIGNED_OUT, assertFailsWith<AppException> { push.check() }.problem)
            assertEquals(SignInStage.SIGNED_OUT, phone.core.connection.state.value.stage)
            assertFalse(phone.files.exists(Phone.FOLDER.toPath()))
        }

    @Test
    fun aFullPhoneRenewsAndErasesAllTheSame() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            phone.core.memos.page(MEMO)
            phone.secrets.full = true
            push.check()
            assertEquals(2, phone.server.tokensGiven)
            phone.server.on(TOKEN) { Reply("""{"error":"invalid_grant"}""", HttpStatusCode.BadRequest) }
            assertEquals(AppProblem.SIGNED_OUT, assertFailsWith<AppException> { push.check() }.problem)
            assertFalse(phone.files.exists(Phone.FOLDER.toPath()))
        }

    @Test
    fun aLockedPhoneNeitherReadsNorLosesItsMemos() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            phone.core.memos.page(MEMO)
            phone.restart()
            phone.server.online = false
            phone.secrets.locked = true
            assertEquals(AppProblem.OFFLINE, assertFailsWith<AppException> { phone.core.memos.page(MEMO) }.problem)
            phone.secrets.locked = false
            assertEquals(
                "Term loan",
                phone.core.memos
                    .page(MEMO)
                    .memo.subject,
            )
        }
}
