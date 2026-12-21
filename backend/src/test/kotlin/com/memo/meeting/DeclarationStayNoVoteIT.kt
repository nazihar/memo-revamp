package com.memo.meeting

import com.memo.common.web.RefusedException
import com.memo.forum.OutcomeKind
import com.memo.meeting.internal.DeclarationRow
import com.memo.meeting.internal.DeclarationRules
import com.memo.meeting.internal.DeclarationRulings
import com.memo.meeting.internal.DeclareInput
import com.memo.meeting.internal.MemberAgendas
import com.memo.meeting.internal.MemberItemResponse
import com.memo.meeting.internal.RulingInput
import com.memo.meeting.internal.quorum.QuorumReads
import com.memo.meeting.internal.rsvp.RsvpAnswer
import com.memo.meeting.internal.rsvp.RsvpInput
import com.memo.minutes.DecisionFixture
import com.memo.minutes.internal.DecisionInput
import com.memo.minutes.internal.Dissent
import com.memo.minutes.internal.VoteMode
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.event.ApplicationEvents
import org.springframework.test.context.event.RecordApplicationEvents
import java.sql.SQLException
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * "Stays but does not vote" (Phase 5 E05 T2; ADR-0076, ADR-0062 and ADR-0064 amended; test plan T2 `DeclarationStayNoVoteIT`)
 * on a running BRC meeting of seven voting members:
 *  - declaring with the intent STAY_NO_VOTE waits for the chair's ruling as AWAITING_RULING, the papers withheld meanwhile;
 *    the chair's ruling STAY_NO_VOTE makes it NOT_VOTING and gives the papers back, audited, told and published;
 *  - a not-voting member present never adds to the item's quorum (`recusedCount` false), their alternate does not stand
 *    in, and the forecast counts them with those who declared;
 *  - a manual decision cannot name them (422 `NOT_VOTING_NAMED`) and its counts leave them out;
 *  - the declarant's own changes and the database guard follow the same state machine.
 */
@RecordApplicationEvents
class DeclarationStayNoVoteIT : DecisionFixture() {
    @Autowired lateinit var rulings: DeclarationRulings

    @Autowired lateinit var recusals: Recusals

    @Autowired lateinit var memberAgendas: MemberAgendas

    @Autowired lateinit var quorumReads: QuorumReads

    @Autowired lateinit var events: ApplicationEvents

    override fun label() = "staynovote"

