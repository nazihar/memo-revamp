package com.memo.voting.internal

import com.memo.common.crypto.SoftwareKeyProvider
import com.memo.forum.Tally
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * The secret ballot's seal (Phase 5 E05 T5; ADR-0076 option S3; test plan T5 `BallotSealTest`): a round trip counts the
 * choices; the associated data binds a sealed choice to its tenant, vote and seat, so one copied to another seat, vote or
 * tenant does not open, nor does a changed byte, a missing seal or a key moved to another vote; every choice seals to one
 * length, and two seals of one choice differ (random nonces).
 */
class BallotSealTest {
    private val seal = BallotSeal(SoftwareKeyProvider("a secret of at least thirty-two characters for tests"))
    private val tenant = UUID.randomUUID()
    private val vote = UUID.randomUUID()
    private val seats = List(6) { UUID.randomUUID() }
    private val key = seal.newKey(tenant, vote)

    private fun sealedAll(choices: List<BallotChoice>): List<SealedBallot> =
        seats.zip(choices).map { (seat, choice) -> SealedBallot(seat, seal.seal(tenant, vote, key, seat, choice)) }

    private val fourOneOne =
        listOf(BallotChoice.FOR, BallotChoice.FOR, BallotChoice.AGAINST, BallotChoice.FOR, BallotChoice.ABSTAIN, BallotChoice.FOR)

    @Test
    fun `sealed choices count back to their tally, and nothing else comes out`() {
        assertThat(seal.count(tenant, vote, key, sealedAll(fourOneOne))).isEqualTo(Tally(4, 1, 1))
        assertThat(seal.count(tenant, vote, key, emptyList())).isEqualTo(Tally())
        assertThat(key.kekId).isEqualTo(SoftwareKeyProvider.ID)
        assertThat(key.toString()).doesNotContain(key.bytes.joinToString())
    }

    @Test
    fun `every choice seals to one length and no two seals are alike`() {
        val seat = seats[0]
        val sealed = BallotChoice.entries.flatMap { choice -> List(5) { seal.seal(tenant, vote, key, seat, choice) } }
        assertThat(sealed.map { it.size }.distinct()).containsExactly(BallotSeal.SEALED_BYTES)
        assertThat(sealed.map { it.toList() }.distinct()).hasSize(sealed.size)
    }

    @Test
    fun `a seal copied to another seat, vote or tenant does not open`() {
        val ballots = sealedAll(fourOneOne)
        // The AGAINST ballot copied over a FOR seat's (a swap a database writer could make): the AAD names the seat.
        val swapped = ballots.mapIndexed { i, b -> if (i == 0) SealedBallot(b.seatId, ballots[2].sealed) else b }
        assertBroken(swapped, failed = 1)
        // Another vote's key, or the same key read as another vote's or another tenant's: nothing opens.
        val other = UUID.randomUUID()
        assertThatThrownBy { seal.count(tenant, other, key, ballots) }.isInstanceOf(BallotSealBrokenException::class.java)
        assertThatThrownBy { seal.count(UUID.randomUUID(), vote, key, ballots) }.isInstanceOf(BallotSealBrokenException::class.java)
        assertBroken(ballots, failed = 6, with = seal.newKey(tenant, vote))
    }

    @Test
    fun `a changed byte, a cut seal or a missing one fails the count`() {
        val ballots = sealedAll(fourOneOne)
        val flipped = ballots[1].sealed!!.copyOf().also { it[it.size - 1] = (it[it.size - 1].toInt() xor 1).toByte() }
        assertBroken(ballots.replace(1, flipped), failed = 1)
        assertBroken(ballots.replace(3, ballots[3].sealed!!.copyOf(BallotSeal.SEALED_BYTES - 1)), failed = 1)
        assertBroken(ballots.replace(4, null), failed = 1)
        val wrapped = key.bytes.copyOf().also { it[it.size / 2] = (it[it.size / 2].toInt() xor 1).toByte() }
        assertBroken(ballots, failed = 6, with = WrappedKey(wrapped, key.kekId))
    }

    @Test
    fun `the refusal names the vote and the numbers, never a seat`() {
        val e = runCatching { seal.count(tenant, vote, key, sealedAll(fourOneOne).replace(2, null)) }.exceptionOrNull()
        assertThat(e).isInstanceOf(BallotSealBrokenException::class.java)
        val broken = e as BallotSealBrokenException
        assertThat(broken.reason).isEqualTo("BALLOT_SEAL_BROKEN")
        assertThat(broken.voteId to (broken.failed to broken.ballots)).isEqualTo(vote to (1 to 6))
        seats.forEach { assertThat(broken.message).doesNotContain(it.toString()) }
    }

    private fun List<SealedBallot>.replace(
        i: Int,
        sealed: ByteArray?,
    ) = mapIndexed { j, b -> if (j == i) SealedBallot(b.seatId, sealed) else b }

    private fun assertBroken(
        ballots: List<SealedBallot>,
        failed: Int,
        with: WrappedKey = key,
    ) {
        val e = runCatching { seal.count(tenant, vote, with, ballots) }.exceptionOrNull()
        assertThat(e).isInstanceOf(BallotSealBrokenException::class.java)
        assertThat((e as BallotSealBrokenException).failed).isEqualTo(failed)
    }
}
