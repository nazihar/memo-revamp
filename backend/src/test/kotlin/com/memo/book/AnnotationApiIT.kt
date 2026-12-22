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
import com.memo.testsupport.TestDatabase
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
 * A member's own annotations (E04 T2, design E04 §1–§5, ADR-0081; threat model S1, T1, T2, I2, I3, I5, D1): a highlight
 * anchored to its paper version and placed again wherever that version is, a note on a generated page only in its own
 * book, the rest "on an earlier version"; operations idempotent by id, refused with their codes, folded whatever their
 * order, a delete clearing the saved text of its past changes (lead's Q2); a late declaration hiding one's own marks until
 * withdrawn; the limits; the gapless feed under concurrent batches; every cell of the matrix with another tenant (nobody
 * reaches another person's annotations, an officer's preview included); the audit once per batch with counts only;
 * and the budgets. The guards and grants are [AnnotationGuardIT]'s.
 */
class AnnotationApiIT : AnnotationFixture() {
    @Autowired lateinit var sqlRecorder: SqlRecorder

    @Autowired lateinit var limiter: RateLimiter

    @Test
    fun `a highlight is anchored to its paper version and placed wherever it is, a contents note only in its book, the rest earlier`() {
        val b = Brc5()
        val first = copyOf(d3, b.meeting)
        val page = b.firstPage(first, d3, b.item5) + 2
        val highlight = UUID.randomUUID()
        val note = UUID.randomUUID()
        val made =
            b.ops(
                d3,
                create(highlight, first, page, ""","quote":"Credit text page 3","text":"$SECRET""""),
                create(note, first, CONTENTS_PAGE, NOTE_SHAPE, type = "NOTE", colour = "BLUE"),
                copy = first,
            )
        assertThat(made).hasStatusOk()
        assertThat(made.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        assertThat(made.json().results()).containsExactly("APPLIED" to null, "APPLIED" to null)
        assertThat(made.json()["annotations"].list().associate { it["id"].asString() to it["page"].asInt() })
            .containsExactlyInAnyOrderEntriesOf(mapOf(highlight.toString() to page, note.toString() to CONTENTS_PAGE))

        // The anchor is the paper's: item 5, the credit paper at its pinned version, its page 3; the contents note the book's.
        val anchored = row(highlight)
        assertThat(anchored.anchorKind).isEqualTo("PAPER")
        assertThat(listOf(anchored.itemId, anchored.paperId, anchored.paperPage)).containsExactly(b.item5, b.paper5, 3)
        assertThat(anchored.madeOnBookId to anchored.madeOnPage).isEqualTo(first.bookId to page)
        assertThat(row(note).anchorKind to row(note).itemId).isEqualTo("BOOK_PAGE" to null)

        val listed = b.list(d3, first)
        assertThat(listed).hasStatusOk()
        assertThat(listed.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        val mine = listed.json().mine()
        assertThat(mine.getValue(highlight.toString())["page"].asInt()).isEqualTo(page)
        assertThat(mine.getValue(highlight.toString())["body"]["quote"].asString()).isEqualTo("Credit text page 3")
        assertThat(mine.getValue(note.toString())["page"].asInt()).isEqualTo(CONTENTS_PAGE)
        assertThat(listed.json()["elsewhere"].list() + listed.json()["shared"].list()).isEmpty()

        // Revision 2: item 4 gains a 2-page paper, so the credit paper moves; the highlight follows it, the note does not.
        paper(b.meeting, b.item4, upload(b.meeting, "opening.pdf", pdf("Opening text", 2)), "Opening paper")
        assertThat(publish(b.meeting, "An opening paper")).isEqualTo(2)
        b.rebuild()
        val second = copyOf(d3, b.meeting)
        assertThat(second.id).isNotEqualTo(first.id)
        val moved = b.firstPage(second, d3, b.item5) + 2
        assertThat(moved).isGreaterThan(page)
        val onSecond = b.list(d3, second).json()
        assertThat(onSecond.mine().keys).containsExactly(highlight.toString())
        assertThat(onSecond.mine().getValue(highlight.toString())["page"].asInt()).isEqualTo(moved)
        val earlierNote = onSecond["elsewhere"].list().single()
        assertThat(earlierNote["id"].asString()).isEqualTo(note.toString())
        assertThat(earlierNote["madeOnRevision"].asInt()).isEqualTo(1)
        assertThat(earlierNote.absent("itemNumber")).isTrue()
        // The first copy, still served, carries both where they were made.
        assertThat(
            b
                .list(d3, first)
                .json()
                .mine()
                .mapValues { it.value["page"].asInt() },
        ).containsExactlyInAnyOrderEntriesOf(mapOf(highlight.toString() to page, note.toString() to CONTENTS_PAGE))
        replacedPaper(b, highlight, note, second, moved)
    }

    /** Revision 3 of the carry-forward: the credit paper replaced, so [highlight] is on an earlier version in the new book. */
    private fun replacedPaper(
        b: Brc5,
        highlight: UUID,
        note: UUID,
        second: BookCopyRecord,
        moved: Int,
    ) {
        replace(b.file5, pdf("Credit text, revised", 3))
        assertThat(publish(b.meeting, "The credit paper was replaced")).isEqualTo(3)
        b.rebuild()
        val third = copyOf(d3, b.meeting)
        val onThird = b.list(d3, third).json()
        assertThat(onThird["mine"].list()).isEmpty()
        val earlier = onThird["elsewhere"].list().associateBy { it["id"].asString() }
        assertThat(earlier.keys).containsExactlyInAnyOrder(highlight.toString(), note.toString())
        assertThat(earlier.getValue(highlight.toString())["madeOnRevision"].asInt()).isEqualTo(1)
        assertThat(earlier.getValue(highlight.toString())["itemNumber"].asString()).isNotBlank()
        assertThat(earlier.getValue(highlight.toString())["text"].asString()).isEqualTo(SECRET)
        // The second copy still places it on its page there.
        assertThat(
            b
                .list(d3, second)
                .json()
                .mine()
                .getValue(highlight.toString())["page"]
                .asInt(),
        ).isEqualTo(moved)
        // Only the author: d1's lists show none of it.
        assertThat(b.list(d1, copyOf(d1, b.meeting)).response.contentAsString).doesNotContain(highlight.toString(), SECRET)
    }

    @Test
    fun `operations are idempotent by id, refused with their codes, folded in clock order, and a delete clears the saved text`() {
        val b = Brc5()
        val copy = copyOf(d3, b.meeting)
        val page = b.firstPage(copy, d3, b.item6)
        val note = UUID.randomUUID()
        val created = create(note, copy, page, NOTE_SHAPE + ""","text":"First words"""", type = "NOTE", clock = 10)
        assertThat(b.ops(d3, created).json().results()).containsExactly("APPLIED" to null)
        val ofD1 = UUID.randomUUID()
        val d1Copy = copyOf(d1, b.meeting)
        assertThat(b.ops(d1, create(ofD1, d1Copy, page, NOTE_SHAPE, type = "NOTE")).json().results()).containsExactly("APPLIED" to null)

        // The same CREATE again is DUPLICATE; its id with another body is OP_CONFLICT.
        assertThat(b.ops(d3, created).json().results()).containsExactly("DUPLICATE" to null)
        val opId = Regex(""""opId":"([^"]+)"""").find(created)!!.groupValues[1]
        val reused = op(UUID.fromString(opId), note, "UPDATE", 11, ""","text":"Other words"""")
        assertThat(b.ops(d3, reused).json().results()).containsExactly("REJECTED" to "OP_CONFLICT")

        // Out of order: the later clock wins whatever arrives last.
        val later = op(UUID.randomUUID(), note, "UPDATE", 30, ""","text":"Clock 30"""")
        val earlier = op(UUID.randomUUID(), note, "UPDATE", 20, ""","text":"Clock 20","colour":"PINK"""")
        val folded = b.ops(d3, later, earlier, copy = copy).json()
        assertThat(folded.results()).containsExactly("APPLIED" to null, "APPLIED" to null)
        val state = folded["annotations"].list().single()
        assertThat(state["body"]["text"].asString() to state["colour"].asString()).isEqualTo("Clock 30" to "PINK")
        assertThat(state["page"].asInt()).isEqualTo(page)
        assertThat(row(note).version).isEqualTo(1)
        refusals(b, copy, d1Copy, page, note, ofD1)

        // DELETE: gone from the list; its operations keep their ids and order, their saved text cleared (lead's Q2).
        val deleted = b.ops(d3, op(UUID.randomUUID(), note, "DELETE", 70), copy = copy).json()
        assertThat(deleted.results()).containsExactly("APPLIED" to null)
        assertThat(deleted["annotations"].list().single()["deleted"].asBoolean()).isTrue()
        assertThat(deleted["annotations"].list().single().absent("body")).isTrue()
        assertThat(b.list(d3, copy).json()["mine"].list()).isEmpty()
        assertThat(payloads(note)).isEqualTo(4 to 0)
        assertThat(row(note).body).isNull()
        // A change after it is received and ignored: still deleted, with no saved text.
        val after = b.ops(d3, op(UUID.randomUUID(), note, "UPDATE", 80, ""","text":"$SECRET"""")).json()
        assertThat(after.results()).containsExactly("APPLIED" to null)
        assertThat(payloads(note)).isEqualTo(5 to 0)
        assertThat(row(note).deletedAt).isNotNull()
        val stored =
            transactions.inTenant(tenant.id) {
                tenantDsl.current().fetch(
                    "select a::text from book_annotation a where id = ? " +
                        "union all select o::text from book_annotation_op o where annotation_id = ?",
                    note,
                    note,
                )
            }
        assertThat(stored.map { it.get(0, String::class.java) }).allSatisfy {
            assertThat(it).doesNotContain("First words", "Clock 30", "Clock 20", SECRET)
        }

        // One audit entry per batch that applied something: the meeting and counts, no text, page or geometry.
        val audits = changedAudits(b.meeting)
        assertThat(audits).hasSize(5)
        assertThat(audits.map { it.actorId }.toSet()).containsExactlyInAnyOrder(d3.id.toString(), d1.id.toString())
        assertThat(audits).allSatisfy { audit ->
            assertThat(audit.canonical).contains("kind.").doesNotContain("First words", "Clock", SECRET, "point", "\"page\"")
        }
    }

    /** Refusals, each standing alone in one batch, of changes to d3's [note] and d1's [ofD1]; then malformed batches (422). */
    private fun refusals(
        b: Brc5,
        copy: BookCopyRecord,
        d1Copy: BookCopyRecord,
        page: Int,
        note: UUID,
        ofD1: UUID,
    ) {
        val refused =
            b.ops(
                d3,
                op(UUID.randomUUID(), note, "UPDATE", 10, ""","text":"Too early""""),
                op(UUID.randomUUID(), ofD1, "UPDATE", 40, ""","text":"Not mine""""),
                op(UUID.randomUUID(), UUID.randomUUID(), "DELETE", 40),
                create(UUID.randomUUID(), d1Copy, page, NOTE_SHAPE, type = "NOTE"),
                create(UUID.randomUUID(), copy, PAST_THE_END, NOTE_SHAPE, type = "NOTE"),
                create(note, copy, page, NOTE_SHAPE, type = "NOTE"),
                create(ofD1, copy, page, NOTE_SHAPE, type = "NOTE"),
                op(UUID.randomUUID(), note, "UPDATE", 41, ""","type":"INK""""),
                op(UUID.randomUUID(), note, "UPDATE", 41, ""","point":[10001,5]"""),
                create(
                    UUID.randomUUID(),
                    copy,
                    page,
                    ""","strokes":[{"width":10,"points":[${List(8_002) { 1 }.joinToString(",")}]}]""",
                    "INK",
                ),
                create(UUID.randomUUID(), copy, page, ""","rects":[[1,1,1,1]]""", colour = "BLACK"),
                op(UUID.randomUUID(), note, "SHARE", 42, ""","audience":{"members":["${outsider.id}"],"secretary":false}"""),
                op(UUID.randomUUID(), note, "DELETE", 43, ""","text":"x""""),
            )
        assertThat(refused).hasStatusOk()
        assertThat(refused.json().results()).containsExactly(
            "REJECTED" to "CLOCK",
            "REJECTED" to "UNKNOWN_ANNOTATION",
            "REJECTED" to "UNKNOWN_ANNOTATION",
            "REJECTED" to "COPY_NOT_SERVED",
            "REJECTED" to "PAGE_RANGE",
            "REJECTED" to "OP_CONFLICT",
            "REJECTED" to "OP_CONFLICT",
            "REJECTED" to "BODY",
            "REJECTED" to "BODY",
            "REJECTED" to "BODY",
            "REJECTED" to "BODY",
            "REJECTED" to "NOT_A_READER",
            "REJECTED" to "BODY",
        )
        assertThat(refused.json()["annotations"].list()).isEmpty()
        assertThat(refused.response.contentAsString).doesNotContain("Not mine")

        // A malformed batch: 422.
        listOf(
            """{"ops":[]}""",
            """{"ops":[${List(101) { op(UUID.randomUUID(), note, "UPDATE", 50L + it, ""","text":"x"""") }.joinToString(",")}]}""",
            """{"ops":[{"opId":"${UUID.randomUUID()}","kind":"UPDATE","clock":1}]}""",
            """{"ops":[${op(UUID.randomUUID(), note, "ERASE", 60)}]}""",
        ).forEach { body ->
            assertThat(send(HttpMethod.POST, "${b.base}/annotations/ops", d3, body)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        }
    }

    @Test
    fun `a late declaration hides one's own marks from the list, the feed and operations, until it is withdrawn`() {
        val b = Brc5()
        val copy = copyOf(d3, b.meeting)
        val onItem6 = UUID.randomUUID()
        val onItem5 = UUID.randomUUID()
        b.ops(
            d3,
            create(onItem6, copy, b.firstPage(copy, d3, b.item6), NOTE_SHAPE + ""","text":"$SECRET"""", type = "NOTE"),
            create(onItem5, copy, b.firstPage(copy, d3, b.item5), NOTE_SHAPE, type = "NOTE"),
        )
        assertThat(
            b
                .list(d3, copy)
                .json()
                .mine()
                .keys,
        ).containsExactlyInAnyOrder(onItem6.toString(), onItem5.toString())

        // The feed's view epoch (PR #409 review B-S7): kept by the client and sent back.
        val before = b.feed(d3).json()
        assertThat(before["resync"].asBoolean()).isFalse()
        val epoch = before["epoch"].asLong()
        assertThat(b.feed(d3, epoch = epoch).json()["resync"].asBoolean()).isFalse()

        val declared = declare(d3, b.meeting, b.item6)
        // The copy holding item 6 is no longer theirs to read; the feed and operations no longer know the note.
        assertThat(b.list(d3, copy)).hasStatus(HttpStatus.NOT_FOUND)
        val feed = b.feed(d3)
        assertThat(feed.json()["ops"].list().map { it["annotationId"].asString() }).containsOnly(onItem5.toString())
        assertThat(feed.response.contentAsString).doesNotContain(SECRET, b.item6.toString())
        assertThat(b.ops(d3, op(UUID.randomUUID(), onItem6, "UPDATE", 5, ""","text":"x"""")).json().results())
            .containsExactly("REJECTED" to "UNKNOWN_ANNOTATION")
        b.rebuild()
        val recusedCopy = copyOf(d3, b.meeting)
        // The plan saw the view change: a client that skipped item 6's operations while they were hidden is told to load
        // the full list again; with the new epoch, it is not.
        val recused = b.feed(d3, epoch = epoch).json()
        assertThat(recused["resync"].asBoolean()).isTrue()
        val recusedEpoch = recused["epoch"].asLong()
        assertThat(recusedEpoch).isGreaterThan(epoch)
        assertThat(b.feed(d3, epoch = recusedEpoch).json()["resync"].asBoolean()).isFalse()
        val hidden = b.list(d3, recusedCopy)
        assertThat(hidden.json().mine().keys).containsExactly(onItem5.toString())
        assertThat(hidden.json()["elsewhere"].list()).describedAs("not even on an earlier version").isEmpty()
        assertThat(hidden.response.contentAsString).doesNotContain(SECRET, onItem6.toString())

        // Withdrawn: their book is the first one again, and the note returns to the list and the feed.
        asUser(d3.account) { declarations.withdraw(b.meeting.id, declared.id, declared.version, "Entered in error") }
        b.rebuild()
        assertThat(read("${b.base}/mine", d3.session).json()["copy"]["copyId"].asString()).isEqualTo(copy.id.toString())
        assertThat(b.feed(d3, epoch = recusedEpoch).json()["resync"].asBoolean()).describedAs("withdrawn: resync").isTrue()
        assertThat(
            b
                .list(d3, copy)
                .json()
                .mine()
                .keys,
        ).containsExactlyInAnyOrder(onItem6.toString(), onItem5.toString())
        assertThat(
            b
                .feed(d3)
                .json()["ops"]
                .list()
                .map { it["annotationId"].asString() }
                .toSet(),
        ).containsExactlyInAnyOrder(onItem6.toString(), onItem5.toString())
    }

    @Test
    fun `the limits - 5,000 live annotations an author and meeting, 1,000 operations an annotation, 120 batches a minute`() {
        val b = Brc5()
        val copy = copyOf(d3, b.meeting)
        val note = UUID.randomUUID()
        b.ops(d3, create(note, copy, 1, NOTE_SHAPE, type = "NOTE"))
        commit(
            "insert into book_annotation_op (tenant_id, id, annotation_id, meeting_id, user_id, seq, kind, clock, device, body_sha256, " +
                "received_at) select tenant_id, gen_random_uuid(), id, meeting_id, user_id, 100000 + g, 'UPDATE', clock + g, device, " +
                "repeat('a', 64), now() from book_annotation, generate_series(1, 998) g where id = ?",
            note,
        )
        // 999 operations: one more is taken, the next is TOO_MANY.
        assertThat(b.ops(d3, op(UUID.randomUUID(), note, "UPDATE", 5_000, ""","text":"999"""")).json().results())
            .containsExactly("APPLIED" to null)
        assertThat(b.ops(d3, op(UUID.randomUUID(), note, "UPDATE", 5_001, ""","text":"1000"""")).json().results())
            .containsExactly("REJECTED" to "TOO_MANY")

        commit("update book_annotation_log set annotations = 4999 where meeting_id = ? and user_id = ?", b.meeting.id, d3.id)
        assertThat(b.ops(d3, create(UUID.randomUUID(), copy, 1, NOTE_SHAPE, type = "NOTE")).json().results())
            .containsExactly("APPLIED" to null)
        assertThat(b.ops(d3, create(UUID.randomUUID(), copy, 1, NOTE_SHAPE, type = "NOTE")).json().results())
            .containsExactly("REJECTED" to "TOO_MANY")
        // A delete is still taken at the operations' limit (once), and frees a place.
        assertThat(b.ops(d3, op(UUID.randomUUID(), note, "DELETE", 6_000)).json().results()).containsExactly("APPLIED" to null)
        assertThat(b.ops(d3, op(UUID.randomUUID(), note, "DELETE", 6_001)).json().results()).containsExactly("REJECTED" to "TOO_MANY")
        assertThat(b.ops(d3, create(UUID.randomUUID(), copy, 1, NOTE_SHAPE, type = "NOTE")).json().results())
            .containsExactly("APPLIED" to null)

        // The bytes kept (PR #409 security review M6): a batch that adds payload past 5 MiB is refused whole, 422 QUOTA; a
        // delete still goes through and gives its bytes back.
        commit("update book_annotation_log set annotations = 10 where meeting_id = ? and user_id = ?", b.meeting.id, d3.id)
        val kept = UUID.randomUUID()
        assertThat(b.ops(d3, create(kept, copy, 1, NOTE_SHAPE + ""","text":"kept"""", type = "NOTE")).json().results())
            .containsExactly("APPLIED" to null)
        val bytes = {
            AppRoleJdbc.inTransaction(tenant.id) {
                it.long("select payload_bytes from book_annotation_log where meeting_id = ? and user_id = ?", b.meeting.id, d3.id)
            }
        }
        assertThat(bytes()).isPositive()
        commit("update book_annotation_log set payload_bytes = ? where meeting_id = ? and user_id = ?", QUOTA - 10, b.meeting.id, d3.id)
        val over = b.ops(d3, op(UUID.randomUUID(), kept, "UPDATE", 7_000, ""","text":"one more change""""))
        assertThat(over).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(over.response.contentAsString).contains("QUOTA")
        assertThat(b.ops(d3, op(UUID.randomUUID(), kept, "DELETE", 7_001)).json().results()).containsExactly("APPLIED" to null)
        assertThat(bytes()).isLessThan(QUOTA - 10)

        // The rate: once drained, 429 with Retry-After; someone else's rate is their own. The bucket refills smoothly (a
        // batch every half second), so a slow request may find one batch refilled: ask again until the rate answers.
        do {
            val taken = runCatching { limiter.consume(RateLimit.ANNOTATION_OPS_PER_USER, "${tenant.id}:${d3.id}") }
        } while (taken.isSuccess)
        val limited =
            generateSequence { b.ops(d3, create(UUID.randomUUID(), copy, 1, NOTE_SHAPE, type = "NOTE")) }
                .take(RATE_TRIES)
                .firstOrNull { it.response.status != HttpStatus.OK.value() }
        assertThat(limited).describedAs("a 429 within $RATE_TRIES batches").isNotNull()
        assertThat(limited!!).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
        assertThat(limited.response.getHeader(HttpHeaders.RETRY_AFTER)).isNotNull()
        assertThat(b.ops(d1, create(UUID.randomUUID(), copyOf(d1, b.meeting), 1, NOTE_SHAPE, type = "NOTE")).json().results())
            .containsExactly("APPLIED" to null)
    }

    @Test
    fun `the feed is gapless and in order under concurrent batches, read by keyset, with each CREATE's anchor`() {
        val b = Brc5()
        val copy = copyOf(d3, b.meeting)
        val page = b.firstPage(copy, d3, b.item5)
        concurrently(THREADS) {
            List(BATCHES) { b.ops(d3, *Array(PER_BATCH) { create(UUID.randomUUID(), copy, page, NOTE_SHAPE, type = "NOTE") }) }
        }.flatten().forEach { answer ->
            assertThat(answer).hasStatusOk()
            assertThat(answer.json().results()).allSatisfy { assertThat(it).isEqualTo("APPLIED" to null) }
        }
        val total = THREADS * BATCHES * PER_BATCH
        val all = b.feed(d3).json()
        assertThat(all["ops"].list().map { it["seq"].asLong() }).isEqualTo((1L..total).toList())
        assertThat(all.absent("next")).isTrue()
        val first = all["ops"].list().first()
        assertThat(first["kind"].asString()).isEqualTo("CREATE")
        assertThat(first["payload"]["type"].asString()).isEqualTo("NOTE")
        assertThat(first["payload"]["anchor"]["kind"].asString()).isEqualTo("PAPER")
        assertThat(first["payload"]["anchor"]["paperId"].asString()).isEqualTo(b.paper5.toString())
        assertThat(first["payload"]["anchor"]["paperPage"].asInt()).isEqualTo(1)

        // By keyset, 7 at a time: every operation once, in order.
        val seen = mutableListOf<Long>()
        var after = 0L
        do {
            val page7 = b.feed(d3, after, PAGE).json()
            seen += page7["ops"].list().map { it["seq"].asLong() }
            after = if (page7.absent("next")) -1 else page7["next"].asLong()
        } while (after >= 0)
        assertThat(seen).isEqualTo((1L..total).toList())
        listOf("after=-1", "limit=0", "limit=501").forEach { query ->
            assertThat(read("${b.base}/annotations/ops?$query", d3.session)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        }
        // The same batch sent twice at once: applied once.
        val twice = create(UUID.randomUUID(), copy, page, NOTE_SHAPE, type = "NOTE")
        val results =
            concurrently(2) {
                b
                    .ops(d3, twice)
                    .json()
                    .results()
                    .single()
            }
        assertThat(results).containsExactlyInAnyOrder("APPLIED" to null, "DUPLICATE" to null)
        assertThat(b.feed(d3, total.toLong()).json()["ops"].list()).hasSize(1)
    }

    @Test
    fun `every cell of the matrix - readers on their own, nobody on anyone else's, officers' previews and outsiders 404`() {
        val b = Brc5()
        declare(director, b.meeting, b.item4)
        b.rebuild()
        val ofD3 = copyOf(d3, b.meeting)
        val d3Note = UUID.randomUUID()
        b.ops(d3, create(d3Note, ofD3, 1, NOTE_SHAPE + ""","text":"$SECRET"""", type = "NOTE"))

        // A member, the guest, the item attendee, the vice-chair, a recused member and the officers: their own only.
        listOf(d1, guest, presenter, vice, director, secretary, chair).forEach { person ->
            val own = copyOf(person, b.meeting)
            val id = UUID.randomUUID()
            assertThat(b.ops(person, create(id, own, 1, NOTE_SHAPE, type = "NOTE")).json().results())
                .describedAs("${person.id} on their own copy")
                .containsExactly("APPLIED" to null)
            val listed = b.list(person, own)
            assertThat(listed).hasStatusOk()
            assertThat(listed.json().mine().keys).containsExactly(id.toString())
            assertThat(
                b
                    .feed(person)
                    .json()["ops"]
                    .list()
                    .map { it["annotationId"].asString() },
            ).containsExactly(id.toString())
            // d3's note: unknown to them, by operation and by d3's copy (an officer's preview of it included).
            assertThat(b.ops(person, op(UUID.randomUUID(), d3Note, "UPDATE", 9, ""","text":"x"""")).json().results())
                .containsExactly("REJECTED" to "UNKNOWN_ANNOTATION")
            assertThat(b.list(person, ofD3)).describedAs("d3's copy to ${person.id}").hasStatus(HttpStatus.NOT_FOUND)
            listOf(listed, b.feed(person), b.list(person, ofD3)).forEach { assertThat(it.response.contentAsString).doesNotContain(SECRET) }
        }
        // The secretary opens d3's copy as E02 lets them (the preview), and still sees none of d3's annotations.
        assertThat(read("${b.base}/copies/${ofD3.id}", secretary.session)).hasStatusOk()

        // forum.read, forums.manage without a seat, an administrator and an outsider: 404 everywhere.
        val manager = person(clearance = 1)
        asUser(admin) { access.grantCustom(manager.id, "Committee administration", setOf(Permission.FORUMS_MANAGE)) }
        val administrator = person(clearance = 1)
        asUser(admin) {
            access.grantCustom(
                administrator.id,
                "Administration",
                setOf(Permission.IDENTITY_USERS_MANAGE, Permission.TENANT_SETTINGS_MANAGE, Permission.AUDIT_READ),
            )
        }
        listOf(auditor, manager, administrator, outsider).forEach { person ->
            listOf(
                b.list(person, ofD3),
                b.feed(person),
                b.ops(person, create(UUID.randomUUID(), ofD3, 1, NOTE_SHAPE, type = "NOTE")),
            ).forEach { answer ->
                assertThat(answer).describedAs("${answer.mvcResult.request.requestURI} to ${person.id}").hasStatus(HttpStatus.NOT_FOUND)
                assertThat(answer.response.contentAsString).doesNotContain(SECRET)
            }
        }
        // A copy id that is none, and another meeting: 404.
        assertThat(read("${b.base}/annotations?copy=${UUID.randomUUID()}", d3.session)).hasStatus(HttpStatus.NOT_FOUND)
        val other = meeting()
        assertThat(read("/api/v1/meetings/${other.id}/book/annotations?copy=${ofD3.id}", d3.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/meetings/${other.id}/book/annotations/ops", d3.session)).hasStatus(HttpStatus.NOT_FOUND)

        anotherTenant(b, ofD3, d3Note)
    }

    /** Someone of another tenant, on their own host: 404 on [b]'s annotations, and d3's [d3Note] unchanged. */
    private fun anotherTenant(
        b: Brc5,
        ofD3: BookCopyRecord,
        d3Note: UUID,
    ) {
        val bTenant = registry.aTestTenant(transactions, settings, "annotationsb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, bTenant, password)
        val session = mvc.signIn(bTenant, intruder.email, password)
        listOf("${b.base}/annotations?copy=${ofD3.id}", "${b.base}/annotations/ops").forEach { uri ->
            assertThat(
                mvc
                    .get()
                    .uri(uri)
                    .with(onHost(bTenant.slug))
                    .cookie(session)
                    .exchange(),
            ).describedAs(uri).hasStatus(HttpStatus.NOT_FOUND)
        }
        val posted =
            mvc.sendJson(
                HttpMethod.POST,
                bTenant,
                "${b.base}/annotations/ops",
                session,
                batch(listOf(op(UUID.randomUUID(), d3Note, "DELETE", 9)), null),
                emptyMap(),
            )
        assertThat(posted).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(row(d3Note).deletedAt).isNull()
    }

    /** [task] run on [threads] threads at once; each one's result. */
    private fun <T> concurrently(
        threads: Int,
        task: () -> T,
    ): List<T> {
        val pool = Executors.newFixedThreadPool(threads)
        try {
            return pool.invokeAll(List(threads) { Callable { task() } }).map { it.get(2, TimeUnit.MINUTES) }
        } finally {
            pool.shutdownNow()
        }
    }

    @Test
    fun `the list answers within twice its budget with 500 annotations, a batch of 100 within its own, the feed of 500 within its`() {
        val b = Brc5()
        val copy = copyOf(d3, b.meeting)
        val page = b.firstPage(copy, d3, b.item5)
        b.fillOwn(d3, copy, page, OWN)
        assertThat(b.list(d3, copy).json()["mine"].list()).hasSize(OWN)

        // The rows committed: their statistics and visibility maps set, so the planner and autovacuum do not move under the timing.
        TestDatabase.settle("book_annotation", "book_annotation_recipient", "book_annotation_op", "book_annotation_log")
        val (_, statements) = sqlRecorder.record { assertThat(b.list(d3, copy)).hasStatusOk() }
        val list = Latency.p95(WARM_UP, RUNS) { assertThat(b.list(d3, copy)).hasStatusOk() }
        val feed = Latency.p95(WARM_UP, RUNS) { assertThat(b.feed(d3, 0, 500)).hasStatusOk() }
        var clock = 1_000L
        val batch =
            Latency.p95(2, BATCH_RUNS) {
                val ops = Array(MAX_BATCH) { create(UUID.randomUUID(), copy, page, NOTE_SHAPE, type = "NOTE", clock = clock++) }
                assertThat(b.ops(d3, *ops)).hasStatusOk()
            }
        println(
            "AnnotationApiIT budget: list of $OWN p95 $list ms (${statements.size} statements), " +
                "feed of 500 $feed ms, batch of 100 $batch ms",
        )
        // Design §5: 150, 200 and 300 ms, held to twice as the other performance checks of the normal suite (TESTING_STRATEGY
        // §7, testsupport/Latency): the list at a quarter of its volume of 2,000 (AnnotationVolumeIT's, nightly), the feed and
        // the batch at their full size. The list's statements do not grow with the marks.
        assertThat(list).isLessThan(2 * LIST_BUDGET_MS)
        assertThat(feed).isLessThan(2 * FEED_BUDGET_MS)
        assertThat(batch).isLessThan(2 * BATCH_BUDGET_MS)
        assertThat(statements).describedAs("statements of the list").hasSizeLessThanOrEqualTo(MAX_STATEMENTS)
    }

    private companion object {
        const val PAST_THE_END = 9_999
        const val QUOTA = com.memo.book.annotate.AnnotationBatch.QUOTA_BYTES
        const val RATE_TRIES = 20
        const val THREADS = 4
        const val BATCHES = 5
        const val PER_BATCH = 10
        const val PAGE = 7

        /** A quarter of the list's design volume of 2,000 (AnnotationVolumeIT, nightly), and the feed's 500. */
        const val OWN = 500
        const val WARM_UP = 3
        const val RUNS = 20
        const val BATCH_RUNS = 10
        const val LIST_BUDGET_MS = 150L
        const val FEED_BUDGET_MS = 200L
        const val BATCH_BUDGET_MS = 300L

        /** Measured: the meeting's 404, the reader's book and view, copies, books and plans (as `mine`), parts, rows, shared (T3). */
        const val MAX_STATEMENTS = 22
    }
}
