package com.memo.memo

import com.memo.org.internal.Assignments
import com.memo.org.internal.LegalEntities
import com.memo.org.internal.OrgUnits
import com.memo.org.internal.Period
import com.memo.org.internal.Positions
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.util.UUID

/**
 * Co-authors' positions on the memo view (redesign E11 T1, design §3.1 item 18): each co-author with the title of the
 * position they hold today, as route holders are shown (redesign E07 X8), and none for a co-author who holds none.
 */
class MemoCoauthorPositionIT : MemoIntegrationTest() {
    @Autowired lateinit var entities: LegalEntities

    @Autowired lateinit var units: OrgUnits

    @Autowired lateinit var positions: Positions

    @Autowired lateinit var assignments: Assignments

    @Test
    fun `a co-author shows the title of the position they hold, and one without a position shows none`() {
        val alice = person()
        val bob = person()
        val carol = person()
        holding(bob, "Head of Credit Risk")
        val id = aDraft(alice)
        assertThat(put("/api/v1/memos/$id/coauthors", alice.session, """{"userIds":["${bob.id}","${carol.id}"]}""", null)).hasStatusOk()

        val coauthors = get(id, alice.session).json()["coauthors"].toList().associateBy { it["id"].asString() }
        assertThat(coauthors.getValue(bob.id.toString())["position"].asString()).isEqualTo("Head of Credit Risk")
        assertThat(coauthors.getValue(bob.id.toString())["name"].asString()).isEqualTo(bob.account.displayName)
        assertThat(coauthors.getValue(carol.id.toString()).absent("position")).isTrue()
        // A co-author reads the same.
        assertThat(get(id, carol.session).json()["coauthors"].size()).isEqualTo(2)
    }

    /** Gives [holder] a position titled [title] from the start of the year. */
    private fun holding(
        holder: Person,
        title: String,
    ) {
        val jan1 = LocalDate.of(2026, 1, 1)
        asUser(admin) {
            val entity = entities.create("Bank ${UUID.randomUUID().toString().take(6)}", null, null, jan1)
            val unit = units.createUnit(entity.id, null, "CR${(100..999).random()}", "Credit Risk", jan1)
            val position = positions.create(unit.id, null, title, false, jan1)
            assignments.assign(position.id, holder.id, Period(jan1, null))
        }
    }
}
