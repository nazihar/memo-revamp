package com.memo.app

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors

class Asked(
    val call: String,
    val body: String,
    val key: String?,
    val query: String = "",
)

class Reply(
    val text: String = "",
    val status: Int = 200,
    val bytes: ByteArray = text.encodeToByteArray(),
)

/** A memo server on this computer, with the drawings' made-up memos. The app talks to it as to a real one. */
class FakeServer : AutoCloseable {
    private val worker = Executors.newCachedThreadPool()
    private val http =
        HttpServer.create(InetSocketAddress("localhost", 0), 0).apply {
            executor = worker
            createContext("/") { answer(it) }
            start()
        }
    private val answers = mutableMapOf<String, (Asked) -> Reply>()
    val asked = CopyOnWriteArrayList<Asked>()
    val address = "http://localhost:${http.address.port}"

    /** Off: every call is cut before an answer, as when the signal drops. */
    @Volatile var online = true

    init {
        Board.answers(this)
    }

    fun on(
        call: String,
        answer: (Asked) -> Reply,
    ) {
        answers[call] = answer
    }

    fun on(
        call: String,
        json: String,
    ) = on(call) { Reply(json) }

    /** What [call] answers now, for another one to answer too. */
    fun answer(call: String): Reply = answers.getValue(call)(Asked(call, "", null))

    fun calls(call: String) = asked.filter { it.call == call }

    private fun answer(exchange: HttpExchange) {
        val one =
            Asked(
                "${exchange.requestMethod} ${exchange.requestURI.path}",
                exchange.requestBody.readBytes().decodeToString(),
                exchange.requestHeaders.getFirst("Idempotency-Key"),
                exchange.requestURI.query.orEmpty(),
            )
        if (!online) return exchange.close()
        asked += one
        val reply = answers[one.call]?.invoke(one) ?: refusal(404, "not-found")
        // The signal dropped after the server did its work.
        if (!online) return exchange.close()
        exchange.sendResponseHeaders(reply.status, if (reply.bytes.isEmpty()) -1 else reply.bytes.size.toLong())
        exchange.responseBody.use { if (reply.bytes.isNotEmpty()) it.write(reply.bytes) }
    }

    override fun close() {
        http.stop(0)
        worker.shutdownNow()
    }
}

fun refusal(
    status: Int,
    type: String,
    reason: String? = null,
) = Reply(
    """{"type":"urn:memo:problem:$type","status":$status,"detail":"In words"${reason?.let { ""","reason":"$it"""" }.orEmpty()}}""",
    status,
)

/** The memos of the drawings (docs/design/mobile). */
object Board {
    const val MEMO = "00000000-0000-4000-8000-000000000142"
    const val NEXT = "00000000-0000-4000-8000-000000000087"
    const val ME = "u-farhana"
    private const val FILE = "/api/v1/files/f-1/versions/v-2"

    /** A moment [days] from today at [time] in the phone's time zone, so that the words are the same whenever this runs. */
    fun at(
        days: Long,
        time: String,
    ): String =
        LocalDate
            .now()
            .plusDays(days)
            .atTime(LocalTime.parse(time))
            .atZone(ZoneId.systemDefault())
            .toInstant()
            .toString()

    fun person(
        id: String,
        name: String,
    ) = """{"id":"$id","name":"$name"}"""

    private fun task(
        id: String,
        action: String,
        memo: String,
        reference: String,
        subject: String,
        from: String,
        due: String,
    ) = """{"taskId":"$id","action":"$action","memo":{"id":"$memo","reference":"$reference","subject":"$subject"},""" +
        """"from":${person("u-$from", from)},"dueAt":"$due","assignedAt":"${at(-3, "09:00")}"}"""

    val waiting =
        listOf(
            task("t-87", "APPROVE", NEXT, "GS/2026/0087", "Branch generator replacement", "Kamal Hossain", at(-2, "12:00")),
            task("t-142", "RECOMMEND", MEMO, "CR/2026/0142", "Term loan, Delta Textiles", "Nadia Islam", at(1, "17:00")),
            task(
                "t-31",
                "GIVE_OPINION",
                "00000000-0000-4000-8000-000000000031",
                "IT/2026/0031",
                "Vendor for the card switch",
                "Rafiq Ahmed",
                at(9, "12:00"),
            ),
        )

    fun row(
        id: Int,
        reference: String,
        subject: String,
        status: String,
        more: String,
    ) = """{"id":"00000000-0000-4000-8000-${"%012d".format(id)}","reference":"$reference","subject":"$subject","status":"$status",""" +
        """"updatedAt":"${at(-2, "10:00")}",$more}"""

    val returned =
        row(
            64,
            "BR/2026/0064",
            "Branch network risk review, Q3",
            "RETURNED",
            """"part":"INITIATOR","authored":true,"returned":{"at":"${at(-1, "15:00")}",""" +
                """"by":${person("u-shirin", "Shirin Akter")},"remark":"Add the Sylhet figures."}""",
        )

