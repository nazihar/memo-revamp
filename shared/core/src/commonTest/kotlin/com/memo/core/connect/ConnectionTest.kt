package com.memo.core.connect

import com.memo.core.FakeServer
import com.memo.core.ORIGIN
import com.memo.core.Phone
import com.memo.core.Reply
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.platform.DeviceKeyGone
import com.memo.core.problem
import com.memo.core.state
import io.ktor.http.HttpStatusCode
import io.ktor.http.Url
import io.ktor.http.parseQueryString
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.minutes

private const val TOKEN = "POST /api/v1/app/oauth/token"
private const val COUNT = "GET /api/v1/me/notifications/unread-count"

class ConnectionTest {
    private val phone = Phone()
    private val connection get() = phone.core.connection
    private val server = phone.server

    private suspend fun problemOf(block: suspend () -> Unit) = assertFailsWith<AppException> { block() }.problem

    private fun refused(error: String) = Reply("""{"error":"$error"}""", HttpStatusCode.BadRequest)

    @Test
    fun theSignInPageCarriesTheKeyAndAQuestionOfItsOwn() =
        runTest {
            val found = connection.find(" Memo.Example.org/inbox ")
            assertEquals(ORIGIN to "Example Bank", found.origin to found.organisation)
            val page = connection.begin(found)
            val asked = Url(page.url).parameters
            assertTrue(page.url.startsWith("$ORIGIN/api/v1/app/oauth/authorize?"))
            assertEquals("code", asked["response_type"])
            assertEquals("S256", asked["code_challenge_method"])
            assertEquals("Pixel 9", asked["device_name"])
            assertEquals("ANDROID", asked["platform"])
            assertEquals(43, asked["dpop_jkt"]?.length)
            assertTrue(page.state().length in 16..128)
            assertNotEquals(page.state(), connection.begin(found).state())
        }

    @Test
    fun finishingSignsInAndSurvivesARestart() =
        runTest {
            phone.signIn()
            val form = parseQueryString(server.calls(TOKEN).single().body)
            assertEquals("authorization_code" to "c0de", form["grant_type"] to form["code"])
            assertTrue(form["code_verifier"].orEmpty().length >= 43)
            assertEquals(SignInStage.SIGNED_IN, connection.state.value.stage)
            phone.restart()
            assertEquals(
                "Example Bank",
                connection.state.value.server
                    ?.organisation,
            )
        }

    @Test
    fun theAppMayBeClosedWhileTheBrowserIsOpen() =
        runTest {
            val page = connection.begin(connection.find("memo.example.org"))
            phone.restart()
            connection.finish("com.memo.app:/connected?code=x&state=${page.state()}")
            assertEquals(SignInStage.SIGNED_IN, connection.state.value.stage)
        }

    @Test
    fun anAnswerToAnotherQuestionIsIgnoredAndTheRightOneStillWorks() =
        runTest {
            val page = connection.begin(connection.find("memo.example.org"))
            assertEquals(AppProblem.REFUSED, problemOf { connection.finish("com.memo.app:/connected?code=evil&state=other") })
            assertTrue(server.calls(TOKEN).isEmpty())
            connection.finish("com.memo.app:/connected?code=x&state=${page.state()}")
            // A code is used once.
            assertEquals(AppProblem.REFUSED, problemOf { connection.finish("com.memo.app:/connected?code=x&state=${page.state()}") })
        }

    @Test
    fun cancellingOnThePageConnectsNothing() =
        runTest {
            val page = connection.begin(connection.find("memo.example.org"))
            val back = "com.memo.app:/connected?error=access_denied&state=${page.state()}"
            assertEquals(AppProblem.DECLINED, problemOf { connection.finish(back) })
            assertEquals(SignInStage.NOT_CONNECTED, connection.state.value.stage)
        }

    @Test
    fun wrongAddressesSayWhatIsWrong() =
        runTest {
            val find: suspend (String) -> Unit = { connection.find(it) }
            assertEquals(AppProblem.BAD_ADDRESS, problemOf { find("not an address") })
            assertEquals(AppProblem.BAD_ADDRESS, problemOf { find("http://memo.example.org") })
            server.on("GET /api/v1/app/server") { Reply("<html>Welcome</html>") }
            assertEquals(AppProblem.NOT_MEMO, problemOf { find("memo.example.org") })
            server.on("GET /api/v1/app/server") { Reply(FakeServer.SERVER.replace("\"1.0.0\"", "\"1.10\"")) }
            assertEquals(AppProblem.UPDATE_NEEDED, problemOf { find("memo.example.org") })
            server.online = false
            assertEquals(AppProblem.OFFLINE, problemOf { find("memo.example.org") })
        }

