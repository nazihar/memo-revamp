package com.memo.book

import com.memo.common.authz.Permission
import com.memo.common.cache.CacheInvalidation
import com.memo.common.crypto.DataKeys
import com.memo.forum.ForumRole
import com.memo.forum.internal.MemberInput
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.jooq.tables.references.BOOK_ANNOTATION_RECIPIENT
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.testsupport.Latency
import com.memo.testsupport.MailOutbox
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.query
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import java.util.UUID

/**
 * Sharing annotations (E04 T3, design E04 §1.2 invariants 3, 4, 7, §3.1, §3.2; lead's decisions; threat model R1, I1, I2,
 * I4, E1): a note shared with a named reader reaches them in their current copy with the author's name, and they are told
 * once, by a notice naming the author, the committee and the date only; withdrawn, it leaves no trace. "The secretary" is
 * whoever is in office when read. Recusal both ways: a declaration by the recipient or by the author ends it at the next
 * read, and its withdrawal brings it back. Only readers who see the item may be named, never the author; a cover or
 * contents note cannot be shared; nobody else (an officer's preview, an administrator, another tenant) reaches a shared
 * note. The audit holds ids only; the words are in no log. The list with 500 shared stays within its budget.
 */
@ExtendWith(OutputCaptureExtension::class)
class AnnotationShareIT : AnnotationFixture() {
    @Autowired lateinit var keys: DataKeys

    @Autowired lateinit var sqlRecorder: SqlRecorder

    @Autowired lateinit var invalidation: CacheInvalidation

    private val outbox by lazy { MailOutbox(keys, json) }

