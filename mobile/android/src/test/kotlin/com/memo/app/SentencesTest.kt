package com.memo.app

import androidx.test.core.app.ApplicationProvider
import com.memo.app.look.Words
import com.memo.app.look.initialsOf
import com.memo.app.notifications.Sentences
import com.memo.app.notifications.keyOf
import com.memo.core.notifications.AppNotification
import com.memo.core.notifications.NotificationContext
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/** The notifications' sentences come from the web's catalogue: each of them must work here too. */
@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [36])
class SentencesTest {
    private val app: TestApp = ApplicationProvider.getApplicationContext()
    private val clock =
        object : Clock {
            override fun now() = Instant.parse("2026-11-18T09:00:00Z")
        }
    private val words = Words(app, clock)
    private val sentences = Sentences(app, words)

    private fun notice(
        kind: String,
        params: Map<String, String> = emptyMap(),
        context: NotificationContext? = null,
    ) = AppNotification("n", kind, params = params, context = context, createdAt = clock.now())

    @Test
    fun `every sentence can be written, also when a value is missing`() {
        val catalogue = JSONObject(app.assets.open("notification_kinds.json").use { it.readBytes().decodeToString() })
        catalogue.keys().forEach { key ->
            val kind = key.replace(Regex("[A-Z]")) { "_${it.value}" }.uppercase()
            val said = sentences.title(notice(kind))
            assertTrue(said.isNotBlank(), key)
            assertFalse('{' in said || '}' in said, "$key: $said")
        }
    }

    /** The server's kinds, from its own list. A kind without a sentence would say only that something changed. */
    @Test
    fun `every kind the server sends has its sentence`() {
        val source =
            File("../../backend/src/main/kotlin/com/memo/notification/Notifications.kt")
                .readText()
                .substringAfter("enum class NotificationKind(")
        val kinds =
            Regex("""^    ([A-Z][A-Z_]+)\(.*""", RegexOption.MULTILINE)
                .findAll(source)
                .filter {
                    "inApp = false" !in it.value
                }.map { it.groupValues[1] }
                .toList()
        assertTrue(kinds.size > 50, "found ${kinds.size}")
        val general = sentences.title(notice("SOMETHING_NEW"))
        assertEquals(emptyList(), kinds.filter { sentences.title(notice(it)) == general })
    }

    @Test
    fun `values, days and choices`() {
        assertEquals("Memo CR/2026/0142 is overdue", sentences.title(notice("TASK_OVERDUE", mapOf("reference" to "CR/2026/0142"))))
        val due = mapOf("reference" to "A-1", "committee" to "Board", "date" to "2026-12-28", "stage" to "ESCALATED")
        assertEquals("Action A-1 of Board, due Dec 28, 2026, is overdue and was escalated", sentences.title(notice("ACTION_OVERDUE", due)))
        val two = mapOf("committee" to "Board", "date" to "2026-12-28", "count" to "2")
        assertTrue(sentences.title(notice("DECISIONS_RELEASE_FAILED", two)).startsWith("2 decisions of Board"))
        val asked = mapOf("committee" to "Rafiq Ahmed", "reference" to "A-1", "date" to "2026-12-28")
        assertTrue(sentences.title(notice("MEMO_MEETING_ASKED", asked)).startsWith("Rafiq Ahmed wants to discuss memo A-1"))
        assertEquals("roomOpened", keyOf("MEETING_ROOM_OPENED"))
    }

    @Test
    fun `a new sign-in names the browser and the system`() {
        val agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36 Edg/143.0"
        val item = notice("SIGN_IN_ALERT", mapOf("device" to agent))
        assertEquals("New sign-in to your account from Edge on Windows", sentences.title(item))
        assertEquals("Edge on Windows · Check your devices", sentences.context(item))
        assertEquals("New sign-in to your account", sentences.title(notice("SIGN_IN_ALERT")))
    }

    @Test
    fun `the second line`() {
        val mention = NotificationContext(subject = "Audit plan", excerpt = "Please see", excerptBy = "Nadia Islam")
        assertEquals("Nadia Islam: “Please see”", sentences.context(notice("MEMO_MENTIONED", context = mention)))
        val task = NotificationContext(subject = "Audit plan", step = "Head of Credit")
        assertEquals("Audit plan · Head of Credit", sentences.context(notice("TASK_ASSIGNED", context = task)))
        assertNull(sentences.context(notice("TASK_ASSIGNED")))
    }

    @Test
    fun initials() {
        assertEquals("FR", initialsOf("Farhana  Nur Rahman"))
        assertEquals("K", initialsOf("kamal"))
        assertEquals("", initialsOf(" "))
    }
}
