package com.memo.voting

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.forum.OutcomeKind
import com.memo.identity.UserAccount
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.TestDatabase
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.BallotRequest
import com.memo.voting.internal.BallotResponse
import com.memo.voting.internal.VoteCloseRequest
import com.memo.voting.internal.VoteNotFoundException
import com.memo.voting.internal.VoteQueriesController
import com.memo.voting.internal.VoteRequest
import com.memo.voting.internal.VoteState
import com.memo.voting.internal.VotesController
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.ResponseEntity
import org.springframework.test.context.event.ApplicationEvents
import org.springframework.test.context.event.RecordApplicationEvents
import java.security.MessageDigest
import java.sql.DriverManager
import java.util.UUID

/**
 * The Phase-5 special test of the secret ballot (TESTING_STRATEGY §12; ADR-0076 option S3; test plan T5
 * `SecretBallotPrivacyIT`): six members of the BRC vote by secret ballot on the credit proposal (4–1–1), the director
 * recused, through the endpoints as the client calls them. Nothing anywhere relates a person to a choice:
 *  - **during the vote,** no answer to any role (the secretary, the chair, each voter before and after voting, a reader,
 *    the meeting's votes, the votes waiting for each), no stored row of the tenant in any table but as a sealed choice,
 *    no `Idempotency-Key` row (its hash is not one of the 3 × 6 a reader could compute), no published event and no log
 *    line holds a choice; every seal has one length, and a ballot's answer is the same whatever the choice, and as long;
 *    the request's pad (one body length for every choice) is never stored or logged;
 *  - **after close,** the counts are right and only the counts are shown; no row of any table of the tenant (the voting,
 *    minutes, audit, system and notification modules included) holds a choice, every sealed choice and the key are gone,
 *    the decision names nobody, and the ballots, cleared in one statement, share one transaction id (`xmin`), so not even
 *    the order they were cleared in follows a choice.
 * "Who voted" stays: every voter's ballot row, and their `ballot.cast` audit entry.
 */
@ExtendWith(OutputCaptureExtension::class)
@RecordApplicationEvents
class SecretBallotPrivacyIT : VotingFixture() {
    @Autowired lateinit var votesApi: VotesController

    @Autowired lateinit var queries: VoteQueriesController

    @Autowired lateinit var events: ApplicationEvents

    override fun label() = "secret-privacy"

    private val answers = mutableListOf<String>()

