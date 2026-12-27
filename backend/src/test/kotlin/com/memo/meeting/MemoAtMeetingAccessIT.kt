package com.memo.meeting

import com.memo.authz.internal.GrantAdmin
import com.memo.common.authz.Permission
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEETING_ITEM_MEMO_PERSON
import com.memo.meeting.internal.DeclarationExclusions
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.PaperViewers
import com.memo.memo.MemoAtMeetings
import com.memo.memo.internal.rendition.MemoRenditionPurpose
import com.memo.memo.internal.rendition.MemoRenditionStore
import com.memo.memo.internal.rendition.MemoRenditions
import com.memo.memo.internal.rendition.RecordBuilder
import com.memo.testsupport.Person
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.jooq.Condition
import org.jooq.impl.DSL
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.time.OffsetDateTime
import java.util.UUID
import kotlin.random.Random
import com.memo.jooq.tables.references.MEMO_ as MEMO

/**
 * What may not slip through when a memo is on the agenda of a meeting without a committee (ADR-0086, threat model §2): a level
 * raised since, a memo's final record, a title that is the memo's subject, an answer already given, a share taken back, a unit
 * grant taken back, and an organiser who may not read the memo themselves.
 */
class MemoAtMeetingAccessIT : MemoOnAgendaFixture() {
    @Autowired lateinit var grants: GrantAdmin

    @Autowired lateinit var renditions: MemoRenditions

    @Autowired lateinit var renditionStore: MemoRenditionStore

    @Autowired lateinit var builder: RecordBuilder

    @Autowired lateinit var paperViewers: PaperViewers

    @Autowired lateinit var meetingStore: MeetingStore

    @Autowired lateinit var memoRule: ItemMemoRule

    @Autowired lateinit var memos: MemoAtMeetings

    @Autowired lateinit var tenantDsl: TenantDsl

    @BeforeEach
    fun recordsByHand() {
        renditions.jobs = false
    }

    @AfterEach
    fun recordJobsBack() {
        renditions.jobs = true
    }

    private fun waiting(meeting: UUID): List<String> = ids(draft(meeting).memoItem()["memo"]["organiser"]["waiting"])

    /** The memo's attachment, a PDF as it is: it opens at once. */
    private fun plan(meeting: UUID): String =
        draft(meeting)
            .memoItem()["papers"]
            .list()
            .single { it["source"].asString() == "MEMO_ATTACHMENT" }["id"]
            .asString()

    private fun unshare(
        memo: String,
        person: Person,
    ) {
        val share =
            read("/api/v1/memos/$memo/shares", author.session).ok().list().single { it["person"]["id"].asString() == person.id.toString() }
        call(HttpMethod.DELETE, "/api/v1/memos/$memo/shares/${share["id"].asString()}", author).let {
            assertThat(it).hasStatus(HttpStatus.NO_CONTENT)
        }
    }

