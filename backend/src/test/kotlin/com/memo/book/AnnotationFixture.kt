package com.memo.book

import com.memo.book.compile.BookFixtures
import com.memo.book.store.CopyState
import com.memo.common.authz.Permission
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.jooq.tables.records.BookAnnotationRecord
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.jooq.tables.references.BOOK_ANNOTATION
import com.memo.jooq.tables.references.BOOK_ANNOTATION_OP
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import com.memo.testsupport.Latency
import com.memo.testsupport.Person
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.sql.SQLException
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.nio.file.Files as NioFiles

/**
 * The meeting and requests of the annotation tests (E04 T2): BRC 5/2026 with its papers, published and copied; the
 * operations as the client sends them; and the rows behind them.
 */
abstract class AnnotationFixture : BookFixture() {
    /**
     * BRC 5/2026: item 4 "Opening matters" (no papers at first), item 5 with the 3-page credit paper, item 6 with the
     * 2-page liquidity paper and the presenter attending; published, planned, compiled and copied.
     */
    protected inner class Brc5 {
        val meeting = meeting()
        val item4 = addItem(meeting, "Opening matters")
        val item5 = addItem(meeting, "Credit facility")
        val item6 = addItem(meeting, "Liquidity report")
        val file5: UUID
        val paper5: UUID
        val base = "/api/v1/meetings/${meeting.id}/book"

        init {
            change(meeting, item6, ItemChange("Liquidity report", attendees = listOf(presenter.id)))
            file5 = upload(meeting, "credit.pdf", pdf("Credit text", 3))
            paper5 = paper(meeting, item5, file5, "Credit paper")
            paper(meeting, item6, upload(meeting, "liquidity.pdf", pdf("Liquidity text", 2)), "Liquidity paper")
            publish(meeting)
            rebuild()
        }

        /** Planned, compiled and copied again (after a revision or a declaration). */
        fun rebuild() {
            plan(meeting)
            assertThat(compile(meeting)).isNull()
            assertThat(copies(meeting)).isNull()
        }

        fun list(
            person: Person,
            copy: BookCopyRecord,
        ): MvcTestResult = read("$base/annotations?copy=${copy.id}", person.session)

        fun ops(
            person: Person,
            vararg ops: String,
            copy: BookCopyRecord? = null,
        ): MvcTestResult = send(HttpMethod.POST, "$base/annotations/ops", person, batch(ops.toList(), copy))

        /** Whom [person] may share a note with. */
        fun recipients(person: Person): MvcTestResult = read("$base/annotations/recipients", person.session)

        fun feed(
            person: Person,
            after: Long = 0,
            limit: Int = 500,
            epoch: Long? = null,
        ): MvcTestResult = read("$base/annotations/ops?after=$after&limit=$limit" + epoch?.let { "&epoch=$it" }.orEmpty(), person.session)

        /** The first page of [itemId] in [copy], as its owner's items map has it. */
        fun firstPage(
            copy: BookCopyRecord,
            person: Person,
            itemId: UUID,
        ): Int =
            read("$base/copies/${copy.id}", person.session)
                .json()["items"]
                .list()
                .single { it["itemId"]?.asString() == itemId.toString() }["firstPage"]
                .asInt()
    }

    protected fun pdf(
        marker: String,
        pages: Int,
    ): ByteArray {
        val file = NioFiles.createTempFile("book-paper-", ".pdf")
        try {
            return NioFiles.readAllBytes(BookFixtures.paper(file, pages, marker))
        } finally {
            NioFiles.deleteIfExists(file)
        }
    }

