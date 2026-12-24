package com.memo.memo

import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.util.UUID

/** Marks on a memo over HTTP (feature updates, item 2): batches of operations, and the lists they give. */
abstract class MemoMarksFixture : MemoIntegrationTest() {
    private val device = UUID.randomUUID()
    private var clock = 0L

    protected fun JsonNode.items(): List<JsonNode> = (0 until size()).map { this[it] }

    /** The current version of the memo's document. */
    protected fun version(
        memo: String,
        who: Person,
    ): String = get(memo, who.session).json()["document"]["versionId"].asString()

    protected fun op(
        kind: String,
        mark: UUID,
        fields: String = "",
        opId: UUID = UUID.randomUUID(),
        at: Long = ++clock,
    ) = """{"opId":"$opId","markId":"$mark","kind":"$kind","clock":$at,"device":"$device"$fields}"""

    protected fun aNote(
        version: String,
        mark: UUID,
        text: String,
        page: Int = 1,
    ) = op("CREATE", mark, ""","versionId":"$version","page":$page,"type":"NOTE","colour":"GREEN","point":[5000,1000],"text":"$text"""")

    protected fun aHighlight(
        version: String,
        mark: UUID,
        quote: String,
        text: String? = null,
        page: Int = 1,
    ) = op(
        "CREATE",
        mark,
        ""","versionId":"$version","page":$page,"type":"HIGHLIGHT","colour":"YELLOW","rects":[[100,200,3000,150]],"quote":"$quote"""" +
            text?.let { ""","text":"$it"""" }.orEmpty(),
    )

    protected fun aDrawing(
        version: String,
        mark: UUID,
        extra: String = "",
    ) = op(
        "CREATE",
        mark,
        ""","versionId":"$version","page":1,"type":"INK","colour":"RED","strokes":[{"width":20,"points":[0,0,10,10]}]$extra""",
    )

    protected fun ops(
        memo: String,
        who: Person,
        vararg ops: String,
    ): MvcTestResult = post("/api/v1/memos/$memo/marks/ops", who.session, """{"ops":[${ops.joinToString(",")}]}""")

    protected fun outcomes(result: MvcTestResult): List<String> =
        result.json()["results"].items().map { r ->
            r["status"].asString() +
                (r["code"]?.takeIf { !it.isNull }?.let { ":" + it.asString() } ?: "")
        }

    protected fun marks(
        memo: String,
        who: Person,
    ): List<JsonNode> = read("/api/v1/memos/$memo/marks", who.session).json()["marks"].items()

    /** A memo of [alice] with a document, waiting for [approvers] in turn. */
    protected fun submitted(
        alice: Person,
        vararg approvers: Person,
    ): String {
        val memo = aDraft(alice)
        assertThat(uploadDocument(memo, alice.session)).hasStatus2xxSuccessful()
        route(memo, alice, *approvers)
        assertThat(post("/api/v1/memos/$memo/submit", alice.session)).hasStatusOk()
        return memo
    }

    protected fun task(
        memo: String,
        who: Person,
    ): String = get(memo, who.session).json()["myTask"]["id"].asString()

    /** The note sheet's entries as [who] sees them. */
    protected fun sheet(
        memo: String,
        who: Person,
    ): List<JsonNode> = read("/api/v1/memos/$memo/notes", who.session).json()["entries"].items()

    protected fun audits(
        memo: String,
        action: String,
    ) = Audit.entries(tenant.id).filter { it.action == action && it.objectId == memo }
}
