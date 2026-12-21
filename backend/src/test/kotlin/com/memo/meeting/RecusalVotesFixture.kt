package com.memo.meeting

import com.memo.testsupport.Person
import com.memo.voting.VotePlanting
import com.memo.voting.internal.VoteStore
import org.assertj.core.api.Assertions.assertThat
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * Phase 5 E05 T3's part of the recusal leak suite ([RecusalLeakIT]): a vote prepared on the planted meeting's recused item,
 * its motion the resolution canary (the `{voteId}` of the matrix's recusal columns), and the probe of the VOTES surface.
 */
abstract class RecusalVotesFixture : RecusalActionsFixture() {
    @Autowired lateinit var voteStore: VoteStore

    private val plantedVotes = mutableMapOf<UUID, UUID>()

    /** The vote prepared on [p]'s recused item, once per meeting. */
    protected fun voteOf(p: Planted): UUID =
        plantedVotes.getOrPut(p.meeting.id) {
            VotePlanting(transactions, voteStore).prepared(tenant.id, p.meeting.id, brc, p.item, secretary2.id, CANARY_RESOLUTION)
        }

    /**
     * The VOTES surface: the vote prepared on the item, which the control reads with its motion, answers 404 to every
     * recused viewer, to read, to cast a ballot or to give the casting vote (T4), and is in neither their meeting's votes
     * nor the votes waiting for them.
     */
    protected fun votesProbe(
        p: Planted,
        person: Person,
    ) {
        val vote = voteOf(p)
        assertThat(read("/api/v1/votes/$vote", control.session).response.contentAsString).contains(CANARY_RESOLUTION)
        val one = read("/api/v1/votes/$vote", person.session)
        assertThat(one).hasStatus(HttpStatus.NOT_FOUND)
        clean(person, one, statusBelow = 500)
        val ballot = send(HttpMethod.POST, "/api/v1/votes/$vote/ballots", person, """{"choice":"FOR"}""")
        assertThat(ballot).hasStatus(HttpStatus.NOT_FOUND)
        clean(person, ballot, statusBelow = 500)
        // T4: the chair's casting vote answers the same (the vote is not found before its state or the chair is looked at).
        val casting =
            send(
                HttpMethod.POST,
                "/api/v1/votes/$vote/casting",
                person,
                """{"choice":"FOR"}""",
                mapOf("Idempotency-Key" to UUID.randomUUID().toString(), "If-Match" to "\"0\""),
            )
        assertThat(casting).hasStatus(HttpStatus.NOT_FOUND)
        clean(person, casting, statusBelow = 500)
        listOf("/api/v1/meetings/${p.meeting.id}/votes", "/api/v1/me/votes").forEach { uri ->
            val list = read(uri, person.session)
            clean(person, list)
            assertThat(list.response.contentAsString).describedAs(uri).doesNotContain(vote.toString())
        }
    }
}