    protected fun copyRows(meeting: MeetingRow): List<BookCopyRecord> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .selectFrom(BOOK_COPY)
                .where(BOOK_COPY.MEETING_ID.eq(meeting.id))
                .fetch()
                .toList()
        }

    /** [person]'s latest READY copy. */
    protected fun copyOf(
        person: Person,
        meeting: MeetingRow,
    ): BookCopyRecord = copyRows(meeting).filter { it.userId == person.id && it.state == CopyState.READY.name }.maxBy { it.madeAt!! }

    protected fun row(id: UUID): BookAnnotationRecord =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .selectFrom(BOOK_ANNOTATION)
                .where(BOOK_ANNOTATION.ID.eq(id))
                .fetchSingle()
        }

    /** [id]'s operations: how many, and how many still hold a payload. */
    protected fun payloads(id: UUID): Pair<Int, Int> =
        transactions.inTenant(tenant.id) {
            val ops =
                tenantDsl
                    .current()
                    .selectFrom(BOOK_ANNOTATION_OP)
                    .where(BOOK_ANNOTATION_OP.ANNOTATION_ID.eq(id))
                    .fetch()
            ops.size to ops.count { it.payload != null }
        }

    protected fun changedAudits(meeting: MeetingRow) =
        Audit.entries(tenant.id).filter { it.action == "book.annotations.changed" && it.objectId == meeting.id.toString() }

    protected fun JsonNode.results(): List<Pair<String, String?>> =
        this["results"].list().map { it["status"].asString() to it["code"]?.takeIf { c -> !c.isNull }?.asString() }

    protected fun JsonNode.mine(): Map<String, JsonNode> = this["mine"].list().associateBy { it["id"].asString() }

    protected fun JsonNode.shared(): Map<String, JsonNode> = this["shared"].list().associateBy { it["id"].asString() }

    /** A SHARE of [annotationId] with [members] by name and, with [secretary], the secretaries in office (E04 T3). */
    protected fun share(
        annotationId: UUID,
        clock: Long,
        vararg members: Person,
        secretary: Boolean = false,
    ): String {
        val named = members.joinToString(",") { "\"${it.id}\"" }
        return op(UUID.randomUUID(), annotationId, "SHARE", clock, ""","audience":{"members":[$named],"secretary":$secretary}""")
    }

    protected fun op(
        opId: UUID,
        annotationId: UUID,
        kind: String,
        clock: Long,
        fields: String = "",
    ): String = """{"opId":"$opId","annotationId":"$annotationId","kind":"$kind","clock":$clock,"device":"$DEVICE"$fields}"""

    protected fun create(
        annotationId: UUID,
        copy: BookCopyRecord,
        page: Int,
        fields: String,
        type: String = "HIGHLIGHT",
        colour: String = "YELLOW",
        clock: Long = 1,
    ): String {
        val shape = if (type == "HIGHLIGHT" && "rects" !in fields) ""","rects":[[100,200,3000,150]]$fields""" else fields
        return op(
            UUID.randomUUID(),
            annotationId,
            "CREATE",
            clock,
            ""","copyId":"${copy.id}","page":$page,"type":"$type","colour":"$colour"$shape""",
        )
    }

    protected fun batch(
        ops: List<String>,
        copy: BookCopyRecord?,
    ): String = """{"ops":[${ops.joinToString(",")}]${copy?.let { ""","copyId":"${it.id}"""" }.orEmpty()}}"""

    /**
     * [count] (a multiple of 100) of [person]'s own marks in [copy], 100 a batch: half highlights on the first pages of the
     * paper from [paperPage] (with a quote), half notes on the cover and contents (with a text). The budget checks' rows.
     */
    protected fun Brc5.fillOwn(
        person: Person,
        copy: BookCopyRecord,
        paperPage: Int,
        count: Int,
    ) = repeat(count / MAX_BATCH) { round ->
        val ops =
            Array(MAX_BATCH) {
                if (it % 2 == 0) {
                    create(UUID.randomUUID(), copy, paperPage + it % 3, ""","rects":[[100,200,3000,150]],"quote":"Credit text $round"""")
                } else {
                    create(UUID.randomUUID(), copy, 1 + it % 2, NOTE_SHAPE + ""","text":"Note $round $it"""", type = "NOTE")
                }
            }
        assertThat(ops(person, *ops).json().results().distinct()).containsExactly("APPLIED" to null)
    }

    /**
     * [count] (a multiple of 100) notes of [author] in [copy] on the paper from [paperPage], each shared with [recipient] by
     * name, every other one also with the secretary: the shared list's rows.
     */
    protected fun Brc5.fillShared(
        author: Person,
        copy: BookCopyRecord,
        paperPage: Int,
        recipient: Person,
        count: Int,
    ) = repeat(count / MAX_BATCH) {
        val ids = List(MAX_BATCH) { UUID.randomUUID() }
        val made = ids.map { create(it, copy, paperPage + it.hashCode().mod(3), NOTE_SHAPE, type = "NOTE") }
        assertThat(ops(author, *made.toTypedArray()).json().results().distinct()).containsExactly("APPLIED" to null)
        val shares = ids.mapIndexed { i, id -> share(id, 2, recipient, secretary = i % 2 == 0) }
        assertThat(ops(author, *shares.toTypedArray()).json().results().distinct()).containsExactly("APPLIED" to null)
    }

    companion object {
        /** The most operations in a batch. */
        const val MAX_BATCH = 100

        const val SECRET = "Zq7Annotation private words"
        const val NOTE_SHAPE = ""","point":[9000,500]"""
        const val DEVICE = "0193f0c4-5b6e-7000-8000-00000000d3d3"

        /** The contents page of a book (the cover is page 1). */
        const val CONTENTS_PAGE = 2
    }
}
