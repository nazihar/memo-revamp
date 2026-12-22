package com.memo.forum

import com.memo.common.tenant.TenantTransactions
import com.memo.forum.internal.DirectorModeStore
import com.memo.tenancy.TenantRegistry
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.aTenant
import com.memo.testsupport.query
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.sql.SQLException
import java.util.UUID

/**
 * The `forum_director_mode` table in the database (test plan E08 T2 `DirectorModeRlsIT`, design §4.3): RLS enabled and forced
 * with the tenant policy; another tenant's session neither reads, changes nor writes a row of this tenant's, and no tenant
 * reads anything; the app role deletes and truncates nothing; the choice is one of three.
 */
class DirectorModeRlsIT : IntegrationTest() {
    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var store: DirectorModeStore

    /** The SQL state [block] fails with, or null when it succeeds. */
    private fun refused(block: () -> Unit): String? =
        try {
            block()
            null
        } catch (e: SQLException) {
            e.sqlState
        }

    @Test
    fun `row level security is enabled and forced, with the tenant policy`() {
        val row =
            OwnerJdbc.connect { c ->
                c.query(
                    """
                    select c.relrowsecurity, c.relforcerowsecurity,
                           (select count(*) from pg_policy p where p.polrelid = c.oid and p.polname = 'tenant_isolation')
                    from pg_class c join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'memo' and c.relname = 'forum_director_mode'
                    """,
                ) { "${it.getBoolean(1)}:${it.getBoolean(2)}:${it.getInt(3)}" }
            }
        assertThat(row).containsExactly("true:true:1")
    }

    @Test
    fun `another tenant neither reads, changes nor writes this tenant's row`() {
        val a = registry.aTenant("dma")
        val b = registry.aTenant("dmb")
        val user = UUID.randomUUID()
        transactions.inTenant(a) { store.change(user, DirectorModeChoice.ON) }

        assertThat(transactions.readInTenant(a) { store.choiceOf(user) }).isEqualTo(DirectorModeChoice.ON)
        assertThat(transactions.readInTenant(b) { store.choiceOf(user) }).isNull()
        AppRoleJdbc.inTransaction(b) { c ->
            assertThat(c.long("select count(*) from forum_director_mode where user_id = ?", user)).isZero()
            assertThat(c.update("update forum_director_mode set choice = 'OFF' where user_id = ?", user)).isZero()
            val insert = "insert into forum_director_mode (tenant_id, user_id, choice, changed_at) values (?, ?, 'OFF', now())"
            val written = refused { c.update(insert, a.value, user) }
            assertThat(written).isEqualTo(PERMISSION_DENIED)
        }
        // Without a tenant, nothing at all.
        AppRoleJdbc.inTransaction(null) { c -> assertThat(c.long("select count(*) from forum_director_mode")).isZero() }
        // Tenant B's own choice for the same id is its own row.
        transactions.inTenant(b) { store.change(user, DirectorModeChoice.OFF) }
        assertThat(transactions.readInTenant(a) { store.choiceOf(user) }).isEqualTo(DirectorModeChoice.ON)
        assertThat(transactions.readInTenant(b) { store.choiceOf(user) }).isEqualTo(DirectorModeChoice.OFF)
    }

    @Test
    fun `nothing is deleted or truncated, and the choice is one of three`() {
        val tenant = registry.aTenant("dmc")
        val user = UUID.randomUUID()
        transactions.inTenant(tenant) { store.change(user, DirectorModeChoice.OFF) }
        AppRoleJdbc.inTransaction(tenant) { c ->
            assertThat(refused { c.update("delete from forum_director_mode where user_id = ?", user) }).isEqualTo(PERMISSION_DENIED)
        }
        AppRoleJdbc.inTransaction(tenant) { c ->
            assertThat(refused { c.update("truncate forum_director_mode") }).isEqualTo(PERMISSION_DENIED)
        }
        AppRoleJdbc.inTransaction(tenant) { c ->
            val unknown = refused { c.update("update forum_director_mode set choice = 'MAYBE' where user_id = ?", user) }
            assertThat(unknown).isEqualTo(CHECK_VIOLATION)
        }
        AppRoleJdbc.inTransaction(tenant) { c ->
            val moved = refused { c.update("update forum_director_mode set user_id = ? where user_id = ?", UUID.randomUUID(), user) }
            assertThat(moved).isEqualTo(PERMISSION_DENIED)
        }
        transactions.inTenant(tenant) { store.change(user, DirectorModeChoice.ON) }
        assertThat(transactions.readInTenant(tenant) { store.choiceOf(user) }).isEqualTo(DirectorModeChoice.ON)
        transactions.inTenant(tenant) { store.change(user, DirectorModeChoice.OFF) }
        assertThat(transactions.readInTenant(tenant) { store.choiceOf(user) }).isEqualTo(DirectorModeChoice.OFF)
    }

    private companion object {
        const val PERMISSION_DENIED = "42501"
        const val CHECK_VIOLATION = "23514"
    }
}
