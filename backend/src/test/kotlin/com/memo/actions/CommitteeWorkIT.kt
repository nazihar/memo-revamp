package com.memo.actions

import com.memo.actions.internal.ActionStatus
import com.memo.actions.internal.CommitteeWork
import com.memo.actions.internal.CommitteeWorkCounts
import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.forum.ForumRole
import com.memo.forum.SubmissionPurpose
import com.memo.forum.internal.MemberInput
import com.memo.identity.UserAccount
import com.memo.meeting.internal.AgendaOrigin
import com.memo.meeting.internal.ItemInput
import com.memo.meeting.internal.ItemKind
import com.memo.memo.MemoSeeding
import com.memo.org.OrgDirectory
import com.memo.org.internal.Assignments
import com.memo.org.internal.Period
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import java.util.UUID

/**
 * My committee work (redesign E11 T2, design §3.2, decision 6, threat model "committee-work counts"): the committees where
 * the caller holds a SECRETARY seat today, by their own seat or a position's, with the next meeting and eight counts, each
 * by its page's rule. One item of each kind is seeded on the Board Risk Committee, next to items that must not count (an
 * answered suggestion, a returned draft, an accepted paper, a paper above the secretary's clearance, an action the
 * secretary owns and so may not verify). A chair, a member, a `forum.read` reader, a `forums.manage` holder without a seat,
 * a former secretary and another tenant's user get nothing. The service runs in at most ten statements.
 */
class CommitteeWorkIT : ActionFixture() {
    override fun label() = "comwork"

    @Autowired lateinit var work: CommitteeWork

    @Autowired lateinit var memoSeeding: MemoSeeding

    @Autowired lateinit var assignments: Assignments

    @Autowired lateinit var org: OrgDirectory

    @Autowired lateinit var sql: SqlRecorder

    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var policy: Policy

    private fun committees(account: UserAccount) = asUser(account) { work.mine() }.committees

    /** Runs [sql] as the schema owner in the tenant (planting rows a flow would take many steps to reach), committed. */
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

    private fun submission(
        status: String,
        subjectType: String,
        subjectId: UUID,
    ) = owner(
        """
        insert into forum_submission (id, tenant_id, forum_id, subject_type, subject_id, instance_id, purpose, status, submitted_by,
                                      submitted_at)
        values (?, ?, ?, ?, ?, ?, 'DECISION', ?, ?, now())
        """,
        UUID.randomUUID(),
        tenant.id.value,
        brc,
        subjectType,
        subjectId,
        UUID.randomUUID(),
        status,
        admin.id.value,
    )

    /** Minutes of a held meeting of the BRC in [state] (a meeting id of their own: the count reads the minutes only). */
    private fun minutes(state: String): UUID {
        val meeting = UUID.randomUUID()
        owner(
            """
            insert into minutes (tenant_id, meeting_id, forum_id, policy, state, file_id, held_at, created_at)
            values (?, ?, ?, '{}'::jsonb, ?, ?, now() - interval '1 day', now() - interval '1 day')
            """,
            tenant.id.value,
            meeting,
            brc,
            state,
            UUID.randomUUID(),
        )
        return meeting
    }

    private fun event(
        meeting: UUID,
        kind: String,
        minutesAgo: Int,
    ) = owner(
        "insert into minutes_event (id, tenant_id, meeting_id, kind, at) values (?, ?, ?, ?, now() - make_interval(mins => ?))",
        UUID.randomUUID(),
        tenant.id.value,
        meeting,
        kind,
        minutesAgo,
    )

    private fun suggestion(
        meeting: UUID,
        answered: Boolean,
    ) = owner(
        if (answered) {
            """
            insert into minutes_comment (id, tenant_id, meeting_id, user_id, kind, text, at, response, responded_by, responded_at)
            values (?, ?, ?, ?, 'SUGGESTION', 'Say "noted"', now(), 'ADOPTED', ?, now())
            """
        } else {
            "insert into minutes_comment (id, tenant_id, meeting_id, user_id, kind, text, at) values (?, ?, ?, ?, 'SUGGESTION', 'Add the date', now())"
        },
        *listOfNotNull(UUID.randomUUID(), tenant.id.value, meeting, director.id.value, secretary.id.value.takeIf { answered })
            .toTypedArray(),
    )

