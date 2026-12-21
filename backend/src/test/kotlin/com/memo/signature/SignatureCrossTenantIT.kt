package com.memo.signature

import com.memo.signature.internal.Anchor
import com.memo.signature.internal.CertificateNotFoundException
import com.memo.signature.internal.SigningStatus
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.TestTenant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.sql.SQLException
import java.util.UUID

/**
 * Another tenant and the signature tables (test plan E06 T2 `SignatureCrossTenantIT`, AGENTS §3.2): as the app role B
 * sees none of A's anchors, credentials, requests, slots or checks, through joins either, changes none, and cannot point
 * its own rows at A's; through the services B finds none of A's anchors or credentials, and A's are intact.
 */
class SignatureCrossTenantIT : SigningFixture() {
    @Autowired lateinit var status: SigningStatus

    @Test
    fun `another tenant neither sees nor changes the anchors, credentials, requests, slots or checks`() {
        val a = aTenant("signa")
        val alice = aUser(a, ALICE)
        val (root, issuing) = trust(a)
        val credential = credential(a, alice)
        val request = aRequest(a, slots = 2)
        val slot = sign(a, request, alice.id.value, credential)
        aCheck(a, request)

        val b = aTenant("signb")
        val aliceB = aUser(b, ALICE)
        val tables = listOf("signature_trust_anchor", "signature_credential", "signature_request", "signature", "signature_check")
        AppRoleJdbc.inTransaction(b.id) { c ->
            tables.forEach { assertThat(c.long("select count(*) from $it where tenant_id = ?", a.id.value)).describedAs(it).isZero() }
            assertThat(c.long("select count(*) from signature_credential where user_id = ?", alice.id.value)).isZero()
            assertThat(
                c.long(
                    """
                    select count(*) from signature_request r join signature s on s.request_id = r.id
                    join signature_credential k on k.id = s.credential_id join signature_trust_anchor t on t.id = k.anchor_id
                    where r.id = ?
                    """,
                    request,
                ),
            ).isZero()
            assertThat(
                c.update("update signature_trust_anchor set state = 'RETIRED', retired_at = now(), version = 1 where id = ?", root.id),
            ).isZero()
            assertThat(
                c.update("update signature_credential set state = 'RETIRED', retired_at = now(), version = 1 where id = ?", credential.id),
            ).isZero()
            assertThat(
                c.update("update signature_request set state = 'COMPLETE', closed_at = now(), version = version + 1 where id = ?", request),
            ).isZero()
            assertThat(c.update("update signature set signer_id = ?, version = version + 1 where id = ?", aliceB.id.value, slot)).isZero()
        }
        bWritesNothing(a, b, request)
        bFindsNothing(b, alice.id.value, root, issuing, credential.id)

        // A's are intact.
        transactions.readInTenant(a.id) {
            assertThat(anchors.active().map { it.id }).containsExactly(root.id, issuing.id)
            assertThat(credentials.active(alice.id.value)?.id).isEqualTo(credential.id)
        }
        AppRoleJdbc.inTransaction(a.id) { c ->
            val signed = "select count(*) from signature where request_id = ? and state = 'SIGNED' and signer_id = ?"
            assertThat(c.long(signed, request, alice.id.value)).isEqualTo(1)
            assertThat(c.long("select count(*) from signature_check where request_id = ?", request)).isEqualTo(1)
        }
    }

    /** B cannot write rows for A, nor hang its own rows on A's. */
    private fun bWritesNothing(
        a: TestTenant,
        b: TestTenant,
        request: UUID,
    ) {
        listOf(
            "insert into signature_check (id, tenant_id, request_id, revision, head_sha256, results, report_sha256, checked_at) " +
                "values (?, ?, ?, 0, '$SHA_A', '[]'::jsonb, '$SHA_A', now())" to arrayOf<Any>(UUID.randomUUID(), a.id.value, request),
            "insert into signature_check (id, tenant_id, request_id, revision, head_sha256, results, report_sha256, checked_at) " +
                "values (?, ?, ?, 0, '$SHA_A', '[]'::jsonb, '$SHA_A', now())" to arrayOf<Any>(UUID.randomUUID(), b.id.value, request),
            "insert into signature (id, tenant_id, request_id, ordinal, role, created_at) values (?, ?, ?, 9, 'CHAIR', now())" to
                arrayOf<Any>(UUID.randomUUID(), b.id.value, request),
        ).forEach { (sql, params) ->
            val failed =
                AppRoleJdbc.inTransaction(b.id) { c ->
                    try {
                        c.update(sql, *params)
                        null
                    } catch (e: SQLException) {
                        e.sqlState
                    }
                }
            // 42501: the row's tenant breaks the policy's WITH CHECK; 23503: A's request is no foreign key for B's row.
            assertThat(failed).describedAs(sql).isIn("42501", "23503")
        }
    }

    /** Through the services: B finds none of A's anchors or credentials. */
    private fun bFindsNothing(
        b: TestTenant,
        alice: UUID,
        root: Anchor,
        issuing: Anchor,
        credential: UUID,
    ) {
        transactions.readInTenant(b.id) {
            assertThat(anchors.find(root.id)).isNull()
            assertThat(anchors.active()).isEmpty()
            assertThat(anchors.all()).isEmpty()
            assertThat(credentials.find(credential)).isNull()
            assertThat(credentials.active(alice)).isNull()
            assertThat(software.credentialFor(alice)).isNull()
            assertThat(status.view().anchors).isEmpty()
        }
        val thrown = runCatching { transactions.readInTenant(b.id) { status.anchor(issuing.id) } }.exceptionOrNull()
        assertThat(thrown).isInstanceOf(CertificateNotFoundException::class.java)
    }
}