    val ongoing =
        listOf(
            row(
                139,
                "CR/2026/0139",
                "Credit policy update for SMEs",
                "IN_REVIEW",
                """"authored":true,"part":"INITIATOR","holders":[${person(
                    "u-shirin",
                    "Shirin Akter",
                )}],"lastActionAt":"${at(-2, "10:00")}"""",
            ),
            row(
                71,
                "BR/2026/0071",
                "New branch in Khulna",
                "IN_REVIEW",
                """"initiator":${person("u-nadia", "Nadia Islam")},"withForum":"Head Office committee"""",
            ),
            row(29, "IT/2026/0029", "Laptop purchase, 40 units", "RETURNED", """"initiator":${person("u-rafiq", "Rafiq Ahmed")}"""),
        )

    val ended =
        listOf(
            row(
                12,
                "AU/2026/0012",
                "Annual audit plan",
                "APPROVED",
                """"initiator":${person("u-kamal", "Kamal Hossain")},"endedAt":"${at(-1, "15:20")}"""",
            ),
            row(
                77,
                "GS/2026/0077",
                "Office move, first floor",
                "WITHDRAWN",
                """"authored":true,"endedAt":"${at(-20, "10:00")}"""",
            ),
        )

    fun memo(
        actions: String = """"RECOMMEND","RETURN","REJECT","SEND_BACK","ASK","REFER","FORWARD","DELEGATE","RECUSE"""",
        status: String = "IN_REVIEW",
        more: String = "",
    ) = """
        {"id":"$MEMO","reference":"CR/2026/0142","subject":"Term loan, Delta Textiles","status":"$status",
        "type":${person("ty", "Credit memo")},"round":2,"initiator":${person("u-nadia", "Nadia Islam")},
        "originUnit":${person("ou", "Credit Division")},"dueAt":"${at(1, "17:00")}",
        "holders":[${person(ME, "Farhana Rahman")}],
        "document":{"fileId":"f-1","versionId":"v-2","name":"Proposal.docx","number":2,"sizeBytes":120000},
        "counts":{"attachments":3,"notes":0},
        "progress":[
          {"ordinal":1,"of":3,"title":"Branch manager","state":"DONE","outcome":"RECOMMENDED",
           "who":[${person("u-kamal", "Kamal Hossain")}],"actedBy":${person("u-kamal", "Kamal Hossain")},"actedAt":"${at(-1, "16:12")}"},
          {"ordinal":2,"of":3,"title":"Head of Credit","state":"CURRENT","who":[${person(ME, "Farhana Rahman")}]},
          {"ordinal":3,"of":3,"title":"Head of Risk","state":"UPCOMING","who":[${person("u-shirin", "Shirin Akter")}]}],
        "myTask":{"id":"t-142","role":"DECIDE"},
        "sendBackTargets":[
          {"stepId":"s-1","name":"Branch manager","holder":${person("u-kamal", "Kamal Hossain")}},
          {"stepId":"s-0","name":"Credit officer","holder":${person("u-tanvir", "Tanvir Ahmed")}}]
        $more,"allowedActions":[$actions]}
        """.trimIndent()

    const val SERVER =
        """{"product":"memo","organisation":"Example Bank","clientId":"memo-app","redirectUri":"com.memo.app:/connected",""" +
            """"authorizationPath":"/api/v1/app/oauth/authorize","tokenPath":"/api/v1/app/oauth/token","minimumAppVersion":"1.0.0"}"""

    fun device(
        on: Boolean,
        push: Boolean = false,
        screenshots: Boolean = true,
    ) = """{"id":"d-1","name":"Pixel 9","biometricOn":$on,"biometricAllowed":true,"savedMemoDays":7,"pushAvailable":$push,""" +
        """"screenshotsAllowed":$screenshots}"""

    fun decided(server: FakeServer) =
        Reply(memo("").replace(person(ME, "Farhana Rahman"), person("u-shirin", "Shirin Akter")))
            .also { server.on("POST /api/v1/inbox/tasks/query", """{"items":[${waiting[0]},${waiting[2]}],"total":2}""") }

    fun answers(server: FakeServer) =
        with(server) {
            on("GET /api/v1/app/server", SERVER)
            on(
                "POST /api/v1/app/oauth/token",
                """{"access_token":"a","refresh_token":"r","expires_in":600,"token_type":"DPoP"}""",
            )
            on("GET /api/v1/app/device", device(on = true))
            on("DELETE /api/v1/app/device", "")
            on("POST /api/v1/app/challenges", """{"challenge":"c-1"}""")
            on("POST /api/v1/app/step-up", "")
            on("POST /api/v1/auth/step-up", "")
            on("GET /api/v1/me", """{"id":"$ME","displayName":"Farhana Rahman","email":"farhana.rahman@example.org"}""")
            on("POST /api/v1/inbox/tasks/query", """{"items":[${waiting.joinToString()}],"total":3}""")
            on("POST /api/v1/inbox/memos/query") { rows(it.body) }
            memoAnswers(this)
            notificationAnswers(this)
        }