    @Test
    fun `an attachment raised above someone's level closes at once, in what was sent before too`() {
        val low = person(clearance = 0)
        val memo = memo(organiser, invited, low)
        val meeting = open(people = listOf(invited, low))
        take(memo, meeting).ok()
        sendChanges(meeting).ok()
        val paper = plan(meeting)
        assertThat(paperOf(meeting, paper, low)).hasStatusOk()

        returned(memo)
        val attachment = read("/api/v1/memos/$memo/attachments", author.session).ok()[0]
        mvc
            .sendJson(
                HttpMethod.PATCH,
                tenant,
                "/api/v1/memos/$memo/attachments/${attachment["id"].asString()}",
                author.session,
                """{"classificationId":"${levels()[1].id}"}""",
                mapOf("If-Match" to "\"${attachment["version"].asLong()}\""),
            ).ok()
        assertThat(paperOf(meeting, paper, low)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(agenda(meeting, low).memoItem()["papers"].list().map { it["id"].asString() }).doesNotContain(paper)
        assertThat(paperOf(meeting, paper, invited)).hasStatusOk()
    }

    @Test
    fun `an approved memo comes with its document, never with its final record`() {
        val memo = memo(organiser)
        val task = get(memo, approver.session).json()["myTask"]["id"].asString()
        post("/api/v1/tasks/$task/approve", approver.session, """{"remark":"CANARY-REMARK"}""").ok()
        val record = transactions.inTenant(tenant.id) { renditionStore.of(UUID.fromString(memo)) }.single()
        TenantContext.call(tenant.id) { ActorContext.asSystem(MemoRenditionPurpose.JOB) { builder.build(record.id) } }
        val built = checkNotNull(transactions.inTenant(tenant.id) { renditionStore.get(record.id) }?.fileId)

        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        val item = draft(meeting).memoItem()
        assertThat(item["papers"].list().map { it["source"].asString() }).containsExactly("MEMO_DOCUMENT", "MEMO_ATTACHMENT")
        assertThat(item["papers"].list().map { it["fileId"].asString() }).doesNotContain(built.toString())
        val id = item["id"].asString()
        assertThat(changeAgenda(meeting, "items/$id/papers", mapOf("fileId" to "$built")).errors()).containsExactly("fileId:unknown")
    }

    @Test
    fun `kept as a plain item, the memo's subject does not become a title for someone who may not read it`() {
        val memo = memo(organiser)
        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        sendChanges(meeting).ok()
        val item = draft(meeting).memoItem()["id"].asString()
        post("/api/v1/memos/$memo/withdraw", author.session, """{"reason":"Not now","remark":"Not now"}""").ok()
        assertThat(itemMemo(meeting, item, "keep").reason()).isEqualTo("TITLE_IS_THE_MEMOS")
        changeAgenda(meeting, "items/$item", mapOf("title" to "The lease"), HttpMethod.PATCH).ok()
        itemMemo(meeting, item, "keep").ok()
        sendChanges(meeting).ok()
        assertThat(agenda(meeting, invited).items().single { it["id"].asString() == item }["title"].asString()).isEqualTo("The lease")
    }

    @Test
    fun `taken off and put back, a refusal stands and nobody is asked or reminded again`() {
        val memo = memo(organiser)
        val meeting = open()
        take(memo, meeting).ok()
        val first = draft(meeting).memoItem()["id"].asString()
        reply(memo, first, false, listOf(second)).ok()
        itemMemo(meeting, first, "remind").ok()
        val asked = kindsOf(author).count { it == "MEMO_MEETING_ASKED" }

        changeAgenda(meeting, "items/$first/remove", emptyMap()).ok()
        take(memo, meeting).ok()
        val again = draft(meeting).memoItem()
        assertThat(again["id"].asString()).isNotEqualTo(first)
        assertThat(ids(again["memo"]["organiser"]["waiting"])).containsExactly(invited.id.toString())
        assertThat(kindsOf(author).count { it == "MEMO_MEETING_ASKED" }).isEqualTo(asked)
        assertThat(itemMemo(meeting, again["id"].asString(), "remind").reason()).isEqualTo("REMINDED")
        sendChanges(meeting).ok()
        assertThat(agenda(meeting, second).memoItem()["memo"]["state"].asString()).isEqualTo("REFUSED")
    }

    @Test
    fun `someone whose share was taken back is asked for, not let in, when the author changes something else`() {
        val memo = memo(invited)
        val mine = open(by = author, people = listOf(invited))
        take(memo, mine, by = author).ok()
        changeAgenda(mine, "publish", mapOf("note" to "Changed", "notify" to true), by = author).ok()
        unshare(memo, invited)
        assertThat(agenda(mine, invited).memoItem()["access"].asString()).isEqualTo("HIDDEN")

        call(HttpMethod.POST, "/api/v1/meetings/$mine/guests", author, """{"userId":"${second.id}"}""").ok()
        val people = draft(mine, author).memoItem()["memo"]["organiser"]
        assertThat(ids(people["waiting"])).containsExactly(invited.id.toString())
        assertThat(agenda(mine, invited).memoItem()["access"].asString()).isEqualTo("HIDDEN")
        assertThat(agenda(mine, second).memoItem()["access"].asString()).isEqualTo("FULL")
    }

    @Test
    fun `whoever reads a memo by a unit grant reads it at the meeting for as long as they hold the grant`() {
        grant(organiser, Permission.MEMO_READ_UNIT)
        val memo = memo()
        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        assertThat(waiting(meeting)).containsExactly(invited.id.toString())
        val paper = plan(meeting)
        sendChanges(meeting).ok()
        assertThat(paperOf(meeting, paper, organiser)).hasStatusOk()

        asUser(admin) { grants.grantsOf(organiser.id).forEach { grants.revoke(it.id) } }
        assertThat(paperOf(meeting, paper, organiser)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(agenda(meeting, organiser).memoItem()["access"].asString()).isEqualTo("HIDDEN")
    }

    @Test
    fun `an organiser the meeting was passed to learns nothing of a memo they may not read`() {
        val memo = memo(organiser)
        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        sendChanges(meeting).ok()
        val item = draft(meeting).memoItem()["id"].asString()
        handOver(meeting, invited).ok()

        assertThat(itemMemo(meeting, item, "remind", by = invited, version = 0).reason()).isEqualTo("MEMO_CLOSED")
        assertThat(itemMemo(meeting, item, "tell", by = invited, version = 0).reason()).isEqualTo("MEMO_CLOSED")
        val guest = read("/api/v1/meetings/$meeting/guests/${second.id}/memos", invited.session).ok()
        assertThat(guest["count"].asInt()).isEqualTo(1)
        assertThat(ids(guest["authors"])).isEmpty()
    }

    /** The rule of a memo at a meeting, switched off. */
    private class NoMemoRule(
        memos: MemoAtMeetings,
    ) : ItemMemoRule(memos) {
        override fun covered(
            viewer: PaperViewer,
            item: ItemColumns,
        ): Condition = DSL.trueCondition()

        override fun closed(
            viewer: PaperViewer,
            item: ItemColumns,
            paper: PaperColumns,
        ): Condition = DSL.falseCondition()
    }

    private class Rollback : RuntimeException()

    /**
     * The memo's part of the rule only ever takes away (test plan §2): whatever the answers, the levels and the memo's state,
     * each person sees at most what the meeting alone would show them, other items and their papers are the same with it as
     * without, and someone nobody let in never sees the memo's item in full. Each run is rolled back.
     */
    @Test
    fun `the memo's rule never shows anyone more than the meeting alone would`() {
        val low = person(clearance = 0)
        val memo = memo(organiser, second)
        val meeting = open(people = listOf(invited, second, low))
        take(memo, meeting).ok()
        val plain = items(meeting).getValue("Prices")
        paper(meeting, plain, "Price list")
        paper(meeting, plain, "Confidential prices", rank = 1)
        val item = UUID.fromString(draft(meeting).memoItem()["id"].asString())
        sendChanges(meeting).ok()
        val people = listOf(organiser, invited, second, low, outsider)
        val with = PaperAccess(tenantDsl, DeclarationExclusions(), memoRule)
        val without = PaperAccess(tenantDsl, DeclarationExclusions(), NoMemoRule(memos))
        val levels = levels().map { it.id }
        repeat(RUNS) { run ->
            val random = Random(SEED + run)
            val answers = people.associateWith { ANSWERS[random.nextInt(ANSWERS.size)] }
            val status = STATUSES[random.nextInt(STATUSES.size)]
            val level = levels[random.nextInt(2)]
            try {
                transactions.inTenant(tenant.id) {
                    val dsl = tenantDsl.current()
                    dsl
                        .update(
                            MEMO,
                        ).set(MEMO.STATUS, status)
                        .set(MEMO.CLASSIFICATION_ID, level)
                        .where(MEMO.ID.eq(UUID.fromString(memo)))
                        .execute()
                    answers.forEach { (person, answer) -> answer?.let { insert(item, person, it) } }
                    val row = checkNotNull(meetingStore.find(meeting))
                    for (person in people) {
                        val case = "run $run, ${people.indexOf(person)}, ${answers[person]}, $status, level ${levels.indexOf(level)}"
                        val viewer = paperViewers.of(row, person.id)
                        val base = without.draft(viewer, meeting)
                        val now = with.draft(viewer, meeting)
                        assertThat(now.lines.keys).describedAs(case).isEqualTo(base.lines.keys)
                        assertThat(now.lines - item).describedAs(case).isEqualTo(base.lines - item)
                        assertThat(base.papers).describedAs(case).containsAll(now.papers)
                        base.lines[item]?.let {
                            assertThat(
                                now.lines.getValue(item).ordinal,
                            ).describedAs(case).isGreaterThanOrEqualTo(it.ordinal)
                        }
                        val reads = person == organiser || person == second || answers[person] == "ALLOWED"
                        if (!reads || level !in viewer.cleared) {
                            assertThat(now.lines[item]).describedAs(case).isNotEqualTo(LineAccess.FULL)
                        }
                    }
                    throw Rollback()
                }
            } catch (_: Rollback) {
                // Each run's changes are rolled back.
            }
        }
    }

    private fun insert(
        item: UUID,
        person: Person,
        answer: String,
    ) {
        val p = MEETING_ITEM_MEMO_PERSON
        val now = OffsetDateTime.now()
        val decided = answer != "ASKED"
        tenantDsl
            .current()
            .insertInto(p)
            .set(p.TENANT_ID, tenant.id.value)
            .set(p.ITEM_ID, item)
            .set(p.USER_ID, person.id)
            .set(p.STATE, answer)
            .set(p.ASKED_BY, organiser.id)
            .set(p.ASKED_AT, now)
            .set(p.DECIDED_BY, author.id.takeIf { decided })
            .set(p.DECIDED_AT, now.takeIf { decided })
            .onConflict(p.TENANT_ID, p.ITEM_ID, p.USER_ID)
            .doUpdate()
            .set(p.STATE, answer)
            .set(p.DECIDED_BY, author.id.takeIf { decided })
            .set(p.DECIDED_AT, now.takeIf { decided })
            .execute()
    }

    private companion object {
        const val RUNS = 60
        const val SEED = 20261227
        val ANSWERS = listOf(null, "ASKED", "ALLOWED", "REFUSED")
        val STATUSES = listOf("IN_REVIEW", "RETURNED", "APPROVED", "WITHDRAWN", "CANCELLED")
    }
}
