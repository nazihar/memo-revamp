package com.memo.core.memos

import com.memo.core.NOW
import com.memo.core.Phone
import com.memo.core.Reply
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.connect.SignInStage
import com.memo.core.problem
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import okio.Path.Companion.toPath
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.hours

internal const val MEMO = "4a9b0a52-5a5e-4d3e-9f0a-0a6a4f3b2c11"
private const val TASKS = "POST /api/v1/inbox/tasks/query"
private const val MEMOS = "POST /api/v1/inbox/memos/query"

private fun task(
    id: String,
    due: String?,
    at: String = "2026-11-10T08:00:00Z",
    subject: String? = "Subject $id",
) = """{"taskId":"$id","action":"APPROVE","kind":"DECIDE","assignedAt":"$at",""" +
    """${due?.let { "\"dueAt\":\"$it\"," }.orEmpty()}"memo":{"id":"m-$id","restricted":${subject == null}""" +
    """${subject?.let { ",\"subject\":\"$it\"" }.orEmpty()}},"from":{"id":"u","name":"Nadia Islam"},"round":1,"shared":false,""" +
    """"unread":true,"watching":false}"""

/** A memo at a step of the reader's, with a document, two attachments and one earlier round. */
internal fun Phone.serveMemo(
    actions: String = """["APPROVE","RETURN","REJECT","SOMETHING_NEW"]""",
    task: String = """{"id":"t1","role":"DECIDE","shared":false,"waiting":false}""",
) {
    val path = "GET /api/v1/memos/$MEMO"
    server.on(path) {
        Reply(
            """{"id":"$MEMO","subject":"Term loan","reference":"CR/2026/0142","status":"IN_REVIEW",
            "type":{"id":"ty","name":"Credit"},
            "round":2,"allowedActions":$actions,"myTask":$task,"rendition":"NONE","counts":{"attachments":2,"notes":1},
            "document":{"fileId":"f1","versionId":"v1","name":"memo.docx","number":2,"sizeBytes":10},
            "progress":[{"ordinal":1,"of":2,"title":"Head of Risk","who":[],"state":"A_NEW_STATE","round":2}]}""",
        )
    }
    server.on("$path/attachments") {
        Reply(
            """[{"id":"a2","position":2,"restricted":true},{"id":"a1","position":1,"title":"Valuation","fileId":"f2",
            "versionId":"v2","restricted":false}]""",
        )
    }
    server.on("$path/history") {
        Reply(
            """[{"round":1,"current":false,"actions":[
              {"seq":1,"kind":"SUBMIT","actor":{"id":"n","name":"Nadia Islam"},"to":[{"id":"k","name":"Kamal"}],"occurredAt":"2026-11-03T03:20:00Z"},
              {"seq":2,"kind":"NOTIFY","actor":{"id":"n","name":"Nadia Islam"},"to":[],"occurredAt":"2026-11-03T03:20:00Z"},
              {"seq":3,"kind":"RETURN","actor":{"id":"k","name":"Kamal"},"to":[],"occurredAt":"2026-11-05T08:40:00Z","remark":"Attach it"}]},
             {"round":2,"current":true,"actions":[
              {"seq":4,"kind":"RESUBMIT","actor":{"id":"n","name":"Nadia Islam"},"to":[],"occurredAt":"2026-11-08T05:05:00Z"},
              {"seq":5,"kind":"REFER","actor":{"id":"k","name":"Kamal"},"to":[{"id":"me","name":"Me"}],
               "occurredAt":"2026-11-09T05:05:00Z","remark":"Long enough?"},
              {"seq":6,"kind":"REFER","actor":{"id":"k","name":"Kamal"},"to":[{"id":"else","name":"E"}],
               "occurredAt":"2026-11-09T06:05:00Z","remark":"Not for me"}]}]""",
        )
    }
    server.on("$path/notes") {
        Reply(
            """{"canWrite":true,"entries":[
              {"id":"1","author":{"id":"k","name":"Kamal"},"kind":"REMARK",
               "createdAt":"2026-11-05T08:40:00Z","round":1,"text":"Attach it"},
              {"id":"2","author":{"id":"s","name":"Shirin"},"kind":"COMMENT",
               "createdAt":"2026-11-09T09:00:00Z","round":2,"text":"Looks fine"}]}""",
        )
    }
    server.on("GET /api/v1/me") { Reply("""{"id":"me","displayName":"Me","email":"","mfaEnrolled":true,"tenantAdmin":false}""") }
}