    /** One of each kind of work on the BRC, beside items that must not count; the next meeting's id. */
    private fun seeded(): UUID {
        // Actions, on a running meeting: a draft; a done action the secretary may verify; one they own (not theirs to verify).
        val running = deciding()
        raise(running.meeting.id, running.credit)
        val toVerify = issued(owner = person(director2), deciding = running)
        asUser(director2) { closure.done(toVerify.id, row(toVerify.id).version, "Reported", emptyList()) }
        val own = issued(owner = person(secretary), deciding = running, item = running.appetite)
        asUser(secretary) { closure.done(own.id, row(own.id).version, "Reported", emptyList()) }
        assertThat(listOf(row(toVerify.id).status, row(own.id).status)).containsOnly(ActionStatus.DONE_PENDING)

        // The next meeting: an agenda still a draft, a late item waiting for the chair, an invitation that failed.
        val next = scheduled(today.plusDays(20))
        val late =
            asUser(secretary) {
                agendaStart.start(next.id, AgendaOrigin.TEMPLATE, null)
                val section =
                    drafts
                        .draft(next.id)
                        .sections
                        .first()
                        .id
                agendaItems.add(
                    next.id,
                    drafts.draft(next.id).version,
                    ItemInput(ItemKind.ITEM, sectionId = section, title = "Late paper", purpose = SubmissionPurpose.DECISION, minutes = 10),
                )
            }
        owner("update meeting_item set late = 'AWAITING_CHAIR' where id = ?", late)
        reconcile(next.id)
        val mail = checkNotNull(invitees(next.id).getValue(director.id.value).lastOutboxId)
        owner("update notification_mail_outbox set status = 'FAILED' where id = ?", mail)
        // A later meeting's work is not the next meeting's.
        scheduled(today.plusDays(40))

        // Papers: one waiting for triage; one above the secretary's clearance; one already accepted.
        val top = levels().size - 1
        val low = asUser(admin) { memoSeeding.draft("Facility renewal", 0) }
        val high = asUser(admin) { memoSeeding.draft("Restructuring", 0) }
        // Classified above everyone here but the top: set as the owner, since no one here may create it so.
        owner("update memo set classification_id = ?, classification_rank = ? where id = ?", levels()[top].id, top, high)
        submission("QUEUED", "memo", low)
        submission("QUEUED", "memo", high)
        submission("ACCEPTED", "memo", low)

        // Minutes: a suggestion to answer (and one answered); a draft the reviewer agreed; a draft the reviewer returned.
        val circulated = minutes("CIRCULATED")
        suggestion(circulated, answered = false)
        suggestion(circulated, answered = true)
        val agreed = minutes("DRAFT")
        event(agreed, "SENT_FOR_REVIEW", 3)
        event(agreed, "AGREED", 2)
        val returned = minutes("DRAFT")
        event(returned, "SENT_FOR_REVIEW", 3)
        event(returned, "AGREED", 2)
        event(returned, "RETURNED_TO_DRAFT", 1)
        return next.id
    }

    @Test
    fun `the secretary sees the committee with its next meeting and each count as its pages show it`() {
        val next = seeded()
        assertThat(asUser(secretary) { policy.clearanceRank() }).isLessThan(levels().size - 1)

        val mine = committees(secretary).single()
        assertThat(mine.forum.id).isEqualTo(brc)
        assertThat(mine.forum.code).isEqualTo("BRC")
        assertThat(mine.nextMeeting?.id).isEqualTo(next)
        assertThat(mine.nextMeeting?.timeZone).isEqualTo("Asia/Dhaka")
        assertThat(mine.counts).isEqualTo(CommitteeWorkCounts(1, 1, 1, 1, 1, 1, 1, 1))

        // Publishing the agenda as it stands clears that line; a change after it brings it back.
        asUser(chair) { chairing.agree(next, drafts.draft(next).version, false, null) }
        asUser(secretary) { publisher.publish(next, drafts.draft(next).version, null, true) }
        assertThat(committees(secretary).single().counts.unpublishedAgenda).isZero()
        owner("update meeting_agenda set dirty = true where meeting_id = ?", next)
        assertThat(committees(secretary).single().counts.unpublishedAgenda).isEqualTo(1)
    }