    private fun rows(query: String): Reply {
        val rows =
            when {
                "RETURNED" in query -> listOf(returned)
                "ENDED" in query -> ended
                else -> ongoing
            }
        return Reply("""{"items":[${rows.joinToString()}],"total":${rows.size}}""")
    }

    private fun memoAnswers(server: FakeServer) =
        with(server) {
            on("GET /api/v1/memos/$MEMO") { Reply(memo()) }
            on("GET /api/v1/memos/$NEXT") { Reply(memo().replace("CR/2026/0142", "GS/2026/0087").replace(MEMO, NEXT)) }
            listOf(MEMO, NEXT).forEach { id ->
                on("GET /api/v1/memos/$id/attachments", ATTACHMENTS)
                on("GET /api/v1/memos/$id/history", history())
                on("GET /api/v1/memos/$id/notes", """{"entries":[]}""")
            }
            on("GET /api/v1/me/signature/picture") { Reply(bytes = signature()) }
            on("GET $FILE/renditions", """{"preview":"PDF","renditions":[{"pages":4}]}""")
            on("GET $FILE/renditions/pdf") { Reply("%PDF-1.7 four pages") }
            on("POST /api/v1/tasks/t-142/approve") { decided(this) }
            on("POST /api/v1/tasks/t-142/return") { decided(this) }
            on("POST /api/v1/tasks/t-142/forward") { decided(this) }
            on("GET /api/v1/directory/search") { if ("kind=user" in it.query) Reply(PEOPLE) else refusal(400, "validation") }
        }

    private const val PEOPLE =
        """{"users":[
        {"person":{"id":"u-shirin","displayName":"Shirin Akter"},"position":{"title":"Head of Risk","unitName":"Head Office"}},
        {"person":{"id":"u-shirin2","displayName":"Shirin Rahman"},"position":{"title":"Officer","unitName":"Gulshan Branch"}}]}"""

    private const val ATTACHMENTS =
        """[{"id":"a1","position":1,"title":"Valuation of land and buildings","fileId":"f-2","versionId":"v-1","mediaType":"application/pdf","sizeBytes":1200000},
        {"id":"a2","position":2,"title":"Cash flow 2024 to 2026","fileId":"f-3","versionId":"v-1",
         "mediaType":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","sizeBytes":310000},
        {"id":"a3","position":3,"restricted":true}]"""

    private fun history(): String {
        fun action(
            seq: Int,
            kind: String,
            who: String,
            at: String,
            remark: String?,
        ) = """{"seq":$seq,"kind":"$kind","actor":${person("u-${who.substringBefore(' ').lowercase()}", who)},"occurredAt":"$at"""" +
            remark?.let { ""","remark":"$it"""" }.orEmpty() + "}"
        val second =
            action(1, "RESUBMIT", "Nadia Islam", at(-2, "11:05"), "The new valuation is attached.") + "," +
                action(2, "RECOMMEND", "Kamal Hossain", at(-1, "16:12"), "Cover must be restored before the first payment.")
        val first =
            action(1, "SUBMIT", "Nadia Islam", at(-7, "09:20"), null) + "," +
                action(2, "RETURN", "Kamal Hossain", at(-5, "14:40"), "Please attach the new valuation of the land and buildings.")
        return """[{"round":1,"actions":[$first]},{"round":2,"current":true,"actions":[$second]}]"""
    }

    private fun notificationAnswers(server: FakeServer) =
        with(server) {
            val items =
                listOf(
                    notice(1, "TASK_ASSIGNED", "CR/2026/0142", "Term loan, Delta Textiles", at(0, "00:01"), read = false),
                    notice(2, "MEMO_RETURNED", "BR/2026/0064", "Branch network risk review, Q3", at(0, "00:00"), read = false),
                    notice(3, "MEMO_APPROVED", "CR/2026/0139", "Credit policy update for SMEs", at(-1, "14:15"), read = true),
                )
            on("GET /api/v1/me/notifications", """{"items":[${items.joinToString()}]}""")
            on("POST /api/v1/me/notifications/n-1/read", "")
            on("POST /api/v1/me/notifications/read-all", "")
        }

    private fun notice(
        id: Int,
        kind: String,
        reference: String,
        subject: String,
        at: String,
        read: Boolean,
    ) = """{"id":"n-$id","kind":"$kind","params":{"reference":"$reference"},"context":{"subject":"$subject"},""" +
        """"link":"/memos/$MEMO","createdAt":"$at","read":$read}"""

    private fun signature(): ByteArray = Board::class.java.getResourceAsStream("/signature.png")!!.readBytes()
}
