package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.identity.MfaSeeding
import com.memo.identity.UserLifecycle
import com.memo.identity.UserStatus
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus

/**
 * Redesign E07's smaller admin reads (design §5): memos running on each workflow version (X9), the mail log's status
 * filter and its total (E07-c), and the count of accounts in each status (E07-d), each counted within the tenant.
 */
class AdminReadsIT : MemoIntegrationTest() {
    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var lifecycle: UserLifecycle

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

    /** [count] log entries of [status] for [where], as the outbox keeps them. */
    private fun mails(
        where: TestTenant,
        status: String,
        count: Int,
    ) = transactions.inTenant(where.id) {
        tenantDsl.current().execute(
            """
            insert into notification_mail_outbox (id, tenant_id, template, to_address, status, attempts, created_at)
            select gen_random_uuid(), '${where.id.value}', 'test', 'someone@example.com', '$status', 1, now()
            from generate_series(1, $count)
            """,
        )
    }
}
