package com.memo.meeting

import com.memo.meeting.internal.DeclarationRulings
import com.memo.meeting.internal.DeclareInput
import com.memo.meeting.internal.RulingInput
import com.memo.minutes.DecisionFixture
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.nio.file.Files
import java.nio.file.Path

/**
 * The not-voting flag leaves every quorum snapshot stored before it hashing as it did (Phase 5 E05 T2, test plan
 * `QuorumSnapshotHashCompatIT`, ADR-0064 amended): `notVoting` is in a seat's canonical form only when true.
 *  - Snapshot inputs stored by Phase 4 (`golden/quorum/phase4-snapshots.json`: an item with a recused member, one with a
 *    member out of the room, an alternate standing in), read as the store reads them, re-hash to their stored SHA-256;
 *  - a snapshot taken with a member not voting carries `"notVoting":true` for that seat only, and every snapshot of the
 *    meeting re-hashes to its stored SHA-256.
 */
class QuorumSnapshotHashCompatIT : DecisionFixture() {
    @Autowired lateinit var snapshots: QuorumSnapshots

    @Autowired lateinit var rulings: DeclarationRulings

    override fun label() = "hashcompat"

    @Test
    fun `every snapshot stored by Phase 4 re-hashes to its stored SHA-256`() {
        val stored = json.readTree(Files.readString(GOLDEN))
        assertThat(stored.size()).isGreaterThanOrEqualTo(3)
        stored.forEach { row ->
            val inputs = json.treeToValue(row.get("inputs"), QuorumSnapshotInputs::class.java)
            assertThat(inputs.presence).allMatch { !it.notVoting }
            assertThat(inputs.canonical()).doesNotContain("notVoting")
            assertThat(inputs.sha256()).describedAs("snapshot of item ${inputs.itemId}").isEqualTo(row.get("sha256").asString())
        }
        // Between them: a recused member, one out of the room, an alternate standing in.
        val all = (0 until stored.size()).map { json.treeToValue(stored.get(it).get("inputs"), QuorumSnapshotInputs::class.java) }
        assertThat(all.flatMap { it.recused }).isNotEmpty()
        assertThat(all.flatMap { it.steppedOut }).isNotEmpty()
        assertThat(all.flatMap { it.presence }.filter { it.byAlternate }).isNotEmpty()
    }

    @Test
    fun `a snapshot with a member not voting carries the flag for that seat only and re-hashes`() {
        val d =
            deciding { m, items ->
                val asked =
                    asUser(director2) {
                        declarations.declare(
                            m.id,
                            items.getValue(CREDIT),
                            DeclareInput("A family member is a director", DeclarationIntent.STAY_NO_VOTE),
                        )
                    }
                asUser(chair) { rulings.rule(m.id, asked.id, asked.version, RulingInput(RulingOutcome.STAY_NO_VOTE)) }
            }
        arrive(d.meeting, listOf(chair, director, director2, others[0], others[1], others[2]))
        val item = asUser(secretary) { snapshots.take(d.meeting.id, d.credit) }
        val other = asUser(secretary) { snapshots.take(d.meeting.id, d.appetite) }
        val whole = asUser(secretary) { snapshots.take(d.meeting.id) }

        assertThat(
            item.inputs.presence
                .filter { it.notVoting }
                .map { it.userId },
        ).containsExactly(director2.id.value)
        assertThat(Regex("\"notVoting\":true").findAll(item.inputs.canonical()).count()).isEqualTo(1)
        assertThat(item.result.present).isEqualTo(5)
        assertThat(other.inputs.canonical()).doesNotContain("notVoting")
        assertThat(whole.inputs.canonical()).doesNotContain("notVoting")
        val read = asUser(secretary) { snapshots.ofMeeting(d.meeting.id) }
        assertThat(read.map { it.id }).containsExactlyInAnyOrder(item.id, other.id, whole.id)
        read.forEach { assertThat(it.inputs.sha256()).describedAs("snapshot ${it.itemId}").isEqualTo(it.inputsSha256) }
        assertThat(
            read
                .single { it.id == item.id }
                .inputs.presence
                .single { it.userId == director2.id.value }
                .notVoting,
        ).isTrue()
    }

    private companion object {
        val GOLDEN: Path = Path.of("src/test/resources/golden/quorum/phase4-snapshots.json")
    }
}