    @Test
    fun `no answer, row, audit entry, key row, event or log line ties a voter to a choice`(output: CapturedOutput) {
        allowSecretBallots()
        val d = deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), director) }.also { arrive(it.meeting, voting) }
        val prepared =
            api(secretary) {
                votesApi.prepare(d.meeting.id, d.credit, key(), VoteRequest(MOTION, OutcomeKind.APPROVED, secret = true))
            }
        val opened = api(secretary) { votesApi.open(prepared.id, key(), "\"${prepared.version}\"") }
        val voteId = opened.id
        val ballots =
            mapOf(
                chair to BallotChoice.FOR,
                director2 to BallotChoice.AGAINST,
                others[0] to BallotChoice.FOR,
                others[1] to BallotChoice.FOR,
                others[2] to BallotChoice.FOR,
                others[3] to BallotChoice.ABSTAIN,
            )
        val viewers = listOf(secretary, chair, director, director2, reader) + others
        viewAll(viewers, d.meeting.id, voteId)
        val cast =
            ballots.map { (voter, choice) ->
                val key = key()
                val first = castApi(voter, voteId, choice, key, pad = pad(choice))
                answer(first)
                answer(castApi(voter, voteId, choice, key, pad = pad(choice)))
                viewAll(viewers, d.meeting.id, voteId)
                first
            }
        assertOneLength(cast)

        assertNoChoiceStored("during the vote")
        assertThat(sealed(voteId).map { it.size }).describedAs("every seal has one length").hasSize(6).containsOnly(29)
        assertNoChoiceInKeyRows(voteId, ballots.keys)

        val closed = api(secretary) { votesApi.close(voteId, key(), "\"${voteRow(voteId).version}\"", VoteCloseRequest()) }
        assertThat(closed.state).isEqualTo(VoteState.CLOSED)
        val result = checkNotNull(closed.result)
        assertThat(listOf(result.votesFor, result.votesAgainst, result.votesAbstain)).containsExactly(4, 1, 1)
        assertThat(result.ballots).describedAs("counts only").isNull()
        viewAll(viewers, d.meeting.id, voteId)

        // After close: nothing sealed, no key, the counts and who voted only.
        assertThat(sealed(voteId)).isEmpty()
        assertThat(
            count("select count(*) from voting_vote where id = ? and (wrapped_key is not null or kek_id is not null)", voteId),
        ).isZero()
        assertThat(count("select count(*) from voting_ballot where vote_id = ? and choice is null", voteId)).isEqualTo(6)
        assertThat(count("select count(distinct xmin::text) from voting_ballot where vote_id = ?", voteId)).isEqualTo(1)
        assertNoChoiceStored("after close")
        assertNoChoiceInKeyRows(voteId, ballots.keys)
        val entry = checkNotNull(decisionOn(d.credit)).entry
        assertThat(entry.secretBallot).isTrue()
        assertThat(entry.dissent.map { it.userId } + entry.abstentions).describedAs("the decision names nobody").isEmpty()

        answers.forEach { assertThat(it).describedAs("an answer").doesNotContainPattern(CHOICE.toPattern()) }
        events.stream().forEach { assertThat(it.toString()).describedAs("an event").doesNotContainPattern(CHOICE_FIELD.toPattern()) }
        assertThat(events.stream(BallotCast::class.java).count()).isEqualTo(6)
        assertCleanLog(output)
    }

    /**
     * Every viewer's answers on the vote now: the vote (404 for the recused and the reader), the meeting's votes, and their
     * votes waiting.
     */
    private fun viewAll(
        viewers: List<UserAccount>,
        meetingId: UUID,
        voteId: UUID,
    ) = viewers.forEach { viewer ->
        try {
            answer(api(viewer) { queries.vote(voteId, null) })
        } catch (_: VoteNotFoundException) {
            // The recused director, and the reader, who does not see the meeting's items in full.
            assertThat(viewer).isIn(director, reader)
        }
        answer(api(viewer) { queries.meetingVotes(meetingId) })
        answer(api(viewer) { queries.mine(null, 50) })
    }

    private fun <T : Any> api(
        account: UserAccount,
        call: () -> ResponseEntity<T>,
    ): T =
        ActorContext.call(ActorScope(Actor.User(account.id.value), null)) {
            TenantContext.call(tenant.id) {
                signedIn(account, java.time.Duration.ZERO) {
                    val response = call()
                    answers += response.headers.toString()
                    checkNotNull(response.body).also(::answer)
                }
            }
        }

    private fun answer(body: Any) {
        answers += json.writeValueAsString(body)
    }

    private fun key() = UUID.randomUUID().toString()

    /**
     * No row of any table of the tenant holds a choice as a value: as the owner reads it (every column, through RLS), with
     * the tenant's id set. Sealed choices are bytes and do not match; the scan covers the voting, minutes, audit, system,
     * notification and every other module's tables.
     */
    private fun assertNoChoiceStored(stage: String) {
        val found =
            DriverManager.getConnection(TestDatabase.jdbcUrl, "memo_migrator", TestDatabase.migratorPassword).use { c ->
                c.autoCommit = false
                c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                    it.setString(1, tenant.id.toString())
                    it.execute()
                }
                val tables =
                    c.createStatement().use { st ->
                        st
                            .executeQuery(
                                """
                                select c.table_name from information_schema.columns c
                                join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
                                where c.table_schema = current_schema() and c.column_name = 'tenant_id' and t.table_type = 'BASE TABLE'
                                order by 1
                                """,
                            ).use { rs -> buildList { while (rs.next()) add(rs.getString(1)) } }
                    }
                assertThat(tables).contains("voting_ballot", "voting_vote", "minutes_decision_entry", "system_idempotency_key")
                val hits =
                    tables.flatMap { table ->
                        c.prepareStatement("select row_to_json(t)::text from \"$table\" t where t.tenant_id = ?").use { st ->
                            st.setObject(1, tenant.id.value)
                            st.executeQuery().use { rs ->
                                buildList {
                                    while (rs.next()) {
                                        rs
                                            .getString(
                                                1,
                                            ).takeIf { CHOICE.containsMatchIn(it) || PAD_MARK in it }
                                            ?.let { add("$table: $it") }
                                    }
                                }
                            }
                        }
                    }
                c.rollback()
                hits
            }
        assertThat(found).describedAs("rows holding a choice, $stage").isEmpty()
    }

    /**
     * The `Idempotency-Key` rows of the ballots hold no choice: not in their stored answer, and their request hash is none of
     * the 18 a reader could compute for each voter and choice (threat I3).
     */
    private fun assertNoChoiceInKeyRows(
        voteId: UUID,
        voters: Set<UserAccount>,
    ) {
        val rows =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.prepareStatement("select request_hash, coalesce(result, '') from system_idempotency_key where operation = ?").use {
                    it.setString(1, "voting.ballot.cast")
                    it.executeQuery().use { rs -> buildList { while (rs.next()) add(rs.getBytes(1).toList() to rs.getString(2)) } }
                }
            }
        assertThat(rows).hasSize(6)
        rows.forEach { (_, result) -> assertThat(result).doesNotContainPattern(CHOICE_WORD.toPattern()) }
        val guesses =
            voters.flatMap { voter ->
                BallotChoice.entries.flatMap { choice ->
                    listOf(BallotRequest(choice), BallotRequest(choice, pad(choice)), mapOf("choice" to choice.name)).map { body ->
                        val request = "${voter.id.value}\n$voteId\n${json.writeValueAsString(body)}"
                        MessageDigest.getInstance("SHA-256").digest(request.toByteArray(Charsets.UTF_8)).toList()
                    }
                }
            }
        assertThat(rows.map { it.first }.intersect(guesses.toSet())).describedAs("request hashes a reader could guess").isEmpty()
    }

    private fun sealed(voteId: UUID): List<ByteArray> =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select sealed_choice from voting_ballot where vote_id = ? and sealed_choice is not null").use {
                it.setObject(1, voteId)
                it.executeQuery().use { rs -> buildList { while (rs.next()) add(rs.getBytes(1)) } }
            }
        }

    private fun count(
        sql: String,
        id: UUID,
    ): Long = AppRoleJdbc.inTransaction(tenant.id) { c -> c.long(sql, id) }

    /** The pad T9's client sends: the choice and the pad 16 characters together, and marked, to look for it anywhere. */

    private fun assertCleanLog(output: CapturedOutput) {
        output.all.lines().forEach { line ->
            assertThat(line)
                .describedAs("a log line")
                .doesNotContainPattern(CHOICE.toPattern())
                .doesNotContainPattern(CHOICE_FIELD.toPattern())
                .doesNotContain(PAD_MARK)
        }
    }

    /** Whatever the choice, the answer is the same but for the time, and as long; so is the padded request. */
    private fun assertOneLength(cast: List<BallotResponse>) {
        assertThat(cast.map { it.copy(castAt = cast[0].castAt) }.distinct()).containsExactly(BallotResponse(true, null, cast[0].castAt))
        assertThat(cast.map { json.writeValueAsString(it).length }.distinct()).describedAs("the answers' lengths").hasSize(1)
        assertThat(BallotChoice.entries.map { json.writeValueAsString(BallotRequest(it, pad(it))).length }.distinct()).hasSize(1)
    }

    private fun pad(choice: BallotChoice) = PAD_MARK + "#".repeat(BallotRequest.SECRET_BODY - PAD_MARK.length - choice.name.length)

    private companion object {
        /** Never stored, hashed or logged. */
        const val PAD_MARK = "PADMARK"

        /** A choice as a value: quoted, in any case (JSON, a row, a header). */
        val CHOICE = Regex("\"(?i:for|against|abstain)\"")

        /** A choice as a field: `choice=FOR`, `"choice":"AGAINST"`. */
        val CHOICE_FIELD = Regex("(?i)choice\\W{0,3}(for|against|abstain)\\b")

        /** The choice words in a stored answer. */
        val CHOICE_WORD = Regex("\\b(FOR|AGAINST|ABSTAIN)\\b")
    }
}