    @Test
    fun `asking to stay without a vote withholds the papers until the chair rules it, then gives them back`() {
        val d = deciding()
        events.clear()
        val declared =
            asUser(director2) { declarations.declare(d.meeting.id, d.credit, DeclareInput(NATURE, DeclarationIntent.STAY_NO_VOTE)) }
        assertThat(declared.state to declared.intent).isEqualTo(DeclarationState.AWAITING_RULING to DeclarationIntent.STAY_NO_VOTE)
        // Fail-closed: recused until the chair rules, the papers withheld.
        assertThat(line(d.credit).access to line(d.credit).recused).isEqualTo(LineAccess.TITLE to true)
        inTenant {
            assertThat(recusals.isRecused(director2.id.value, d.credit)).isTrue()
            assertThat(recusals.notVoting(d.credit)).isEmpty()
            assertThat(recusals.itemsOf(director2.id.value)).contains(d.credit)
        }
        assertThat(notified(chair, "MEETING_RULING_NEEDED")).isEqualTo(1)

        val ruled = rule(declared, RulingOutcome.STAY_NO_VOTE)
        assertThat(ruled.state to ruled.ruling?.outcome).isEqualTo(DeclarationState.NOT_VOTING to RulingOutcome.STAY_NO_VOTE)
        // Item 5's papers are readable again: NOT_VOTING is not effective for papers.
        assertThat(line(d.credit).access to line(d.credit).recused).isEqualTo(LineAccess.FULL to false)
        assertThat(line(d.credit).myDeclaration?.state).isEqualTo(DeclarationState.NOT_VOTING)
        inTenant {
            assertThat(recusals.isRecused(director2.id.value, d.credit)).isFalse()
            assertThat(recusals.recusedFrom(d.credit)).isEmpty()
            assertThat(recusals.notVoting(d.credit)).containsExactly(director2.id.value)
            assertThat(recusals.notVoting(d.appetite)).isEmpty()
            assertThat(recusals.notVotingOfMeeting(d.meeting.id)).isEqualTo(mapOf(d.credit to setOf(director2.id.value)))
            assertThat(recusals.itemsOf(director2.id.value)).doesNotContain(d.credit)
            assertThat(recusals.declarationsFor(d.meeting.id).single().state).isEqualTo(DeclarationState.NOT_VOTING)
        }
        val audit = Audit.assertAudited(tenant.id, "meeting.declaration.ruled", d.meeting.id.toString(), chair.id.value.toString())
        assertThat(audit.canonical).contains("\"outcome\":\"STAY_NO_VOTE\"", "\"state\":\"NOT_VOTING\"").doesNotContain(NATURE)
        assertThat(
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.long(
                    "select count(*) from notification_item where user_id = ? and kind = 'MEETING_DECLARATION_RULED' " +
                        "and params->>'outcome' = 'STAY_NO_VOTE'",
                    director2.id.value,
                )
            },
        ).isEqualTo(1)
        // DeclarationChanged: recused while waiting; then not recused and not voting.
        assertThat(events.stream(DeclarationChanged::class.java).toList().map { Triple(it.userId, it.recused, it.notVoting) })
            .containsExactly(Triple(director2.id.value, true, false), Triple(director2.id.value, false, true))
        // The chair may change it either way, and may not rule it again.
        val refused = runCatching { rule(ruled, RulingOutcome.STAY_NO_VOTE) }.exceptionOrNull()
        assertThat((refused as RefusedException).reason).isEqualTo("WRONG_STATE")
        assertThat(rule(ruled, RulingOutcome.TAKE_PART).state).isEqualTo(DeclarationState.TAKING_PART)
    }

    @Test
    fun `a member staying without a vote never adds to the item's quorum, and their alternate does not stand in`() {
        val d =
            deciding { m, items ->
                answer(director, m, RsvpInput(RsvpAnswer.APOLOGIES, alternateAttends = true))
                notVoting(m, items.getValue(CREDIT), director2)
                notVoting(m, items.getValue(CREDIT), director)
            }
        // The forecast: both count with those who declared an interest, for item 5 only.
        val forecast = asUser(secretary) { quorumReads.forecast(d.meeting.id) }.items.associateBy { it.itemId }
        assertThat(forecast.getValue(d.credit).declared to forecast.getValue(d.appetite).declared).isEqualTo(2 to 0)

        arrive(d.meeting, listOf(chair, alternate, director2, others[0], others[1], others[2]))
        val whole = asUser(secretary) { attendanceReads.quorum(d.meeting.id, null) }
        assertThat(whole.present).describedAs("the alternate fills the director's seat for the meeting").isEqualTo(6)
        // recusedCount false: director2 present and not voting counts for nothing, and the director's alternate does not
        // stand in for the item.
        val item = asUser(secretary) { attendanceReads.quorum(d.meeting.id, null, d.credit) }
        assertThat(item.present).isEqualTo(4)
        val seats = checkNotNull(item.seats).associateBy { it.holder.userId }
        val silent = seats.getValue(director2.id.value)
        assertThat(Triple(silent.filledBy?.userId, silent.notVoting, silent.recused)).isEqualTo(Triple(director2.id.value, true, false))
        val standIn = seats.getValue(director.id.value)
        assertThat(standIn.filledBy to standIn.byAlternate).isEqualTo(null to false)
        assertThat(asUser(secretary) { attendanceReads.quorum(d.meeting.id, null, d.appetite) }.present).isEqualTo(6)
        inTenant {
            assertThat(
                recusals.notVoting(d.credit),
            ).containsExactlyInAnyOrder(director.id.value, director2.id.value, alternate.id.value)
        }

        // A manual decision: naming director2 dissenting is 422 NOT_VOTING_NAMED; the counts leave both seats out.
        val decision =
            DecisionInput(
                outcome = OutcomeKind.APPROVED,
                text = "It was RESOLVED that the term loan be approved.",
                voteMode = VoteMode.VOTE,
                votesFor = 3,
                votesAgainst = 1,
                votesAbstain = 0,
                dissent = listOf(Dissent(director2.id.value, null)),
            )
        assertThat(rejected { recorder.record(d.meeting.id, d.credit, decision, null) }).containsExactly("NOT_VOTING_NAMED")
        assertThat(rejected { recorder.record(d.meeting.id, d.credit, decision.copy(votesFor = 4, dissent = emptyList()), null) })
            .containsExactly("TOO_MANY_VOTES")
        val recorded = record(d, d.credit, decision.copy(dissent = listOf(Dissent(others[0].id.value, null))))
        assertThat(recorded.entry.tookNoPart).doesNotContain(director2.id.value)
        val snapshot = checkNotNull(transactions.readInTenant(tenant.id) { snapshots.find(checkNotNull(recorded.entry.snapshotId)) })
        assertThat(
            snapshot.inputs.presence
                .single { it.userId == director2.id.value }
                .notVoting,
        ).isTrue()
        assertThat(snapshot.inputs.canonical()).contains("\"notVoting\":true")
        assertThat(snapshot.inputs.sha256()).isEqualTo(snapshot.inputsSha256)
    }

    @Test
    fun `the declarant stops voting while taking part, leaves from not voting, and withdraws it`() {
        val d = deciding()
        val asked = asUser(director2) { declarations.declare(d.meeting.id, d.credit, DeclareInput(NATURE, DeclarationIntent.ASK_CHAIR)) }
        val taking = rule(asked, RulingOutcome.TAKE_PART)
        // Taking part, the declarant narrows it themselves: NOT_VOTING at once, no ruling needed.
        val silent =
            asUser(director2) { declarations.changeIntent(d.meeting.id, taking.id, taking.version, DeclarationIntent.STAY_NO_VOTE) }
        assertThat(silent.state to silent.intent).isEqualTo(DeclarationState.NOT_VOTING to DeclarationIntent.STAY_NO_VOTE)
        assertThat(line(d.credit).access).isEqualTo(LineAccess.FULL)
        // Not voting, asking the chair or asking again to stay is 409 WRONG_STATE; leaving is recused at once.
        listOf(DeclarationIntent.ASK_CHAIR, DeclarationIntent.STAY_NO_VOTE).forEach { intent ->
            val refused = runCatching { asUser(director2) { declarations.changeIntent(d.meeting.id, silent.id, silent.version, intent) } }
            assertThat((refused.exceptionOrNull() as RefusedException).reason).isEqualTo("WRONG_STATE")
        }
        val leaving = asUser(director2) { declarations.changeIntent(d.meeting.id, silent.id, silent.version, DeclarationIntent.LEAVE) }
        assertThat(leaving.state).isEqualTo(DeclarationState.RECUSED)
        assertThat(line(d.credit).access).isEqualTo(LineAccess.TITLE)
        // From recused, asking to stay without a vote waits for the chair again.
        val askingAgain =
            asUser(director2) { declarations.changeIntent(d.meeting.id, leaving.id, leaving.version, DeclarationIntent.STAY_NO_VOTE) }
        assertThat(askingAgain.state).isEqualTo(DeclarationState.AWAITING_RULING)
        val ruled = rule(askingAgain, RulingOutcome.STAY_NO_VOTE)
        val withdrawn = asUser(director2) { declarations.withdraw(d.meeting.id, ruled.id, ruled.version, "Entered in error") }
        assertThat(withdrawn.state).isEqualTo(DeclarationState.WITHDRAWN)
        inTenant { assertThat(recusals.notVoting(d.credit)).isEmpty() }
        assertThat(
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.long("select count(*) from meeting_declaration_event where declaration_id = ? and state_after = 'NOT_VOTING'", asked.id)
            },
        ).isEqualTo(2)
    }

    @Test
    fun `the database guard allows exactly the transitions of the rules`() {
        val d = deciding()
        val allowed =
            DeclarationState.entries.associateWith { from ->
                (
                    DeclarationIntent.entries.mapNotNull { runCatching { DeclarationRules.afterIntent(from, it) }.getOrNull() } +
                        RulingOutcome.entries.mapNotNull { runCatching { DeclarationRules.afterRuling(from, it) }.getOrNull() } +
                        listOfNotNull(runCatching { DeclarationRules.afterWithdrawal(from) }.getOrNull())
                ).toSet()
            }
        assertThat(allowed.getValue(DeclarationState.NOT_VOTING))
            .containsExactlyInAnyOrder(DeclarationState.RECUSED, DeclarationState.TAKING_PART, DeclarationState.WITHDRAWN)
        for (from in DeclarationState.entries) {
            for (to in DeclarationState.entries) {
                val moved =
                    runCatching {
                        AppRoleJdbc.inTransaction(tenant.id) { c ->
                            val id = UUID.randomUUID()
                            c.update(
                                "insert into meeting_declaration (id, tenant_id, meeting_id, item_id, forum_id, user_id, nature, " +
                                    "intent, source, how, declared_at, at_meeting, state) " +
                                    "values (?, ?, ?, ?, ?, ?, 'x', 'STAY_NO_VOTE', 'SELF', 'IN_APP', ?, false, ?)",
                                id,
                                tenant.id.value,
                                d.meeting.id,
                                d.credit,
                                brc,
                                director2.id.value,
                                OffsetDateTime.now(ZoneOffset.UTC),
                                from.name,
                            )
                            c.update("update meeting_declaration set state = ?, version = version + 1 where id = ?", to.name, id)
                        }
                    }
                val expected = to in allowed.getValue(from)
                assertThat(moved.isSuccess).describedAs("$from -> $to").isEqualTo(expected)
                if (!expected) assertThat(moved.exceptionOrNull()).describedAs("$from -> $to").isInstanceOf(SQLException::class.java)
            }
        }
    }

    /** [person] declares on [item] asking to stay without a vote, and the chair rules it (before the meeting starts). */
    private fun notVoting(
        meeting: com.memo.meeting.internal.MeetingRow,
        item: UUID,
        person: com.memo.identity.UserAccount,
    ) {
        val asked = asUser(person) { declarations.declare(meeting.id, item, DeclareInput(NATURE, DeclarationIntent.STAY_NO_VOTE)) }
        asUser(chair) { rulings.rule(meeting.id, asked.id, asked.version, RulingInput(RulingOutcome.STAY_NO_VOTE)) }
    }

    private fun rule(
        declaration: DeclarationRow,
        outcome: RulingOutcome,
    ): DeclarationRow = asUser(chair) { rulings.rule(declaration.meetingId, declaration.id, declaration.version, RulingInput(outcome)) }

    /** Item [itemId] of the latest revision as director2 reads it. */
    private fun line(itemId: UUID): MemberItemResponse =
        asUser(director2) { memberAgendas.agenda(meetingOf(itemId), null) }
            .sections
            .flatMap { it.items + it.items.flatMap { i -> i.subItems } }
            .single { it.id == itemId }

    private fun meetingOf(itemId: UUID): UUID = transactions.readInTenant(tenant.id) { checkNotNull(itemStore.find(itemId)).meetingId }

    private fun notified(
        account: com.memo.identity.UserAccount,
        kind: String,
    ): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.long("select count(*) from notification_item where user_id = ? and kind = ?", account.id.value, kind)
        }

    private fun <T> inTenant(block: () -> T): T = transactions.readInTenant(tenant.id) { block() }

    @Autowired lateinit var snapshots: QuorumSnapshots

    @Autowired lateinit var itemStore: com.memo.meeting.internal.ItemStore

    private companion object {
        const val NATURE = "My brother-in-law is a director of the borrower"
    }
}
