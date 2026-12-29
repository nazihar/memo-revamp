package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.identity.Invitations
import com.memo.identity.MfaSeeding
import com.memo.identity.UserLifecycle
import com.memo.identity.UserStatus
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.within
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Redesign E07's smaller admin reads (design §5): memos running on each workflow version (X9), the mail log's status
 * filter and its total (E07-c), and the count of accounts in each status (E07-d), each counted within the tenant.
 */
class AdminReadsIT : MemoIntegrationTest() {
    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var lifecycle: UserLifecycle

    @Autowired lateinit var invitations: Invitations

    @Autowired lateinit var tenantDsl: TenantDsl

    /** Every definition's versions, with how many items run on each, summed over the tenant's definitions. */
    private fun running(session: Cookie): Int {
        val definitions = read("/api/v1/admin/workflow-definitions", session).json()
        return definitions.toList().sumOf { definition ->
            val versions = read("/api/v1/admin/workflow-definitions/${definition["key"].asString()}", session).json()["versions"]
            versions.toList().sumOf { it["running"].asInt() }
        }
    }

    @Test
    fun `each workflow version counts the items running or returned on it`() {
        val alice = person()
        val bob = person()
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        assertThat(running(session)).isZero()

        val returned = aDraft(alice)
        uploadDocument(returned, alice.session)
        route(returned, alice, bob)
        post("/api/v1/memos/$returned/submit", alice.session)
        val approved = aDraft(alice)
        uploadDocument(approved, alice.session)
        route(approved, alice, bob)
        post("/api/v1/memos/$approved/submit", alice.session)
        assertThat(running(session)).isEqualTo(2)

        fun task(id: String) = get(id, bob.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/${task(returned)}/return", bob.session, """{"remark":"Add the valuation"}""")).hasStatusOk()
        assertThat(post("/api/v1/tasks/${task(approved)}/approve", bob.session)).hasStatusOk()
        // The returned memo still runs on its version; the approved one has ended.
        assertThat(running(session)).isEqualTo(1)
        // The version's own read does not count.
        val key = read("/api/v1/admin/workflow-definitions", session).json()[0]["key"].asString()
        val number = read("/api/v1/admin/workflow-definitions/$key", session).json()["versions"][0]["number"].asInt()
        assertThat(read("/api/v1/admin/workflow-definitions/$key/versions/$number", session).json()["version"].has("running")).isFalse()
    }

    @Test
    fun `the mail log lists one status with its total, and another tenant's mail never counts`() {
        val other = registry.aTestTenant(transactions, settings, "mail-o", mfaRequired = false)
        mails(tenant, "FAILED", 3)
        mails(tenant, "SENT", 2)
        mails(other, "FAILED", 4)
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)

        val failed = read("/api/v1/admin/mail-log?status=FAILED&limit=2", session).json()
        assertThat(failed["total"].asInt()).isEqualTo(3)
        assertThat(failed["entries"].toList().map { it["status"].asString() }).containsOnly("FAILED")
        val rest = read("/api/v1/admin/mail-log?status=FAILED&limit=2&cursor=${failed["nextCursor"].asString()}", session).json()
        assertThat(rest["entries"].size()).isEqualTo(1)
        assertThat(rest.has("total")).isFalse()
        // The whole log is listed, not counted.
        val all = read("/api/v1/admin/mail-log", session).json()
        assertThat(all.has("total")).isFalse()
        assertThat(all["entries"].toList().map { it["status"].asString() }).contains("SENT", "FAILED")
        assertThat(read("/api/v1/admin/mail-log?status=LOST", session)).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(read("/api/v1/admin/mail-log?status=FAILED", person().session)).hasStatus(HttpStatus.FORBIDDEN)
    }

    @Test
    fun `the accounts are counted by status, within the tenant`() {
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val before = read("/api/v1/admin/users/counts", session).json()
        val leaver = person()
        person()
        asUser(admin) { lifecycle.deactivate(leaver.account.id, accounts.find(leaver.account.id)!!.version, admin.id) }

        val after = read("/api/v1/admin/users/counts", session).json()
        assertThat(after["active"].asInt()).isEqualTo(before["active"].asInt() + 1)
        assertThat(after["deactivated"].asInt()).isEqualTo(before["deactivated"].asInt() + 1)
        assertThat(after["locked"].asInt()).isEqualTo(before["locked"].asInt())
        val listed =
            read("/api/v1/admin/users?status=${UserStatus.ACTIVE}&limit=100", session).json()["items"].size()
        assertThat(after["active"].asInt()).isEqualTo(listed)
        assertThat(read("/api/v1/admin/users/counts", person().session)).hasStatus(HttpStatus.FORBIDDEN)
    }

    @Test
    fun `the counts name who is locked out now, and say how long an invitation has waited`() {
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val other = registry.aTestTenant(transactions, settings, "lock-o", mfaRequired = false)
        val elsewhere = accounts.anActiveUser(transactions, other, aPassword())
        val none = read("/api/v1/admin/users/counts", session).json()
        assertThat(none["lockedOut"]["count"].asInt()).isZero()
        assertThat(none["lockedOut"].has("since")).isFalse()

        val (first, second, third) = List(3) { person().account }
        val expired = person().account
        lock(tenant, first.id.value, "10 minutes")
        lock(tenant, second.id.value, "20 minutes")
        lock(tenant, third.id.value, "25 minutes")
        // Its time has run out: the account keeps its status, but its owner can sign in.
        lock(tenant, expired.id.value, "-1 minute")
        lock(other, elsewhere.id.value, "5 minutes")
        val invited =
            asUser(admin) { invitations.invite("waits-${UUID.randomUUID()}@example.com", "Waits Long", false, "Admin") }
        transactions.inTenant(tenant.id) {
            tenantDsl.current().execute("update identity_user set created_at = now() - interval '21 days' where id = '${invited.id.value}'")
        }

        val counts = read("/api/v1/admin/users/counts", session).json()
        assertThat(counts["locked"].asInt()).isEqualTo(4)
        val lockedOut = counts["lockedOut"]
        assertThat(lockedOut["count"].asInt()).isEqualTo(3)
        assertThat(lockedOut["people"].toList().map { it["id"].asString() }).containsExactly("${first.id.value}", "${second.id.value}")
        assertThat(lockedOut["people"][0]["name"].asString()).isEqualTo(first.displayName)
        // Locked for 30 minutes (the default), 10 of them left.
        assertThat(Instant.parse(lockedOut["since"].asString()))
            .isCloseTo(Instant.now().minus(Duration.ofMinutes(20)), within(1, ChronoUnit.MINUTES))
        assertThat(Instant.parse(counts["oldestInvitedAt"].asString()))
            .isCloseTo(Instant.now().minus(Duration.ofDays(21)), within(1, ChronoUnit.MINUTES))
    }

    @Test
    fun `the open tasks say when the oldest stuck one was given`() {
        val alice = person()
        val bob = person()
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val memos =
            List(3) {
                aDraft(alice).also { memo ->
                    uploadDocument(memo, alice.session)
                    route(memo, alice, bob)
                    assertThat(post("/api/v1/memos/$memo/submit", alice.session)).hasStatusOk()
                }
            }
        assertThat(read("/api/v1/admin/workflow/tasks?limit=1", session).json().has("oldestBlockedAt")).isFalse()

        // The oldest task of all is not stuck, so it does not count.
        task(memos[0], "created_at = now() - interval '9 days'")
        task(memos[1], "created_at = now() - interval '6 days', blocked_reason = 'INACTIVE'")
        task(memos[2], "created_at = now() - interval '2 days', blocked_reason = 'INACTIVE'")

        val page = read("/api/v1/admin/workflow/tasks?limit=1", session).json()
        assertThat(page["blocked"].asInt()).isEqualTo(2)
        assertThat(Instant.parse(page["oldestBlockedAt"].asString()))
            .isCloseTo(Instant.now().minus(Duration.ofDays(6)), within(1, ChronoUnit.MINUTES))
    }

    @Test
    fun `failed emails are counted over the last days asked for`() {
        mails(tenant, "FAILED", 2)
        mails(tenant, "FAILED", 3, age = "8 days")
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)

        assertThat(read("/api/v1/admin/mail-log?status=FAILED&limit=1&days=7", session).json()["total"].asInt()).isEqualTo(2)
        assertThat(read("/api/v1/admin/mail-log?status=FAILED&limit=1", session).json()["total"].asInt()).isEqualTo(5)
        listOf(0, 366).forEach {
            assertThat(read("/api/v1/admin/mail-log?days=$it", session)).hasStatus(HttpStatus.BAD_REQUEST)
        }
    }

    private fun lock(
        where: TestTenant,
        user: UUID,
        left: String,
    ) = transactions.inTenant(where.id) {
        tenantDsl.current().execute(
            "update identity_user set status = 'LOCKED', locked_until = now() + interval '$left' where id = '$user'",
        )
    }

    private fun task(
        memo: String,
        set: String,
    ) = transactions.inTenant(tenant.id) {
        tenantDsl.current().execute(
            "update workflow_task set $set where instance_id = (select id from workflow_instance where subject_id = '$memo')",
        )
    }

    /** [count] log entries of [status] for [where], as the outbox keeps them. */
    private fun mails(
        where: TestTenant,
        status: String,
        count: Int,
        age: String = "0 days",
    ) = transactions.inTenant(where.id) {
        tenantDsl.current().execute(
            """
            insert into notification_mail_outbox (id, tenant_id, template, to_address, status, attempts, created_at)
            select gen_random_uuid(), '${where.id.value}', 'test', 'someone@example.com', '$status', 1, now() - interval '$age'
            from generate_series(1, $count)
            """,
        )
    }
}