    @Test
    fun aServerCannotSendThePersonToAnotherAddress() =
        runTest {
            for ((from, to) in listOf(
                "/api/v1/app/oauth/authorize" to "//evil.example/authorize",
                "/api/v1/app/oauth/token" to "https://evil.example/token",
                "com.memo.app:/connected" to "https://evil.example/",
            )) {
                server.on("GET /api/v1/app/server") { Reply(FakeServer.SERVER.replace(from, to)) }
                assertEquals(AppProblem.NOT_MEMO, problemOf { connection.find("memo.example.org") }, to)
            }
        }

    @Test
    fun manyCallsAtOnceRenewTheTokenOnce() =
        runTest {
            phone.signIn()
            server.on(COUNT) { Reply("""{"count":3}""") }
            phone.clock.pass(11.minutes)
            val counts = List(8) { async { phone.core.notifications.unreadCount() } }.awaitAll()
            assertEquals(List(8) { 3 }, counts)
            assertEquals(2, server.calls(TOKEN).size)
            assertEquals("refresh-1", parseQueryString(server.calls(TOKEN).last().body)["refresh_token"])
            assertTrue(server.calls(COUNT).all { it.token == "DPoP access-2" && it.proof != null })
        }

    @Test
    fun aRefusedTokenIsRenewedAndTheCallRepeatedOnce() =
        runTest {
            phone.signIn()
            server.on(COUNT) { if (it.token == "DPoP access-1") problem(401, "app-token-invalid") else Reply("""{"count":1}""") }
            assertEquals(1, phone.core.notifications.unreadCount())
            assertEquals(2, server.calls(COUNT).size)
            assertEquals(
                2,
                server
                    .calls(COUNT)
                    .map { it.proof }
                    .toSet()
                    .size,
            )
        }

    @Test
    fun aRemovedPhoneErasesEverythingAndSaysSo() =
        runTest {
            phone.signIn()
            server.on(COUNT) { problem(401, "app-token-invalid") }
            server.on(TOKEN) { refused("invalid_grant") }
            assertEquals(AppProblem.SIGNED_OUT, problemOf { phone.core.notifications.unreadCount() })
            assertEquals(SignInStage.SIGNED_OUT, connection.state.value.stage)
            assertNull(phone.deviceKey.current())
            assertTrue(phone.biometric.erased)
            phone.restart()
            assertEquals(SignInStage.SIGNED_OUT, connection.state.value.stage)
            connection.acknowledge()
            assertEquals(SignInStage.NOT_CONNECTED, connection.state.value.stage)
        }

    @Test
    fun aKeyThatCannotBeErasedDoesNotKeepTheRest() =
        runTest {
            phone.signIn()
            phone.deviceKey.stuck = true
            connection.eraseAfterLostKey()
            assertEquals(SignInStage.SIGNED_OUT, connection.state.value.stage)
            assertTrue(phone.biometric.erased)
            phone.restart()
            assertEquals(SignInStage.SIGNED_OUT, connection.state.value.stage)
        }

    @Test
    fun aWrongClockIsSetRightAndErasesNothing() =
        runTest {
            phone.signIn()
            server.on(COUNT) { Reply("""{"count":1}""") }
            phone.clock.pass(11.minutes)
            server.ahead = 20.minutes
            var tries = 0
            server.on(TOKEN) { if (++tries == 1) refused("invalid_dpop_proof") else server.giveTokens() }
            assertEquals(1, phone.core.notifications.unreadCount())
            assertEquals(2, tries)
        }

    @Test
    fun noConnectionOrASuspendedOrganisationErasesNothing() =
        runTest {
            phone.signIn()
            phone.clock.pass(11.minutes)
            server.online = false
            assertEquals(AppProblem.OFFLINE, problemOf { phone.core.notifications.unreadCount() })
            server.online = true
            server.on(TOKEN) { problem(403, "tenant-suspended") }
            assertEquals(AppProblem.SUSPENDED, problemOf { phone.core.notifications.unreadCount() })
            assertEquals(SignInStage.SIGNED_IN, connection.state.value.stage)
        }

    @Test
    fun aRenewalThatEndsAfterEverythingWasErasedChangesNothing() =
        runTest {
            for (answer in listOf({ server.giveTokens() }, { refused("invalid_grant") })) {
                phone.signIn()
                phone.clock.pass(11.minutes)
                server.on(TOKEN) {
                    connection.eraseAfterLostKey()
                    answer()
                }
                assertEquals(AppProblem.SIGNED_OUT, problemOf { phone.core.notifications.unreadCount() })
                assertEquals(SignInStage.SIGNED_OUT, connection.state.value.stage)
                server.on(TOKEN) { server.giveTokens() }
            }
        }

