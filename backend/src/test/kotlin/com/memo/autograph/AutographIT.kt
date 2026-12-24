package com.memo.autograph

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.SignaturePngs
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.sql.SQLException
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * A saved signature (ADR-0084; the owner's update 11): each person adds, changes, sees and removes their own; nobody else
 * can add one for them, read it or use it, an administrator included; only a small plain PNG is taken; every change is
 * audited; and what was signed with keeps its picture.
 */
class AutographIT : MemoIntegrationTest() {
    @Autowired lateinit var autographs: Autographs

    private fun uri(owner: UUID) = "/api/v1/files?purpose=autograph.picture&owner=$owner"

    private fun mine(person: Person) = read("/api/v1/me/signature", person.session).json()

    private fun remove(person: Person) = mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/me/signature", person.session, "", emptyMap())

    @Test
    fun `a person adds, sees, changes and removes their signature, each audited`() {
        val alice = person()
        val none = mine(alice)
        assertThat(none.absent("id")).isTrue()
        assertThat(none["name"].asString()).isEqualTo(alice.account.displayName)
        assertThat(read("/api/v1/me/signature/picture", alice.session)).hasStatus(HttpStatus.NOT_FOUND)

        val png = SignaturePngs.drawn()
        val first = saveSignature(alice, png)
        val picture = read("/api/v1/me/signature/picture", alice.session)
        assertThat(picture).hasStatusOk()
        assertThat(picture.response.contentAsByteArray).isEqualTo(png)
        assertThat(picture.response.contentType).isEqualTo("image/png")
        assertThat(picture.response.getHeader("X-Content-Type-Options")).isEqualTo("nosniff")
        Audit.assertAudited(tenant.id, "autograph.added", first.toString(), alice.id.toString())

        val second = saveSignature(alice, SignaturePngs.drawn(300, 100))
        assertThat(second).isNotEqualTo(first)
        Audit.assertAudited(tenant.id, "autograph.changed", second.toString(), alice.id.toString())

        assertThat(remove(alice)).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(mine(alice).absent("id")).isTrue()
        Audit.assertAudited(tenant.id, "autograph.removed", second.toString(), alice.id.toString())
        assertThat(remove(alice)).describedAs("nothing left to remove").hasStatus(HttpStatus.NO_CONTENT)
        assertThat(Audit.entries(tenant.id).count { it.action == "autograph.removed" }).isEqualTo(1)
    }

    @Test
    fun `nobody adds a signature for someone else, an administrator included, nor reads the stored picture`() {
        val alice = person()
        val bob = person()
        val password = aPassword()
        val boss = accounts.anActiveUser(transactions, tenant, password, tenantAdmin = true)
        val admin = Person(boss, mvc.signIn(tenant, boss.email, password))
        listOf(bob, admin).forEach { other ->
            assertThat(upload(other.session, SignaturePngs.drawn(), uri(alice.id), "signature.png")).hasStatus4xxClientError()
        }
        assertThat(mine(alice).absent("id")).isTrue()

        saveSignature(alice)
        val file = transactions.readInTenant(tenant.id) { autographFile(alice.id) }
        listOf(alice, bob, admin).forEach { reader ->
            assertThat(read("/api/v1/files/${file.first}/versions/${file.second}/content", reader.session)).hasStatus4xxClientError()
        }
        // Another version of the same file by someone else is refused too.
        val address = "/api/v1/files/${file.first}/versions"
        val versions = upload(bob.session, SignaturePngs.drawn(), address, "s.png", mapOf("If-Match" to "\"0\""))
        assertThat(versions).hasStatus4xxClientError()
    }

    @Test
    fun `only a signed-in person signs, with their own signature`() {
        val alice = person()
        val bob = person()
        val saved = saveSignature(alice)
        val signed = asUser(alice.account) { autographs.sign("memo.memo", UUID.randomUUID(), saved) }
        assertThat(signed.autographId).isEqualTo(saved)
        val refused = runCatching { asUser(bob.account) { autographs.sign("memo.memo", UUID.randomUUID(), saved) } }
        assertThat(refused.exceptionOrNull()).hasMessageContaining("changed since you opened this")
        assertThat(asUser(bob.account) { autographs.sign("memo.memo", UUID.randomUUID()) }.autographId).isNull()
        val system =
            runCatching {
                ActorContext.asSystem("job") { TenantContext.call(tenant.id) { transactions.inTenant(tenant.id) { autographs.current() } } }
            }
        assertThat(system.isFailure).describedAs("the system has no signature").isTrue()
    }

    @Test
    fun `only a small plain PNG is taken`() {
        val alice = person()
        val refused =
            mapOf(
                "a picture with text inside" to SignaturePngs.withChunk("tEXt"),
                "a picture with a camera's data" to SignaturePngs.withChunk("eXIf"),
                "an animation" to SignaturePngs.withChunk("acTL"),
                "bytes after the end" to SignaturePngs.drawn() + "<script>".toByteArray(),
                "too wide" to SignaturePngs.drawn(1601, 100),
                "too small" to SignaturePngs.drawn(7, 7),
                "cut short" to SignaturePngs.drawn().let { it.copyOf(it.size / 2) },
                "a JPEG" to Samples.jpeg(),
                "a PDF" to Samples.pdf(),
                "too large" to SignaturePngs.drawn() + ByteArray(600 * 1024),
            )
        refused.forEach { (what, bytes) ->
            assertThat(upload(alice.session, bytes, uri(alice.id), "signature.png")).describedAs(what).hasStatus4xxClientError()
        }
        assertThat(mine(alice).absent("id")).isTrue()
    }

    @Test
    fun `a saved signature never changes in the database, and is unknown to another tenant`() {
        val alice = person()
        val bob = person()
        val saved = saveSignature(alice)
        val changed =
            runCatching {
                AppRoleJdbc.inTransaction(tenant.id) { c -> c.update("update autograph set sha256 = repeat('0', 64) where id = ?", saved) }
            }
        assertThat(changed.exceptionOrNull()).isInstanceOf(SQLException::class.java)
        val gone = runCatching { AppRoleJdbc.inTransaction(tenant.id) { c -> c.update("delete from autograph where id = ?", saved) } }
        assertThat(gone.exceptionOrNull()).isInstanceOf(SQLException::class.java)

        val other = registry.aTestTenant(transactions, settings, "memo", mfaRequired = false)
        val signed = asUser(alice.account) { autographs.preview() }
        assertThat(TenantContext.call(tenant.id) { autographs.png(signed, alice.id) }).isNotNull()
        assertThat(TenantContext.call(other.id) { autographs.png(signed, alice.id) }).isNull()
        assertThat(TenantContext.call(tenant.id) { autographs.png(signed, bob.id) }).describedAs("never as another's").isNull()
    }

    @Test
    fun `two saves at once leave one signature, and neither fails`() {
        val alice = person()
        val pool = Executors.newFixedThreadPool(2)
        try {
            val both = (1..2).map { pool.submit<UUID> { saveSignature(alice, SignaturePngs.drawn(200 + it, 90)) } }
            both.forEach { assertThat(it.get(1, TimeUnit.MINUTES)).isNotNull() }
        } finally {
            pool.shutdown()
        }
        val current = "select count(*) from autograph where user_id = '${alice.id}' and retired_at is null"
        val count =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.createStatement().use { s -> s.executeQuery(current).use { it.apply { next() }.getInt(1) } }
            }
        assertThat(count).isEqualTo(1)
    }

    @Test
    fun `a picture whose hash is not the recorded one is not shown`() {
        val alice = person()
        saveSignature(alice)
        val signed = asUser(alice.account) { autographs.preview() }
        assertThat(TenantContext.call(tenant.id) { autographs.png(signed.copy(sha256 = "0".repeat(64)), alice.id) }).isNull()
    }

    private fun autographFile(user: UUID): Pair<UUID, UUID> {
        val version =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                val sql = "select v.file_id, v.id from autograph a join files_version v on v.id = a.file_version_id where a.user_id = ?"
                c.prepareStatement(sql).use {
                    it.setObject(1, user)
                    it.executeQuery().use { rs ->
                        rs.next()
                        rs.getObject(1, UUID::class.java) to rs.getObject(2, UUID::class.java)
                    }
                }
            }
        return version
    }
}
