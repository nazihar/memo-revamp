package com.memo.app

import org.junit.Test

private const val APPROVE = "POST /api/v1/tasks/t-142/approve"

/** Deciding: what is asked, what is sent, and what the person is told (boards 4, 8 and 12). */
class DecideTest : PhoneTest() {
    /** The step decides instead of recommending: only that puts a signature on the memo. */
    private fun approving(signature: String = """"signatureId":"s-9"""") {
        server.on("GET /api/v1/memos/${Board.MEMO}") { Reply(Board.memo(""""APPROVE","RETURN","REJECT"""")) }
        server.on("GET /api/v1/memos/${Board.MEMO}/signing-preview", """{"name":"Farhana Rahman","position":"Head of Credit",$signature}""")
        memo()
        press("Approve")
    }

    @Test
    fun `approving shows what goes on the memo and sends that signature`() {
        approving()
        see("What goes on the memo")
        see("Farhana Rahman, Head of Credit")
        picture("04-approve")
        press("Approve with fingerprint or face")
        see("Approved")
        assert("\"signatureId\":\"s-9\"" in server.calls(APPROVE).single().body)
    }

    @Test
    fun `recommending with a fingerprint`() {
        memo()
        press("Recommend")
        see("Recommend CR/2026/0142")
        see("Document version 2. It goes to Shirin Akter next.")
        gone("What goes on the memo")
        type("Remark (optional)", "Agreed.")
        picture("04-recommend")
        press("Recommend with fingerprint or face")
        see("Recommended")
        see("CR/2026/0142 is now with Shirin Akter.")
        see("Branch generator replacement")
        picture("04-done")
        assert(app.biometric.asked == 1)
        val sent = server.calls(APPROVE).single()
        assert("\"remark\":\"Agreed.\"" in sent.body)
        assert(!sent.key.isNullOrBlank())
        press("Open next")
        see("GS/2026/0087")
    }

    @Test
    fun `with a code, wrong the first time`() {
        server.on("GET /api/v1/app/device", Board.device(on = false))
        server.on(APPROVE) { refusal(403, "step-up-required") }
        memo()
        press("Recommend")
        see("Remark (optional)")
        press("Recommend")
        see("Confirm it is you")
        picture("08-code")
        server.on("POST /api/v1/auth/step-up") { refusal(422, "invalid-code") }
        type("Six-digit code", "407 216")
        press("Recommend")
        see("That code is not right. Try the one showing now.")
        server.on("POST /api/v1/auth/step-up", "")
        server.on(APPROVE) { Board.decided(server) }
        type("Six-digit code", "407217")
        press("Recommend")
        see("Recommended")
        assert(
            server
                .calls(APPROVE)
                .map { it.key }
                .distinct()
                .size == 1,
        )
    }

    @Test
    fun `returning needs a reason`() {
        memo()
        press("Return")
        see("Return to Nadia Islam?")
        press("Return")
        see("Write something here first.")
        assert(server.calls("POST /api/v1/tasks/t-142/return").isEmpty())
        type("What needs to change", "Attach the valuation.")
        picture("04-return")
        press("Return")
        see("Returned")
        assert("Attach the valuation." in server.calls("POST /api/v1/tasks/t-142/return").single().body)
    }

    @Test
    fun `a dropped connection never says done, and trying again sends the same decision`() {
        server.on(APPROVE) {
            server.online = false
            Reply("lost")
        }
        memo()
        press("Recommend")
        press("Recommend with fingerprint or face")
        see("Not sent yet.", part = true)
        picture("04-not-sent")
        server.online = true
        server.on(APPROVE) { Board.decided(server) }
        press("Try again")
        see("CR/2026/0142 is now with Shirin Akter.")
        val keys = server.calls(APPROVE).map { it.key }
        assert(keys.size == 2 && keys.distinct().size == 1)
    }

    @Test
    fun `a connection lost before anything was sent leaves the sheet open`() {
        server.on("POST /api/v1/app/challenges") {
            server.online = false
            Reply("lost")
        }
        memo()
        press("Recommend")
        press("Recommend with fingerprint or face")
        see("No connection", part = true)
        see("Remark (optional)")
        assert(server.calls(APPROVE).isEmpty())
    }

    @Test
    fun `a fingerprint the server does not take asks for the code`() {
        server.on("POST /api/v1/app/step-up") { refusal(401, "invalid-credentials") }
        memo()
        press("Recommend")
        press("Recommend with fingerprint or face")
        see("Confirm it is you")
        type("Six-digit code", "407217")
        press("Recommend")
        see("CR/2026/0142 is now with Shirin Akter.")
    }

    @Test
    fun `a memo that changed meanwhile keeps the remark`() {
        server.on(APPROVE) { refusal(409, "conflict", "MEMO_CHANGED") }
        memo()
        press("Recommend")
        type("Remark (optional)", "Agreed.")
        press("Recommend with fingerprint or face")
        see("This memo changed, so nothing was sent.", part = true)
        picture("12-changed")
        press("Recommend")
        see("Agreed.", part = true)
    }

    @Test
    fun `a memo that is no longer the person's`() {
        server.on(APPROVE) {
            server.on("GET /api/v1/memos/${Board.MEMO}") { Reply(Board.memo("")) }
            refusal(409, "conflict", "TASK_CLOSED")
        }
        memo()
        press("Recommend")
        press("Recommend with fingerprint or face")
        see("This is no longer waiting for you.", part = true)
        gone("Return")
        picture("12-not-yours")
    }

    @Test
    fun forwarding() {
        memo()
        pressIcon("More")
        press("Forward")
        see("The person you choose holds the step instead of you.")
        type("To", "shir")
        see("Shirin Rahman")
        picture("08-choosing")
        press("Shirin Akter")
        type("Remark", "Please take this one.")
        press("Forward")
        see("Forwarded")
        assert("\"to\":\"u-shirin\"" in server.calls("POST /api/v1/tasks/t-142/forward").single().body)
    }

    @Test
    fun `sending back to a step`() {
        server.on("POST /api/v1/tasks/t-142/send-back") { Board.decided(server) }
        memo()
        pressIcon("More")
        press("Send back")
        see("Tanvir Ahmed")
        press("Tanvir Ahmed")
        type("Remark", "Look again.")
        picture("12-send-back")
        press("Send back")
        see("Sent back")
        assert("\"targetStepId\":\"s-0\"" in server.calls("POST /api/v1/tasks/t-142/send-back").single().body)
    }

    @Test
    fun `an opinion asks for no fingerprint and no code`() {
        server.on("GET /api/v1/memos/${Board.MEMO}") { Reply(Board.memo(""""OPINION"""").replace("DECIDE", "OPINION")) }
        server.on("POST /api/v1/tasks/t-142/opinion") { Board.decided(server) }
        memo()
        press("Give your opinion")
        see("Your opinion on CR/2026/0142")
        type("Your opinion", "Five years is enough.")
        picture("12-opinion")
        press("Give your opinion")
        see("Opinion given")
        assert(app.biometric.asked == 0)
    }

    @Test
    fun `a memo that needs a signature the person has not given`() {
        approving(signature = """"required":true""")
        see("This memo needs your signature.", part = true)
        see("Open on the web")
        gone("Approve with fingerprint or face")
        picture("12-signature-needed")
    }
}