    @Test
    fun `a chair, a member, a reader, a manager without a seat and a former secretary get no committee`() {
        seeded()
        val manager = accounts.anActiveUser(transactions, tenant, aPassword())
        asUser(admin) { access.grantCustom(manager.id.value, "Committee managers", setOf(Permission.FORUMS_MANAGE)) }
        val former = accounts.anActiveUser(transactions, tenant, aPassword())
        val seat = seat(former, ForumRole.SECRETARY)
        owner("update forum_member set starts_on = current_date - 30, term_ends_on = current_date - 1 where id = ?", seat.id)

        listOf(chair, director, reader, manager, former, admin).forEach { assertThat(committees(it)).isEmpty() }
        assertThat(committees(secretary)).hasSize(1)
    }

    @Test
    fun `a secretary seat held by a position goes with the position to its new holder`() {
        asUser(admin) { members.add(brc, MemberInput(positionId = headOfTreasury, role = ForumRole.SECRETARY)) }
        assertThat(committees(treasurer).map { it.forum.id }).containsExactly(brc)

        val successor = accounts.anActiveUser(transactions, tenant, aPassword())
        val today = asUser(admin) { org.today() }
        asUser(admin) {
            val current = assignments.get(UUID.nameUUIDFromBytes("assignment:$headOfTreasury".toByteArray()))
            assignments.changeDates(current.id, current.version, Period(current.period.from, today))
            assignments.assign(headOfTreasury, successor.id.value, Period(today, null))
        }
        assertThat(committees(successor).map { it.forum.id }).containsExactly(brc)
        assertThat(committees(treasurer)).isEmpty()
    }

    @Test
    fun `the work is read in at most ten statements`() {
        seeded()
        committees(secretary)
        val (_, statements) = sql.record { committees(secretary) }
        println("CommitteeWorkIT statements (${statements.size}):\n${statements.joinToString("\n") { it.take(200) }}")
        assertThat(statements.size).isLessThanOrEqualTo(MAX_STATEMENTS)
    }

    @Test
    fun `over HTTP it is not stored, and another tenant's secretary sees only their own committees`() {
        seeded()
        val password = aPassword()
        val clerk = accounts.anActiveUser(transactions, tenant, password)
        seat(clerk, ForumRole.SECRETARY)
        val read =
            mvc
                .get()
                .uri("/api/v1/me/committee-work")
                .with(onHost(tenant.slug))
                .cookie(mvc.signIn(tenant, clerk.email, password))
                .exchange()
        assertThat(read).hasStatusOk()
        assertThat(read.response.getHeader("Cache-Control")).contains("no-store")
        assertThat(read.response.contentAsString).contains("\"code\":\"BRC\"", "\"triage\":1", "\"minutesToCirculate\":1")

        val other = registry.aTestTenant(transactions, settings, "comworkb", mfaRequired = false)
        val otherPassword = aPassword()
        val outsider = accounts.anActiveUser(transactions, other, otherPassword)
        val theirs =
            mvc
                .get()
                .uri("/api/v1/me/committee-work")
                .with(onHost(other.slug))
                .cookie(mvc.signIn(other, outsider.email, otherPassword))
                .exchange()
        assertThat(theirs).hasStatusOk()
        assertThat(theirs.response.contentAsString).isEqualTo("""{"committees":[]}""")
        assertThat(
            mvc
                .get()
                .uri("/api/v1/me/committee-work")
                .with(onHost(tenant.slug))
                .exchange(),
        ).hasStatus(HttpStatus.UNAUTHORIZED)
    }

    private companion object {
        const val MAX_STATEMENTS = 10
    }
}
