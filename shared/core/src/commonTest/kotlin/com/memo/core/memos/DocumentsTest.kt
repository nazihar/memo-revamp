package com.memo.core.memos

import com.memo.core.Phone
import com.memo.core.Reply
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.saved.VaultFile
import kotlinx.coroutines.test.runTest
import okio.IOException
import okio.Path.Companion.toPath
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

private const val VERSION = "GET /api/v1/files/f1/versions/v1"

class DocumentsTest {
    private val phone = Phone()
    private val pdf = "%PDF-1.7 ".encodeToByteArray() + ByteArray(200_000) { (it % 251).toByte() }

    private suspend fun open(): VaultFile =
        phone.core.documents
            .open(MEMO, "f1", "v1")
            .also { assertEquals(FileKind.PDF, it.kind) }
            .file

    private suspend fun ready(preview: String = "PDF") {
        phone.signIn()
        phone.serveMemo()
        phone.core.memos.page(MEMO)
        phone.server.on("$VERSION/renditions") { Reply("""{"preview":"$preview","renditions":[]}""") }
        phone.server.on("$VERSION/renditions/pdf") { Reply(bytes = pdf) }
    }

    private fun saved() = phone.files.list(Phone.FOLDER.toPath()).map { it.name }

    @Test
    fun aDocumentIsReadOnceAndThenOffline() =
        runTest {
            ready()
            open().use { assertContentEquals(pdf, it.readAll()) }
            phone.server.online = false
            phone.restart()
            open().use { file ->
                val middle = ByteArray(100)
                assertEquals(100, file.read(131_000, middle, 100))
                assertContentEquals(pdf.copyOfRange(131_000, 131_100), middle)
            }
            assertEquals(1, phone.server.calls("$VERSION/renditions/pdf").size)
        }

    @Test
    fun whatArrivesAfterSigningOutIsNotSaved() =
        runTest {
            ready()
            phone.server.on("$VERSION/renditions/pdf") {
                phone.core.connection.signOut()
                Reply(bytes = pdf)
            }
            assertEquals(AppProblem.SIGNED_OUT, assertFailsWith<AppException> { open() }.problem)
            assertTrue(!phone.files.exists(Phone.FOLDER.toPath()))
        }

    @Test
    fun aListThatArrivesAfterSomeoneElseSignedInIsNotTheirs() =
        runTest {
            phone.signIn()
            phone.server.on("POST /api/v1/inbox/memos/query") { Reply("""{"items":[]}""") }
            phone.server.on("POST /api/v1/inbox/tasks/query") {
                phone.core.connection.signOut()
                phone.signIn()
                Reply("""{"items":[]}""")
            }
            assertEquals(AppProblem.SIGNED_OUT, assertFailsWith<AppException> { phone.core.lists.waiting() }.problem)
            assertTrue(
                "waiting" !in
                    phone.files
                        .listOrNull(Phone.FOLDER.toPath())
                        .orEmpty()
                        .map { it.name },
            )
        }

    @Test
    fun aCallThatFailsBecauseOfSigningOutSaysSo() =
        runTest {
            phone.signIn()
            phone.server.on("POST /api/v1/inbox/memos/query") {
                phone.core.connection.signOut()
                phone.signIn()
                throw IOException("the key was gone")
            }
            assertEquals(AppProblem.SIGNED_OUT, assertFailsWith<AppException> { phone.core.lists.ongoing(null) }.problem)
        }

    @Test
    fun theYouTabCountsAndErasesWhatIsSaved() =
        runTest {
            ready()
            open().close()
            val before = phone.core.savedSummary()
            assertEquals(1 to 7, before.memos to before.days)
            assertTrue(before.bytes > pdf.size)
            phone.core.eraseSaved()
            assertEquals(0, phone.core.savedSummary().memos)
            assertEquals(listOf("index"), saved())
            assertEquals(
                "Term loan",
                phone.core.memos
                    .page(MEMO)
                    .memo.subject,
            )
        }

    @Test
    fun nothingOnThePhoneIsPlain() =
        runTest {
            ready()
            open().close()
            for (path in phone.files.list(Phone.FOLDER.toPath())) {
                val text = phone.files.read(path) { readByteArray() }.decodeToString()
                assertTrue("%PDF" !in text && "Term loan" !in text && "0142" !in text, path.name)
            }
        }

    @Test
    fun withSavingOffTheFileIsGoneAtTheNextStart() =
        runTest {
            ready()
            phone.server.on("GET /api/v1/app/device") { Reply("""{"id":"d1","savedMemoDays":0}""") }
            phone.core.checkIn()
            open().use { assertContentEquals(pdf, it.readAll()) }
            phone.restart()
            phone.core.tidy()
            assertEquals(listOf("index"), saved())
        }

    @Test
    fun whatCannotBeShownYetSaysSo() =
        runTest {
            ready("PENDING")
            assertEquals(AppProblem.NOT_READY, assertFailsWith<AppException> { open() }.problem)
            phone.server.on("$VERSION/renditions") { Reply("""{"preview":"NONE","renditions":[]}""") }
            assertEquals("NO_PREVIEW", assertFailsWith<AppException> { open() }.reason)
        }

    @Test
    fun aDamagedCopyIsReadFromTheServerAgain() =
        runTest {
            ready()
            open().close()
            val path = phone.files.list(Phone.FOLDER.toPath()).single { it.name.startsWith("file-") }
            phone.files.write(path) { writeUtf8("not what was written") }
            open().use { assertContentEquals(pdf, it.readAll()) }
        }

    @Test
    fun aCopyDamagedInTheMiddleIsReadFromTheServerAgain() =
        runTest {
            ready()
            open().close()
            val path = phone.files.list(Phone.FOLDER.toPath()).single { it.name.startsWith("file-") }
            val bytes = phone.files.read(path) { readByteArray() }
            bytes[bytes.size / 2] = (bytes[bytes.size / 2] + 1).toByte()
            phone.files.write(path) { write(bytes) }
            open().use { assertContentEquals(pdf, it.readAll()) }
            assertEquals(2, phone.server.calls("$VERSION/renditions/pdf").size)
        }

    @Test
    fun comingBackToTheAppLeavesAFileThatIsArriving() =
        runTest {
            ready()
            phone.server.on("$VERSION/renditions/pdf") {
                phone.core.tidy()
                Reply(bytes = pdf)
            }
            open().use { assertContentEquals(pdf, it.readAll()) }
        }

    @Test
    fun theFinalRecordIsReadOfflineOnceItWasOpened() =
        runTest {
            ready()
            phone.server.on("GET /api/v1/memos/$MEMO/rendition") {
                Reply("""{"current":{"fileId":"f1","versionId":"v9","readable":true}}""")
            }
            val record = "GET /api/v1/files/f1/versions/v9/renditions"
            phone.server.on(record) { Reply("""{"preview":"PDF","renditions":[]}""") }
            phone.server.on("$record/pdf") { Reply(bytes = pdf) }
            phone.core.documents
                .openRecord(MEMO)
                .file
                .close()
            phone.core.memos.page(MEMO)
            phone.server.online = false
            phone.restart()
            phone.core.documents
                .openRecord(MEMO)
                .file
                .use { assertContentEquals(pdf, it.readAll()) }
        }

    @Test
    fun signingOutLeavesNoFile() =
        runTest {
            ready()
            open().close()
            phone.core.connection.signOut()
            assertTrue(!phone.files.exists(Phone.FOLDER.toPath()))
        }
}