    @Test
    fun `a note shared with a reader is placed in their copy with the author's name, told once, and gone once withdrawn`(
        output: CapturedOutput,
    ) {
        val b = Brc5()
        val ana = copyOf(d3, b.meeting)
        val ben = copyOf(d1, b.meeting)
        val page = b.firstPage(ana, d3, b.item5) + 2
        val highlight = UUID.randomUUID()
        val note = UUID.randomUUID()
        b.ops(
            d3,
            create(highlight, ana, page, ""","quote":"Credit text page 3","text":"$SECRET""""),
            create(note, ana, page, NOTE_SHAPE + ""","text":"$SECRET note"""", type = "NOTE"),
        )
        val sharing = arrayOf(share(highlight, 2, d1), share(note, 2, director, d1, d1))
        val shared = b.ops(d3, *sharing, copy = ana)
        assertThat(shared.json().results()).containsExactly("APPLIED" to null, "APPLIED" to null)
        assertThat(shared.json()["annotations"].list().associate { it["id"].asString() to members(it["audience"]) })
            .containsExactlyInAnyOrderEntriesOf(
                mapOf(highlight.toString() to listOf(d1.id), note.toString() to listOf(d1.id, director.id).sortedBy { it.toString() }),
            )
        // The same batch again: DUPLICATE, and nobody is told twice.
        assertThat(b.ops(d3, *sharing).json().results()).containsExactly("DUPLICATE" to null, "DUPLICATE" to null)

        // Ben: both, on the same paper page of his copy, with Ana's name; never as his own.
        val bens = b.list(d1, ben).json()
        assertThat(bens.mine()).isEmpty()
        assertThat(bens.shared().keys).containsExactlyInAnyOrder(highlight.toString(), note.toString())
        val seen = bens.shared().getValue(highlight.toString())
        assertThat(seen["page"].asInt()).isEqualTo(b.firstPage(ben, d1, b.item5) + 2)
        assertThat(seen["author"]["id"].asString()).isEqualTo(d3.id.toString())
        assertThat(seen["author"]["name"].asString()).isEqualTo(d3.account.displayName)
        assertThat(seen["body"]["quote"].asString()).isEqualTo("Credit text page 3")
        assertThat(seen.has("audience")).describedAs("a recipient never reads the audience").isFalse()
        assertThat(
            b
                .list(director, copyOf(director, b.meeting))
                .json()
                .shared()
                .keys,
        ).containsExactly(note.toString())
        assertThat(b.list(d2, copyOf(d2, b.meeting)).json().shared()).isEmpty()
        assertThat(
            members(
                b
                    .list(d3, ana)
                    .json()
                    .mine()
                    .getValue(highlight.toString())["audience"],
            ),
        ).containsExactly(d1.id)

        toldOnce(b)

        // Withdrawn: Ben's next list has no trace of the highlight; nobody is told.
        assertThat(b.ops(d3, share(highlight, 3)).json().results()).containsExactly("APPLIED" to null)
        val after = b.list(d1, ben)
        assertThat(after.json().shared().keys).containsExactly(note.toString())
        assertThat(after.response.contentAsString).doesNotContain(highlight.toString(), "Credit text page 3")
        assertThat(recipientRows(highlight)).isZero()
        assertThat(told(b.meeting).values.flatten()).hasSize(2)

        // The audit: one entry per change of audience, ids only.
        val audits = Audit.entries(tenant.id).filter { it.action == "book.annotation.shared" }
        assertThat(audits.map { it.objectId }).containsExactly(highlight.toString(), note.toString(), highlight.toString())
        assertThat(audits.last().canonical).contains("removed", d1.id.toString())
        assertThat(audits).allSatisfy { assertThat(it.canonical).doesNotContain(SECRET, "Credit", "point", "rects") }
        assertThat(output.all).doesNotContain(SECRET, "Credit text page 3")
    }

    @Test
    fun `a note made and shared in one batch keeps its recipients, and the share is audited and told`() {
        val b = Brc5()
        val ana = copyOf(d3, b.meeting)
        val note = UUID.randomUUID()
        // As 6b's offline queue sends them (PR #409 reviews B-S6, M2).
        val answer =
            b.ops(
                d3,
                create(note, ana, b.firstPage(ana, d3, b.item5), NOTE_SHAPE + ""","text":"$SECRET"""", type = "NOTE"),
                share(note, 2, d1, secretary = true),
                copy = ana,
            )
        assertThat(answer.json().results()).containsExactly("APPLIED" to null, "APPLIED" to null)
        assertThat(recipientRows(note)).isEqualTo(1)
        assertThat(sharedTo(b, d1)).containsExactly(note.toString())
        assertThat(
            members(
                b
                    .list(d3, ana)
                    .json()
                    .mine()
                    .getValue(note.toString())["audience"],
            ),
        ).containsExactly(d1.id)
        val audits = Audit.entries(tenant.id).filter { it.action == "book.annotation.shared" && it.objectId == note.toString() }
        assertThat(audits).hasSize(1)
        assertThat(audits.single().canonical).contains("added", d1.id.toString()).doesNotContain(SECRET)
        assertThat(told(b.meeting)[d1.id].orEmpty()).hasSize(1)
        assertThat(told(b.meeting)[secretary.id].orEmpty()).hasSize(1)
    }

    @Test
    fun `shared with the secretary, the secretaries in office see it, one appointed later too, one removed not`() {
        val b = Brc5()
        val ana = copyOf(d3, b.meeting)
        val note = UUID.randomUUID()
        b.ops(d3, create(note, ana, b.firstPage(ana, d3, b.item5), NOTE_SHAPE + ""","text":"$SECRET"""", type = "NOTE"))
        assertThat(b.ops(d3, share(note, 2, secretary = true)).json().results()).containsExactly("APPLIED" to null)

        listOf(secretary, secretary2).forEach { assertThat(sharedTo(b, it)).describedAs("${it.id}").containsExactly(note.toString()) }
        listOf(d1, chair).forEach { assertThat(sharedTo(b, it)).isEmpty() }
        assertThat(told(b.meeting).mapValues { it.value.size })
            .containsExactlyInAnyOrderEntriesOf(mapOf(secretary.id to 1, secretary2.id to 1))
        assertThat(b.recipients(d3).json()["secretary"].asBoolean()).isTrue()

        // A secretary appointed later sees it in their copy; nobody is told again.
        val later = person(clearance = 1)
        asUser(admin) { members.add(brc, MemberInput(userId = later.id, role = ForumRole.SECRETARY)) }
        b.rebuild()
        assertThat(sharedTo(b, later)).containsExactly(note.toString())
        // One whose term ended yesterday does not, whatever copy they still have.
        val removed = copyOf(secretary2, b.meeting)
        owner(
            "update forum_member set starts_on = current_date - 30, term_ends_on = current_date - 1 where forum_id = ? and user_id = ?",
            brc,
            secretary2.id,
        )
        invalidation.invalidate(ROSTER_CACHE, tenant.id, brc.toString())
        val answer = b.list(secretary2, removed)
        assertThat(answer.response.status).isIn(200, 404)
        assertThat(answer.response.contentAsString).doesNotContain(note.toString(), SECRET)
        assertThat(told(b.meeting).values.flatten()).hasSize(2)
    }

    @Test
    fun `recusal both ways - a declaration by the recipient or by the author ends it at the next read, and withdrawn it returns`() {
        val b = Brc5()
        val ana = copyOf(d3, b.meeting)
        val note = UUID.randomUUID()
        b.ops(d3, create(note, ana, b.firstPage(ana, d3, b.item5), NOTE_SHAPE + ""","text":"$SECRET"""", type = "NOTE"))
        assertThat(b.ops(d3, share(note, 2, d1, director, secretary = true)).json().results()).containsExactly("APPLIED" to null)
        listOf(d1, director, secretary).forEach { assertThat(sharedTo(b, it)).containsExactly(note.toString()) }

        // Ben declares on the item: his copy holding it is no longer his to read, and his next one has no trace of it.
        val benFirst = copyOf(d1, b.meeting)
        declare(d1, b.meeting, b.item5)
        assertThat(b.list(d1, benFirst)).hasStatus(HttpStatus.NOT_FOUND)
        b.rebuild()
        val benNext = b.list(d1, copyOf(d1, b.meeting))
        assertThat(benNext).hasStatusOk()
        assertThat(benNext.response.contentAsString).doesNotContain(note.toString(), SECRET)
        assertThat(sharedTo(b, director)).containsExactly(note.toString())

        // Ana declares on the item: at the next read nobody sees her note, though their copies did not change.
        val declared = declare(d3, b.meeting, b.item5)
        listOf(director, secretary, secretary2).forEach { person ->
            val list = b.list(person, copyOf(person, b.meeting))
            assertThat(list).hasStatusOk()
            assertThat(list.response.contentAsString).describedAs("${person.id}").doesNotContain(note.toString(), SECRET)
        }

        // Withdrawn: it returns to those who may see it.
        asUser(d3.account) { declarations.withdraw(b.meeting.id, declared.id, declared.version, "Entered in error") }
        assertThat(sharedTo(b, director)).containsExactly(note.toString())
        assertThat(b.list(d1, copyOf(d1, b.meeting)).response.contentAsString).doesNotContain(note.toString())
    }

    @Test
    fun `any reader of the meeting may be named, whether they see the item or not, and only those who see it ever get the note`() {
        val b = Brc5()
        val ana = copyOf(d3, b.meeting)
        val onItem5 = UUID.randomUUID()
        val onItem6 = UUID.randomUUID()
        val onContents = UUID.randomUUID()
        b.ops(
            d3,
            create(onItem5, ana, b.firstPage(ana, d3, b.item5), NOTE_SHAPE + ""","text":"$SECRET"""", type = "NOTE"),
            create(onItem6, ana, b.firstPage(ana, d3, b.item6), NOTE_SHAPE, type = "NOTE"),
            create(onContents, ana, CONTENTS_PAGE, NOTE_SHAPE, type = "NOTE"),
        )
        val many = List(51) { "\"${UUID.randomUUID()}\"" }.joinToString(",")
        val answered =
            b.ops(
                d3,
                // The item attendee reads the meeting but not item 5: named all the same, so the answer tells the author
                // nothing about who is recused or restricted (PR #409 security review M1). An outsider does not read it;
                // nor may the author be named.
                share(onItem5, 2, presenter),
                share(onItem5, 3, outsider),
                share(onItem5, 3, d3),
                op(UUID.randomUUID(), onItem5, "SHARE", 3, ""","audience":{"members":[$many]}"""),
                op(UUID.randomUUID(), onItem5, "SHARE", 3, ""","audience":{"members":[],"secretary":true},"text":"x""""),
                op(UUID.randomUUID(), onItem5, "SHARE", 3),
                share(onContents, 2, d1),
                share(onContents, 2),
            )
        assertThat(answered.json().results()).containsExactly(
            "APPLIED" to null,
            "REJECTED" to "NOT_A_READER",
            "REJECTED" to "NOT_A_READER",
            "REJECTED" to "BODY",
            "REJECTED" to "BODY",
            "REJECTED" to "BODY",
            "REJECTED" to "NOT_SHAREABLE",
            "REJECTED" to "NOT_SHAREABLE",
        )
        // Named, but they do not see item 5: never given it, never told.
        assertThat(recipientRows(onItem5)).isEqualTo(1)
        assertThat(sharedTo(b, presenter)).isEmpty()
        assertThat(told(b.meeting)[presenter.id].orEmpty()).isEmpty()
        // The attendee is given the note on their own item.
        assertThat(b.ops(d3, share(onItem6, 2, presenter), share(onItem5, 4, d1)).json().results())
            .containsExactly("APPLIED" to null, "APPLIED" to null)
        assertThat(sharedTo(b, presenter)).containsExactly(onItem6.toString())

        // The recipients a member is offered: the committee's (members and officers) by name, and the secretary; no guest
        // and no item attendee (review M3). An officer is offered every reader. 404 to anyone who does not read it.
        val recipients = b.recipients(d3)
        assertThat(recipients).hasStatusOk()
        val names = recipients.json()["members"].list().associate { it["userId"].asString() to it["name"].asString() }
        assertThat(names).containsEntry(d1.id.toString(), d1.account.displayName)
        assertThat(names).containsKeys(secretary.id.toString())
        assertThat(names.keys).doesNotContain(presenter.id.toString(), d3.id.toString(), outsider.id.toString(), auditor.id.toString())
        assertThat(recipients.json()["secretary"].asBoolean()).isTrue()
        val offered =
            b
                .recipients(secretary)
                .json()["members"]
                .list()
                .map { it["userId"].asString() }
        assertThat(offered).contains(presenter.id.toString(), d1.id.toString(), d3.id.toString()).doesNotContain(secretary.id.toString())

        nobodyElse(b, ana, onItem5)
    }

    /**
     * Nobody else reaches [onItem5], shared with d1: the secretary's preview of Ana's [ana] and its list, the item's other
     * readers, d1 by operation or feed, a manager, an administrator, an outsider and another tenant.
     */
    private fun nobodyElse(
        b: Brc5,
        ana: BookCopyRecord,
        onItem5: UUID,
    ) {
        assertThat(read("${b.base}/copies/${ana.id}", secretary.session).response.contentAsString).doesNotContain(SECRET)
        assertThat(b.list(secretary, ana)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(sharedTo(b, d2)).isEmpty()
        assertThat(b.ops(d1, op(UUID.randomUUID(), onItem5, "UPDATE", 9, ""","text":"x"""")).json().results())
            .containsExactly("REJECTED" to "UNKNOWN_ANNOTATION")
        assertThat(b.feed(d1).response.contentAsString).doesNotContain(onItem5.toString())
        val manager = person(clearance = 1)
        asUser(admin) { access.grantCustom(manager.id, "Committee administration", setOf(Permission.FORUMS_MANAGE)) }
        val administrator = person(clearance = 1)
        asUser(admin) {
            access.grantCustom(administrator.id, "Administration", setOf(Permission.IDENTITY_USERS_MANAGE, Permission.AUDIT_READ))
        }
        listOf(auditor, manager, administrator, outsider).forEach { person ->
            listOf(b.recipients(person), b.list(person, ana), b.feed(person)).forEach {
                assertThat(it).describedAs("${it.mvcResult.request.requestURI} to ${person.id}").hasStatus(HttpStatus.NOT_FOUND)
                assertThat(it.response.contentAsString).doesNotContain(SECRET, d1.account.displayName)
            }
        }
        anotherTenant(b)
    }

    /** Ben and the director told once each, in the app and by email: the author, the committee and the date only. */
    private fun toldOnce(b: Brc5) {
        val told = told(b.meeting)
        assertThat(told.mapValues { it.value.size }).containsExactlyInAnyOrderEntriesOf(mapOf(d1.id to 1, director.id to 1))
        assertThat(told.values.flatten()).allSatisfy {
            assertThat(it).contains(d3.account.displayName, "\"committee\"", "\"date\"").doesNotContain(SECRET, "Credit", "page")
        }
        val mails = outbox.all(tenant).filter { it.template == "BOOK_NOTES_SHARED" }
        assertThat(mails.map { it.to }).containsExactlyInAnyOrder(d1.account.email, director.account.email)
        assertThat(mails).allSatisfy {
            assertThat(it.params["link"]).endsWith("/meetings/${b.meeting.id}?copy=mine&panel=notes")
            assertThat(it.params.values.joinToString()).contains(d3.account.displayName).doesNotContain(SECRET, "Credit")
        }
    }

    /** Someone of another tenant, on their own host: 404 on [b]'s recipients and lists. */
    private fun anotherTenant(b: Brc5) {
        val bTenant = registry.aTestTenant(transactions, settings, "annotationshare", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, bTenant, password)
        val session = mvc.signIn(bTenant, intruder.email, password)
        listOf("${b.base}/annotations/recipients", "${b.base}/annotations?copy=${copyOf(d1, b.meeting).id}").forEach { uri ->
            val answer =
                mvc
                    .get()
                    .uri(uri)
                    .with(onHost(bTenant.slug))
                    .cookie(session)
                    .exchange()
            assertThat(answer).describedAs(uri).hasStatus(HttpStatus.NOT_FOUND)
            assertThat(answer.response.contentAsString).doesNotContain(SECRET, d1.account.displayName)
        }
    }

    @Test
    fun `the list answers within twice its budget with 400 own annotations and 100 shared, in no more statements than at volume`() {
        val b = Brc5()
        val ben = copyOf(d1, b.meeting)
        val ana = copyOf(d3, b.meeting)
        b.fillOwn(d1, ben, b.firstPage(ben, d1, b.item5), OWN)
        b.fillShared(d3, ana, b.firstPage(ana, d3, b.item5), d1, SHARED)
        val listed = b.list(d1, ben).json()
        assertThat(listed["mine"].list()).hasSize(OWN)
        assertThat(listed["shared"].list()).hasSize(SHARED)

        // The rows committed: their statistics and visibility maps set, so the planner and autovacuum do not move under the timing.
        TestDatabase.settle("book_annotation", "book_annotation_recipient", "book_annotation_op", "book_annotation_log")
        val (_, statements) = sqlRecorder.record { assertThat(b.list(d1, ben)).hasStatusOk() }
        val list = Latency.p95(WARM_UP, RUNS) { assertThat(b.list(d1, ben)).hasStatusOk() }
        println("AnnotationShareIT budget: list of $OWN own and $SHARED shared p95 $list ms (${statements.size} statements)")
        // Design §5: 150 ms at 2,000 own and 500 shared. The normal suite holds a fifth of that volume to twice the budget
        // (TESTING_STRATEGY §7, testsupport/Latency); the volume itself is AnnotationVolumeIT's, nightly. The statements do
        // not grow with the notes, so their bound is the volume's.
        assertThat(list).isLessThan(2 * LIST_BUDGET_MS)
        assertThat(statements).describedAs("statements of the list").hasSizeLessThanOrEqualTo(MAX_STATEMENTS)
    }

    /** The members of an answered audience. */
    private fun members(audience: JsonNode): List<UUID> = audience["members"].list().map { UUID.fromString(it.asString()) }

    /** The ids of the notes shared with [person] in their latest copy of [b]'s meeting. */
    private fun sharedTo(
        b: Brc5,
        person: Person,
    ): Set<String> {
        val list = b.list(person, copyOf(person, b.meeting))
        assertThat(list).describedAs("${person.id}'s list").hasStatusOk()
        return list.json().shared().keys
    }

    /** The in-app shared-notes notices about [meeting], by user: their parameters as text. */
    private fun told(meeting: MeetingRow): Map<UUID, List<String>> =
        AppRoleJdbc
            .inTransaction(tenant.id) { c ->
                c.query(
                    "select user_id, params::text from notification_item where kind = 'MEETING_BOOK_NOTES_SHARED' and link = ? " +
                        "order by created_at",
                    "/meetings/${meeting.id}?copy=mine&panel=notes",
                ) { it.getObject(1, UUID::class.java) to it.getString(2) }
            }.groupBy({ it.first }, { it.second })

    private fun recipientRows(annotationId: UUID): Int =
        transactions.inTenant(tenant.id) {
            tenantDsl.current().fetchCount(BOOK_ANNOTATION_RECIPIENT, BOOK_ANNOTATION_RECIPIENT.ANNOTATION_ID.eq(annotationId))
        }

    /** Runs [sql] as the schema owner in the tenant, committed (a seat's term ended, which the app does not allow today). */
    private fun owner(
        sql: String,
        vararg values: Any,
    ) = OwnerJdbc.connect { c ->
        c.autoCommit = false
        c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
            it.setString(1, tenant.id.value.toString())
            it.execute()
        }
        c.prepareStatement(sql).use { statement ->
            values.forEachIndexed { i, value -> statement.setObject(i + 1, value) }
            statement.executeUpdate()
        }
        c.commit()
    }

    private companion object {
        /** A fifth of the design volume (2,000 own and 500 shared, AnnotationVolumeIT nightly). */
        const val OWN = 400
        const val SHARED = 100
        const val WARM_UP = 3
        const val RUNS = 20
        const val LIST_BUDGET_MS = 150L

        /** The forum module's roster cache (ForumMemberStore), evicted after a seat is changed underneath it. */
        const val ROSTER_CACHE = "forum.roster"

        /** Measured: the own list's 22 (AnnotationApiIT), the shared notes, the authors' views (the paper rule's) and their names. */
        const val MAX_STATEMENTS = 28
    }
}
