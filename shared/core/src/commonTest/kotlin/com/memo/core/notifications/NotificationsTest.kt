package com.memo.core.notifications

import com.memo.core.NOW
import com.memo.core.Phone
import com.memo.core.Reply
import com.memo.core.memos.MEMO
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class NotificationsTest {
    private fun linked(link: String?) = AppNotification("1", "TASK_OVERDUE", link = link, createdAt = NOW)

    @Test
    fun onlyAMemosLinkOpensInTheApp() {
        assertEquals(MEMO, linked("/memos/$MEMO?tab=notes").memoId)
        assertNull(linked("/meetings/$MEMO").memoId)
        assertNull(linked("/memos/new").memoId)
        assertNull(linked("https://evil.example/memos/$MEMO").memoId)
        assertNull(linked(null).memoId)
        assertTrue(linked(null).urgent)
    }

    @Test
    fun changingOnePreferenceSendsOnlyThatOne() =
        runTest {
            val phone = Phone()
            phone.signIn()
            val path = "PUT /api/v1/me/notification-preferences"
            phone.server.on(path) { Reply("""[{"category":"WORKFLOW","channel":"PUSH","enabled":false,"mandatory":false}]""") }
            val now = phone.core.notifications.setPreference("WORKFLOW", "PUSH", false)
            assertEquals(false, now.single().enabled)
            assertEquals(
                """[{"category":"WORKFLOW","channel":"PUSH","enabled":false}]""",
                phone.server
                    .calls(path)
                    .single()
                    .body,
            )
        }
}