class MemosTest {
    private val phone = Phone()
    private val memos get() = phone.core.memos
    private val lists get() = phone.core.lists

    private suspend fun problemOf(block: suspend () -> Unit) = assertFailsWith<AppException> { block() }.problem

    @Test
    fun waitingPutsMemosSentBackAmongTheTasks() =
        runTest {
            phone.signIn()
            phone.server.on(TASKS) { asked ->
                if ("cursor" in asked.body) {
                    Reply("""{"items":[${task("c", null, "2026-11-12T08:00:00Z", subject = null)}],"total":3}""")
                } else {
                    val items = listOf(task("a", "2026-11-17T09:00:00Z"), task("b", "2026-11-20T09:00:00Z"))
                    Reply("""{"items":$items,"nextCursor":"n","total":3}""")
                }
            }
            phone.server.on(MEMOS) {
                Reply(
                    """{"items":[{"id":"r","subject":"Branch","status":"RETURNED","type":{"id":"t","name":"T"},"part":"INITIATOR",
                    "returned":{"at":"2026-11-11T08:00:00Z","by":{"id":"s","name":"Shirin"},"remark":"Add Sylhet"},
                    "updatedAt":"2026-11-11T08:00:00Z","round":1,"holders":[]}],"total":1}""",
                )
            }
            val list = lists.waiting()
            assertEquals(listOf("a", "b", "returned:r", "c"), list.rows.map { it.id })
            assertEquals(4, list.total)
            assertEquals("Add Sylhet", list.rows[2].remark)
            assertTrue(!list.rows[3].canOpen)
            assertEquals("b", list.nextAfter("m-a")?.id)

            phone.server.online = false
            phone.restart()
            val saved = lists.waiting()
            assertEquals(list.rows, saved.rows)
            assertEquals(NOW, saved.savedAt)
        }

    @Test
    fun aMemosPageShowsOnlyWhatTheAppKnows() =
        runTest {
            phone.signIn()
            phone.serveMemo(task = """{"id":"t1","role":"OPINION","shared":false,"waiting":false}""")
            val page = memos.page(MEMO)
            assertEquals(listOf(DecisionKind.APPROVE, DecisionKind.RETURN, DecisionKind.REJECT), page.memo.choices)
            assertEquals(
                StepState.OTHER,
                page.memo.progress
                    .single()
                    .state,
            )
            assertEquals(listOf("a1", "a2"), page.attachments.map { it.id })
            assertEquals(listOf(2, 1), page.sheet.map { it.round })
            assertEquals(
                listOf(ActionKind.NOTE, ActionKind.REFER, ActionKind.REFER, ActionKind.RESUBMIT),
                page.sheet[0].entries.map { it.kind },
            )
            assertEquals(listOf(ActionKind.RETURN, ActionKind.SUBMIT), page.sheet[1].entries.map { it.kind })
            assertEquals("Long enough?", page.asked?.text)
            assertNull(page.savedAt)
            assertEquals("me", page.me)
            assertNull(page.documentPages)
        }

