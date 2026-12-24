package com.memo.search

import com.memo.common.authz.Permission
import com.memo.memo.MemoAuthorFixture
import com.memo.org.internal.Assignments
import com.memo.org.internal.LegalEntities
import com.memo.org.internal.OrgUnits
import com.memo.org.internal.Period
import com.memo.org.internal.Positions
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.LocalDate
import java.util.UUID

/**
 * The search box behind "link a memo" (owner's update 28): `POST /search/memos` finds by part of the number, the subject and
 * the author, offers the memos opened last before anything is typed, and never shows a draft, a memo already linked or one
 * the person may not open; the link itself takes the memo chosen and checks it again.
 */
class MemoFinderIT : MemoAuthorFixture() {
    @Autowired lateinit var entities: LegalEntities

    @Autowired lateinit var units: OrgUnits

    @Autowired lateinit var positions: Positions

    @Autowired lateinit var assignments: Assignments

    @Test
    fun `part of the number, part of the subject and the author's name each find a memo, with enough to tell it apart`() {
        val alice = person()
        val bob = person()
        val rent = sent(alice, bob, "Rent review for Gulshan")
        val chairs = sent(bob, alice, "Office chairs")
        val number = get(rent, alice.session).json()["reference"].asString()

        assertThat(found(alice, "ulsha")).containsExactly(rent)
        assertThat(found(alice, "review rent")).containsExactly(rent)
        assertThat(found(alice, number)).startsWith(rent)
        assertThat(found(alice, number.dropLast(1))).contains(rent)
        assertThat(found(alice, number.takeLast(3))).contains(rent)
        // The author, alone or with a word of the subject.
        val bobsName = bob.account.displayName
        assertThat(found(alice, bobsName)).contains(chairs)
        assertThat(found(alice, "$bobsName chairs")).startsWith(chairs)
        assertThat(found(alice, "zebra crossing")).isEmpty()
        // What was typed is text, never a pattern.
        assertThat(found(alice, "%")).isEmpty()
        assertThat(found(alice, "R_nt")).isEmpty()

        val shown = find(alice, "chairs").json()[0]
        assertThat(shown["number"].asString()).isEqualTo(get(chairs, alice.session).json()["reference"].asString())
        assertThat(shown["subject"].asString()).isEqualTo("Office chairs")
        assertThat(shown["typeName"].asString()).isEqualTo("General memo")
        assertThat(shown["authorName"].asString()).isEqualTo(bobsName)
        assertThat(shown["status"].asString()).isEqualTo("IN_REVIEW")
        assertThat(shown.absent("createdAt")).isFalse()
        assertThat(Audit.assertAudited(tenant.id, "search.performed", alice.id.toString()).canonical).contains("link").contains(chairs)
    }

    @Test
    fun `before anything is typed the memos opened last are offered, newest first, and nothing is audited as a search`() {
        val alice = person()
        val bob = person()
        val first = sent(alice, bob, "First")
        val second = sent(alice, bob, "Second")
        val third = sent(alice, bob, "Third")
        val draft = aDraft(alice)
        listOf(second, draft, third, first).forEach { visit(it, alice) }

        assertThat(found(alice, null)).containsExactly(first, third, second)
        assertThat(found(alice, "  ")).containsExactly(first, third, second)
        assertThat(found(alice, null, """"exclude":["$first"]""")).containsExactly(third, second)
        assertThat(found(person(), null)).isEmpty()
        assertThat(Audit.entries(tenant.id).map { it.action }).doesNotContain("search.performed")
    }

