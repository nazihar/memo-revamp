package com.memo.app

import org.junit.Test

/** A memo's page and its parts (boards 3, 7, 8, 12 and 13). */
class MemoTest : PhoneTest() {
    @Test
    fun `a memo and its parts`() {
        memo()
        see("4 pages · version 2")
        see("Your turn · step 2 of 3")
        see("Recommended yesterday", part = true)
        see("Kamal Hossain: “Cover must be restored before the first payment.”")
        picture("03-memo")
        press("Attachments")
        see("Valuation of land and buildings")
        see("You can’t open this file")
        picture("07-attachments")
        back()
        press("Note sheet")
        see("Round 1")
        see("sent it again")
        picture("07-note-sheet")
        back()
        pressIcon("More")
        see("Ends the memo")
        see("You can no longer approve this memo")
        picture("07-more")
    }

    @Test
    fun `a corrected note says so, with its correction under it`() {
        val by = """"author":{"id":"u-kamal","name":"Kamal Hossain"},"round":2"""
        server.on(
            "GET /api/v1/memos/${Board.MEMO}/notes",
            """{"entries":[
            {"id":"1",$by,"kind":"COMMENT","correctedBy":["2"],"createdAt":"${Board.at(-1, "09:00")}","text":"The limit is 50 million."},
            {"id":"2",$by,"kind":"CORRECTION","correctsId":"1","reason":"Typed wrong","createdAt":"${Board.at(-1, "10:00")}",
             "text":"The limit is 5 million."}]}""",
        )
        memo()
        press("Note sheet")
        see("Corrected ↓")
        see("Correction")
        see("Reason: Typed wrong")
        picture("07-corrected")
    }

    @Test
    fun `a memo sent back to its author`() {
        val memo = Board.memo(""""WITHDRAW","RESUBMIT"""", "RETURNED", ""","endedAt":null""")
        server.on("GET /api/v1/memos/${Board.MEMO}") { Reply(memo.replace("u-nadia", Board.ME)) }
        home()
        press("Term loan, Delta Textiles")
        see("To change the document or attachments, open this memo on the web.")
        see("Withdraw")
        see("Resubmit")
        gone("Who approves")
        picture("08-sent-back")
    }

    @Test
    fun `a memo that has ended`() {
        val ended = Board.memo("", "APPROVED", ""","rendition":"READY","endedAt":"${Board.at(-1, "15:20")}"""")
        server.on("GET /api/v1/memos/${Board.MEMO}") { Reply(ended) }
        home()
        press("Term loan, Delta Textiles")
        see("Approved")
        see("Final record")
        gone("Return")
        picture("13-ended")
    }

    @Test
    fun `a memo the person may no longer read`() {
        server.on("GET /api/v1/memos/${Board.MEMO}") { refusal(404, "not-found") }
        home()
        press("Term loan, Delta Textiles")
        see("You can no longer open this memo")
    }

    @Test
    fun `a document that is still being prepared opens by itself`() {
        val picture = server.answer("GET /api/v1/me/signature/picture")
        server.on("GET /api/v1/files/f-1/versions/v-2/renditions", """{"preview":"PENDING"}""")
        memo()
        press("Read the document")
        see("The document is being prepared")
        picture("13-preparing")
        server.on("GET /api/v1/files/f-1/versions/v-2/renditions", """{"preview":"IMAGE"}""")
        server.on("GET /api/v1/files/f-1/versions/v-2/content") { picture }
        see("1 / 1")
        see("Recommend")
        picture("03-document")
    }

    @Test
    fun `a file the phone cannot show`() {
        server.on("GET /api/v1/files/f-2/versions/v-1/renditions", """{"preview":"NONE"}""")
        memo()
        press("Attachments")
        press("Valuation of land and buildings")
        see("This file can’t be shown here")
        picture("13-cannot-show")
    }
}
