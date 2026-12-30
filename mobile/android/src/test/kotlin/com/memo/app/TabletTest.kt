package com.memo.app

import org.junit.Test
import org.robolectric.annotation.Config

/** The list and the memo beside each other (board 5). */
@Config(qualifiers = "w1280dp-h800dp-land-xhdpi")
class TabletTest : PhoneTest() {
    @Test
    fun `working through memos beside the list`() {
        val picture = server.answer("GET /api/v1/me/signature/picture")
        server.on("GET /api/v1/files/f-1/versions/v-2/renditions", """{"preview":"IMAGE"}""")
        server.on("GET /api/v1/files/f-1/versions/v-2/content") { picture }
        home()
        see("Choose a memo")
        press("Term loan, Delta Textiles")
        see("Attachments (3)")
        see("Branch generator replacement")
        seeIcon("Page 1 of 1")
        picture("05-tablet")
        press("Who approves")
        see("Your turn · step 2 of 3")
        press("Note sheet (3)")
        see("Round 1")
        press("Recommend")
        press("Recommend with fingerprint or face")
        see("CR/2026/0142 is now with Shirin Akter.")
        press("Open next")
        see("GS/2026/0087", part = true)
        picture("05-tablet-next")
    }
}