    @Test
    fun `drafts, discarded memos, the memo itself and those it links to are left out`() {
        val alice = person()
        val bob = person()
        val here = sent(alice, bob, "Pelican one")
        val linked = sent(alice, bob, "Pelican two")
        val other = sent(alice, bob, "Pelican three")
        val draft = aDraftOf(general(alice), alice, "Pelican four")
        val gone = aDraftOf(general(alice), alice, "Pelican five")
        post("/api/v1/memos/$gone/discard", alice.session)
        assertThat(found(alice, "pelican")).containsExactlyInAnyOrder(here, linked, other).doesNotContain(draft, gone)

        assertThat(link(here, alice, linked)).hasStatusOk()
        assertThat(found(alice, "pelican", """"linkFrom":"$here"""")).containsExactly(other)
        // Asking from a memo one may not open says nothing about it.
        assertThat(found(person(), "pelican", """"linkFrom":"$here"""")).isEmpty()
    }

    @Test
    fun `a memo the person may not open is neither found nor linked, and drafts cannot be linked`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val secret = sent(carol, bob, "Flamingo salaries")
        val mine = sent(alice, bob, "Flamingo pond")
        assertThat(found(alice, "flamingo")).containsExactly(mine)
        assertThat(found(alice, carol.account.displayName)).doesNotContain(secret)

        assertThat(link(mine, alice, secret).errors()).containsExactly("targetReference:LINK_TARGET_UNREADABLE")
        assertThat(link(mine, alice, UUID.randomUUID().toString()).errors()).containsExactly("targetReference:LINK_TARGET_UNREADABLE")
        assertThat(link(mine, alice, aDraft(alice)).errors()).containsExactly("targetReference:LINK_TARGET_UNREADABLE")

        val elsewhere = aStrangerElsewhere()
        assertThat(find(elsewhere, "flamingo")).hasStatus(HttpStatus.UNAUTHORIZED)
    }

    @Test
    fun `someone who reads a whole unit finds its memos by author and by words`() {
        val jan1 = LocalDate.of(2026, 1, 1)
        val author = person()
        val outsider = person()
        val (credit, branch) =
            asUser(admin) {
                val entity = entities.create("Bank ${UUID.randomUUID().toString().take(6)}", null, null, jan1)
                val head = units.createUnit(entity.id, null, "HO", "Head office", jan1)
                val credit = units.createUnit(entity.id, head.id, "CR", "Credit", jan1)
                val branch = units.createUnit(entity.id, head.id, "BR", "Branch", jan1)
                assignments.assign(positions.create(credit.id, null, "Credit officer", false, jan1).id, author.id, Period(jan1, null))
                assignments.assign(positions.create(branch.id, null, "Teller", false, jan1).id, outsider.id, Period(jan1, null))
                credit.id to branch.id
            }
        assertThat(credit).isNotEqualTo(branch)
        val approver = person()
        val inUnit = sent(author, approver, "Heron limits")
        val elsewhere = sent(outsider, approver, "Heron cash")

        val reader = privileged(Permission.MEMO_READ_UNIT, unit = credit)
        assertThat(found(reader, "heron")).containsExactly(inUnit)
        assertThat(found(reader, author.account.displayName)).contains(inUnit).doesNotContain(elsewhere)
        assertThat(found(reader, outsider.account.displayName)).doesNotContain(elsewhere)
    }

    @Test
    fun `too many words or memos to leave out are refused`() {
        val alice = person()
        assertThat(find(alice, (1..13).joinToString(" ") { "w$it" }).errors()).containsExactly("q:TOO_MANY_TERMS")
        val many = List(101) { "\"${UUID.randomUUID()}\"" }.joinToString(",")
        assertThat(find(alice, "x", """"exclude":[$many]""").errors()).containsExactly("exclude:TOO_MANY")
    }

    private fun general(who: Person): UUID = UUID.fromString(generalType(who.session))

    private fun sent(
        author: Person,
        approver: Person,
        subject: String,
    ): String = send(aDraftOf(general(author), author, subject), author, approver)

    private fun find(
        who: Person,
        q: String?,
        more: String? = null,
    ): MvcTestResult {
        val fields = listOfNotNull(q?.let { """"q":"$it"""" }, more).joinToString(",")
        return post("/api/v1/search/memos", who.session, "{$fields}")
    }

    private fun found(
        who: Person,
        q: String?,
        more: String? = null,
    ): List<String> {
        val result = find(who, q, more)
        assertThat(result).hasStatusOk()
        return result.json().toList().map { it["memoId"].asString() }
    }

    private fun link(
        from: String,
        who: Person,
        target: String,
    ): MvcTestResult = post("/api/v1/memos/$from/links", who.session, """{"targetId":"$target"}""")

    private fun visit(
        memo: String,
        who: Person,
    ) = assertThat(post("/api/v1/memos/$memo/visits", who.session, """{"visitId":"${UUID.randomUUID()}"}""")).hasStatusOk()
}
