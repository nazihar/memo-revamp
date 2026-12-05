package com.memo.memo

import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.sql.SQLException
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * Tenant isolation of `memo_last_seen` and `memo.news_at` (ADR-0073, test plan E05 T1; AGENTS.md §3.2): tenant B can
 * neither read, update nor upsert tenant A's rows, directly as the app role or through the visit; and within A the app
 * role cannot delete a row.
 */
class MemoLastSeenCrossTenantIT : MemoIntegrationTest() {
    @Test
    fun `another tenant neither reads nor writes the markers, through SQL or the visit, and nobody deletes them`() {
        val alice = person()
        val bob = person()
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        route(memo, alice, bob)
        assertThat(post("/api/v1/memos/$memo/submit", alice.session)).hasStatusOk()
        val visit = """{"visitId":"${UUID.randomUUID()}"}"""
        assertThat(mvc.sendJson(HttpMethod.POST, tenant, "/api/v1/memos/$memo/visits", bob.session, visit)).hasStatusOk()
        val a = tenant.id.value
        val memoId = UUID.fromString(memo)
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            assertThat(c.long("select count(*) from memo_last_seen where memo_id = ?", memoId)).isEqualTo(2)
        }

        val other = registry.aTestTenant(transactions, settings, "memoseenb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, intruder.email, password)
        // Through the API: tenant B's user gets 404 for A's memo, and no row is written anywhere.
        assertThat(mvc.sendJson(HttpMethod.POST, other, "/api/v1/memos/$memo/visits", session, visit)).hasStatus(HttpStatus.NOT_FOUND)

        AppRoleJdbc.inTransaction(other.id) { c ->
            assertThat(c.long("select count(*) from memo_last_seen where tenant_id = ?", a)).isZero()
            assertThat(c.long("select count(*) from memo_last_seen where memo_id = ?", memoId)).isZero()
            assertThat(c.long("select count(*) from memo where id = ? and news_at is not null", memoId)).isZero()
            assertThat(c.update("update memo_last_seen set seen_at = now() where memo_id = ?", memoId)).isZero()
            assertThat(c.update("update memo set news_at = now() where id = ?", memoId)).isZero()
        }
        val now = OffsetDateTime.now(ZoneOffset.UTC)
        val upsert =
            "insert into memo_last_seen (tenant_id, user_id, memo_id, seen_at) values (?, ?, ?, ?) " +
                "on conflict (tenant_id, user_id, memo_id) do update set seen_at = excluded.seen_at"
        listOf(
            listOf<Any>(a, bob.id, memoId, now),
            listOf<Any>(a, intruder.id.value, memoId, now),
            listOf<Any>(other.id.value, intruder.id.value, memoId, now),
        ).forEach { params ->
            val written = runCatching { AppRoleJdbc.inTransaction(other.id) { c -> c.update(upsert, *params.toTypedArray()) } }
            assertThat(written.exceptionOrNull()).describedAs("upsert $params").isInstanceOf(SQLException::class.java)
        }

        // In A itself: markers are never deleted (DELETE and TRUNCATE are revoked from the app role).
        listOf("delete from memo_last_seen where memo_id = ?", "truncate memo_last_seen").forEach { sql ->
            val removed =
                runCatching {
                    AppRoleJdbc.inTransaction(tenant.id) { c ->
                        if (sql.startsWith("truncate")) c.update(sql) else c.update(sql, memoId)
                    }
                }
            assertThat(removed.exceptionOrNull()).describedAs(sql).isInstanceOf(SQLException::class.java)
        }
    }
}
