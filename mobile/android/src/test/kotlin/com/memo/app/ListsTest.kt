package com.memo.app

import org.junit.Test

/** The lists, searching, no connection, Notifications and the tablet (boards 2, 5, 6, 9 and 11). */
class ListsTest : PhoneTest() {
    @Test
    fun `ongoing and ended`() {
        home()
        press("Ongoing")
        see("With Shirin Akter for 2 days")
        see("With Head Office committee")
        see("Sent back to Rafiq Ahmed")
        picture("11-ongoing")
        press("Ended")
        see("Annual audit plan")
        see("Withdrawn")
        picture("11-ended")
    }

    @Test
    fun `nothing waiting shows the person's own memos`() {
        server.on("POST /api/v1/inbox/tasks/query", """{"items":[],"total":0}""")
        server.on("POST /api/v1/inbox/memos/query") {
            Reply(if ("RETURNED" in it.body) """{"items":[]}""" else """{"items":[${Board.ongoing[0]}]}""")
        }
        signIn()
        press("Not now, use a code instead")
        see("Nothing is waiting for you")
        see("Credit policy update for SMEs")
        picture("02-nothing-waiting")
    }

    @Test
    fun searching() {
        home()
        server.on("POST /api/v1/inbox/tasks/query", """{"items":[${Board.waiting[1]}],"total":1}""")
        server.on("POST /api/v1/inbox/memos/query") {
            Reply(if ("ENDED" in it.body) """{"items":[${Board.ended[0].replace("Annual", "Delta")}]}""" else """{"items":[]}""")
        }
        pressIcon("Search memos")
        type("Search memos", "delta")
        see("Delta audit plan")
        gone("Ongoing")
        picture("11-search")
        press("Term loan, Delta Textiles")
        see("Who approves")
        back()
        see("Delta audit plan")
        back()
        see("Ongoing")
    }

    @Test
    fun `nothing found`() {
        home()
        server.on("POST /api/v1/inbox/tasks/query", """{"items":[]}""")
        server.on("POST /api/v1/inbox/memos/query", """{"items":[]}""")
        pressIcon("Search memos")
        type("Search memos", "dleta")
        see("No memos match “dleta”")
        picture("11-nothing-found")
    }

    @Test
    fun `without a connection the memos opened before can be read`() {
        val picture = server.answer("GET /api/v1/me/signature/picture")
        server.on("GET /api/v1/files/f-1/versions/v-2/renditions", """{"preview":"IMAGE"}""")
        server.on("GET /api/v1/files/f-1/versions/v-2/content") { picture }
        memo()
        press("Read the document")
        see("1 / 1")
        back()
        back()
        see("Ongoing")
        server.online = false
        restart()
        see("No connection.", part = true)
        see("On this phone")
        see("CR/2026/0142 · document")
        see("Not opened yet. Needs a connection.")
        picture("06-offline")
        press("Term loan, Delta Textiles")
        see("This is the copy saved on this phone", part = true)
        gone("Recommend")
        picture("06-offline-memo")
        press("Read the document")
        see("1 / 1")
    }

    @Test
    fun `a list that could not load is read again`() {
        home()
        server.on("POST /api/v1/inbox/memos/query") { refusal(503, "server") }
        press("Ended")
        see("This list could not be loaded")
        picture("11-failed")
        server.on("POST /api/v1/inbox/memos/query", """{"items":[${Board.ended[0]}]}""")
        press("Try again")
        see("Annual audit plan")
    }

    @Test
    fun notifications() {
        home()
        press("Notifications")
        see("Memo CR/2026/0142 is waiting for your approval")
        see("Yesterday")
        picture("09-notifications")
        press("Memo CR/2026/0142 is waiting for your approval")
        see("Who approves")
        asked("POST /api/v1/me/notifications/n-1/read")
        back()
        pressIcon("Mark all as read")
        asked("POST /api/v1/me/notifications/read-all")
    }
}