    @Test
    fun anAppTheServerNoLongerTakesIsToldAtTheNextCheckIn() =
        runTest {
            phone.signIn()
            phone.core.checkIn()
            server.on("GET /api/v1/app/server") { Reply(FakeServer.SERVER.replace("\"1.0.0\"", "\"9.0.0\"")) }
            assertEquals(AppProblem.UPDATE_NEEDED, problemOf { phone.core.checkIn() })
            assertEquals(SignInStage.SIGNED_IN, connection.state.value.stage)
        }

    @Test
    fun aRestoredPhoneWithoutItsKeyIsSignedOut() =
        runTest {
            phone.signIn()
            phone.deviceKey.erase()
            phone.restart()
            assertEquals(SignInStage.SIGNED_OUT, connection.state.value.stage)
        }

    @Test
    fun aKeyThatIsGoneEndsTheSignInAndDoesNotLookLikeNoConnection() =
        runTest {
            val losses = listOf({ phone.deviceKey.erase() }, { phone.deviceKey.refusal = DeviceKeyGone() })
            for (lose in losses) {
                // At a call, and at the renewal before one.
                for (wait in listOf(0.minutes, 11.minutes)) {
                    phone.signIn()
                    phone.clock.pass(wait)
                    lose()
                    assertEquals(AppProblem.SIGNED_OUT, problemOf { phone.core.notifications.unreadCount() })
                    assertEquals(SignInStage.SIGNED_OUT, connection.state.value.stage)
                    assertTrue(server.calls(COUNT).isEmpty())
                    phone.deviceKey.refusal = null
                }
            }
        }

    @Test
    fun aKeyThatRefusesForAMomentSignsNobodyOut() =
        runTest {
            phone.signIn()
            server.on(COUNT) { Reply("""{"count":1}""") }
            phone.deviceKey.refusal = IllegalStateException("the phone is busy")
            assertEquals(AppProblem.OFFLINE, problemOf { phone.core.notifications.unreadCount() })
            phone.deviceKey.refusal = null
            phone.deviceKey.stuck = true
            assertEquals(AppProblem.OFFLINE, problemOf { phone.core.notifications.unreadCount() })
            phone.restart()
            assertEquals(SignInStage.SIGNED_IN, connection.state.value.stage)
            phone.deviceKey.stuck = false
            assertEquals(1, phone.core.notifications.unreadCount())
        }

    @Test
    fun aKeyThatIsGoneWhileSigningOutIsNoRemoval() =
        runTest {
            phone.signIn()
            server.on("DELETE /api/v1/app/device") {
                phone.deviceKey.erase()
                assertEquals(AppProblem.SIGNED_OUT, problemOf { phone.core.notifications.unreadCount() })
                assertEquals(SignInStage.SIGNED_IN, connection.state.value.stage)
                Reply(status = HttpStatusCode.NoContent)
            }
            connection.signOut()
            assertEquals(SignInStage.NOT_CONNECTED, connection.state.value.stage)
        }

    @Test
    fun signingOutForgetsEverythingEvenWithoutAConnection() =
        runTest {
            phone.signIn()
            server.online = false
            connection.signOut()
            assertEquals(SignInStage.NOT_CONNECTED, connection.state.value.stage)
            assertNull(phone.deviceKey.current())
            assertTrue(phone.secrets.values.isEmpty())
        }

    @Test
    fun someoneWhoSignsOutIsNeverToldThePhoneWasRemoved() =
        runTest {
            phone.signIn()
            val seen = mutableListOf<SignInStage>()
            // The server has ended the sign-in, and its answer is still on the way: another call is refused before it.
            server.on("DELETE /api/v1/app/device") {
                server.on(COUNT) { problem(401, "app-token-invalid") }
                server.on(TOKEN) { refused("invalid_grant") }
                assertEquals(AppProblem.SIGNED_OUT, problemOf { phone.core.notifications.unreadCount() })
                seen += connection.state.value.stage
                Reply(status = HttpStatusCode.NoContent)
            }
            connection.signOut()
            seen += connection.state.value.stage
            assertEquals(listOf(SignInStage.SIGNED_IN, SignInStage.NOT_CONNECTED), seen)
            assertNull(phone.deviceKey.current())
            assertTrue(phone.secrets.values.isEmpty())

            // The next sign-in is told again when it is removed.
            server.on(TOKEN) { server.giveTokens() }
            phone.signIn()
            server.on(TOKEN) { refused("invalid_grant") }
            assertEquals(AppProblem.SIGNED_OUT, problemOf { phone.core.notifications.unreadCount() })
            assertEquals(SignInStage.SIGNED_OUT, connection.state.value.stage)
        }

    @Test
    fun versionsAreComparedNumberByNumber() {
        assertTrue(olderThan("1.4.2", "1.10"))
        assertTrue(!olderThan("1.10", "1.4.2"))
        assertTrue(!olderThan("1.0", "1.0.0"))
    }
}