    @Test
    fun anOpenedMemoIsReadableOfflineForSevenDays() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            val page = memos.page(MEMO)
            phone.server.online = false
            phone.restart()
            phone.clock.pass(6.days)
            assertEquals(page.copy(savedAt = NOW), memos.page(MEMO))
            // Reading the copy did not make it stay longer.
            phone.clock.pass(1.days)
            assertEquals(AppProblem.OFFLINE, problemOf { memos.page(MEMO) })
            assertTrue(phone.files.list(FOLDER).any { it.name.startsWith("memo-") })
            phone.core.tidy()
            assertTrue(phone.files.list(FOLDER).none { it.name.startsWith("memo-") })
        }

    @Test
    fun settingTheClockBackDoesNotBringAMemoBack() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            memos.page(MEMO)
            phone.clock.pass(6.days)
            phone.core.tidy()
            phone.server.online = false
            phone.clock.pass((-5).days)
            assertEquals(AppProblem.OFFLINE, problemOf { memos.page(MEMO) })
            // A clock an hour out is only a clock an hour out.
            phone.clock.pass(5.days - 1.hours)
            assertNotNull(memos.page(MEMO).savedAt)
        }

    @Test
    fun aMemoThePersonMayNoLongerReadIsErased() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            memos.page(MEMO)
            phone.server.on("GET /api/v1/memos/$MEMO") { problem(404, "not-found") }
            assertEquals(AppProblem.NOT_FOUND, problemOf { memos.page(MEMO) })
            assertTrue(phone.files.list(FOLDER).none { it.name.startsWith("memo-") })
        }

    @Test
    fun nothingIsSavedBeforeTheOrganisationSaidForHowLong() =
        runTest {
            phone.server.on("GET /api/v1/app/device") { throw okio.IOException("no answer") }
            phone.signIn()
            phone.serveMemo()
            memos.page(MEMO)
            phone.server.online = false
            assertEquals(AppProblem.OFFLINE, problemOf { memos.page(MEMO) })
        }

    /** The memos show as soon as the person is signed in; what the organisation allows may arrive later than the first tap. */
    @Test
    fun aMemoOpenedBeforeTheOrganisationSaidForHowLongIsSaved() =
        runTest {
            val late = CompletableDeferred<Unit>()
            var asked = 0
            phone.server.on("GET /api/v1/app/device") {
                if (asked++ == 0) late.await()
                Reply("""{"id":"d1","savedMemoDays":7}""")
            }
            phone.server.on(TASKS) { Reply("""{"items":[${task("a", null)}],"total":1}""") }
            phone.server.on(MEMOS) { Reply("""{"items":[]}""") }
            phone.serveMemo()
            val signingIn = launch { phone.signIn() }
            phone.core.connection.state
                .first { it.stage == SignInStage.SIGNED_IN }
            lists.waiting()
            memos.page(MEMO)
            late.complete(Unit)
            signingIn.join()

            phone.server.online = false
            assertNotNull(lists.waiting().savedAt)
            assertNotNull(memos.page(MEMO).savedAt)
        }

    @Test
    fun aMemoIsShownWhenThePhoneCannotSaveIt() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            phone.secrets.broken = true
            assertEquals("Term loan", memos.page(MEMO).memo.subject)
        }

    @Test
    fun aClockThatWasFarAheadIsSetRightByTheServer() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            phone.clock.pass(30.days)
            phone.restart()
            phone.core.tidy()
            phone.clock.pass((-30).days)
            phone.restart()
            phone.core.memos.page(MEMO)
            phone.server.online = false
            assertNotNull(
                phone.core.memos
                    .page(MEMO)
                    .savedAt,
            )
        }

    @Test
    fun allWaitingTasksAreAskedForAHundredAtATime() =
        runTest {
            phone.signIn()
            phone.server.on(TASKS) { Reply("""{"items":[]}""") }
            phone.server.on(MEMOS) { Reply("""{"items":[]}""") }
            phone.core.lists.waiting()
            assertEquals(
                """{"sort":"DUE","limit":100}""",
                phone.server
                    .calls(TASKS)
                    .single()
                    .body,
            )
        }

    @Test
    fun aReturnedMemoShowsTheReturnsReasonNotALaterNote() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            val page = memos.page(MEMO)
            assertEquals("Looks fine", page.latestRemark()?.remark)
            assertEquals("Attach it", page.copy(memo = page.memo.copy(status = MemoStatus.RETURNED)).latestRemark()?.remark)
        }

    @Test
    fun aCorrectionFollowsTheNoteItCorrects() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            phone.server.on("GET /api/v1/memos/$MEMO/notes") {
                Reply(
                    """{"entries":[
                    {"id":"0","author":{"id":"k","name":"Kamal"},"kind":"REMARK","actionKind":"RETURN","correctedBy":["4"],
                     "createdAt":"2026-11-05T08:40:00Z","round":1,"text":"Attach it"},
                    {"id":"1","author":{"id":"s","name":"S"},"kind":"COMMENT","correctedBy":["3"],
                     "createdAt":"2026-11-11T09:00:00Z","round":2,"text":"50 million"},
                    {"id":"2","author":{"id":"s","name":"S"},"kind":"COMMENT","createdAt":"2026-11-12T09:00:00Z","round":2,"text":"Newer"},
                    {"id":"3","author":{"id":"s","name":"S"},"kind":"CORRECTION","correctsId":"1","reason":"Typed wrong",
                     "createdAt":"2026-11-13T09:00:00Z","round":2,"text":"5 million"},
                    {"id":"4","author":{"id":"k","name":"Kamal"},"kind":"CORRECTION","correctsId":"0",
                     "createdAt":"2026-11-14T09:00:00Z","round":2,"text":"Attach both"}]}""",
                )
            }
            val (now, before) = memos.page(MEMO).sheet
            val notes = now.entries.filter { it.kind == ActionKind.NOTE }
            assertEquals(listOf("Attach both", "Newer", "50 million", "5 million"), notes.map { it.remark })
            assertEquals(listOf(false, false, true, false), notes.map { it.corrected })
            assertEquals(listOf(true, false, false, true), notes.map { it.correction })
            assertEquals("Typed wrong", notes.last().reason)
            assertTrue(before.entries.single { it.remark == "Attach it" }.corrected)
        }

    @Test
    fun anOrganisationCanTurnSavingOff() =
        runTest {
            phone.signIn()
            phone.serveMemo()
            memos.page(MEMO)
            phone.server.on("GET /api/v1/app/device") { Reply("""{"id":"d1","savedMemoDays":0}""") }
            assertEquals(0, phone.core.checkIn().savedMemoDays)
            assertTrue(phone.files.list(FOLDER).none { it.name.startsWith("memo-") })
            memos.page(MEMO)
            phone.server.online = false
            assertEquals(AppProblem.OFFLINE, problemOf { memos.page(MEMO) })
        }

    @Test
    fun searchLooksInAllThreeLists() =
        runTest {
            phone.signIn()
            phone.server.on(TASKS) { Reply("""{"items":[${task("a", null)}],"total":1}""") }
            phone.server.on(MEMOS) { Reply("""{"items":[]}""") }
            val found = lists.search(" delta ")
            assertEquals(1, found.waiting.size)
            assertTrue(
                phone.server.asked
                    .filter { it.path.endsWith("/query") }
                    .all { "\"q\":\"delta\"" in it.body },
            )
            assertEquals(4, phone.server.asked.count { it.path.endsWith("/query") })
        }

    @Test
    fun peopleComeWithTheirPosition() =
        runTest {
            phone.signIn()
            phone.server.on("GET /api/v1/directory/search") {
                Reply(
                    """{"positions":[],"units":[],"users":[{"person":{"id":"p","displayName":"Shirin Akter","email":"x"},
                    "position":{"id":"q","title":"Head of Risk","unitName":"Head Office"}},
                    {"person":{"id":"r","displayName":"Rafiq","email":"y"}}]}""",
                )
            }
            val expected = listOf(Colleague("p", "Shirin Akter", "Head of Risk, Head Office"), Colleague("r", "Rafiq", null))
            assertEquals(expected, memos.people("shi"))
            // The server's word for people; it refuses any other.
            assertTrue(
                "kind=user" in
                    phone.server.asked
                        .last()
                        .query,
            )
        }

    private companion object {
        val FOLDER = Phone.FOLDER.toPath()
    }
}
