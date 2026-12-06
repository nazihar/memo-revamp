package com.memo.forum.internal

import com.memo.forum.ForumStatus
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** The refer targets' filter (redesign E09 test plan, T2 unit): active only, the same committee left out, clearance compared. */
class ReferTargetsTest {
    private fun forum(
        name: String,
        status: ForumStatus = ForumStatus.ACTIVE,
        rank: Int = 0,
    ) = ForumRow(
        id = UUID.randomUUID(),
        key = name.lowercase(),
        code = name,
        name = name,
        shortName = name,
        typeId = UUID(0, rank.toLong()),
        parentId = null,
        classificationId = null,
        status = status,
        dissolvedOn = null,
        dissolvedReason = null,
        createdBy = null,
        createdAt = Instant.EPOCH,
        version = 0,
    )

    /** Cleared up to [clearance], reading the rank this fixture keeps in the type id. */
    private fun upTo(clearance: Int): (ForumRow) -> Boolean = { it.typeId.leastSignificantBits <= clearance }

    @Test
    fun `active committees other than this one, up to the clearance, in the order given`() {
        val audit = forum("AUD")
        val board = forum("BOD")
        val credit = forum("MCC")
        val dissolved = forum("OLD", status = ForumStatus.DISSOLVED)
        val secret = forum("SEC", rank = 2)
        val all = listOf(audit, board, credit, dissolved, secret)

        assertThat(referTargets(all, credit.id, upTo(0))).containsExactly(audit, board)
        assertThat(referTargets(all, credit.id, upTo(2))).containsExactly(audit, board, secret)
        assertThat(referTargets(all, UUID.randomUUID(), upTo(1))).containsExactly(audit, board, credit)
        assertThat(referTargets(listOf(credit), credit.id, upTo(2))).isEmpty()
    }
}
