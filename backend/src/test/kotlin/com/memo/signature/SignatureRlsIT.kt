package com.memo.signature

import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.TestTenant
import com.memo.testsupport.query
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.sql.SQLException
import java.util.UUID

/**
 * The five signature tables in the database (test plan E06 T2 `SignatureRlsIT`; design §4.3): RLS enabled and forced with
 * the tenant policy (RlsMetaTest checks the form for every table), and the guards. The app role deletes and truncates
 * nothing and changes only the columns each table's life moves; a retired anchor or credential stays retired; a request
 * keeps its subject and source, its head moves forward one revision at a time and a closed request never changes; a slot
 * moves only as design §1.2 draws and a SIGNED slot never changes; a check is never changed.
 */
class SignatureRlsIT : SigningFixture() {
    private val tables = listOf("signature_trust_anchor", "signature_credential", "signature_request", "signature", "signature_check")

    /** The SQL state [sql] fails with as the app role in [tenant] (rolled back), or null when it succeeds. */
    private fun refused(
        tenant: TestTenant,
        sql: String,
        vararg params: Any,
    ): String? =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            try {
                c.update(sql, *params)
                null
            } catch (e: SQLException) {
                e.sqlState
            }
        }

    @Test
    fun `the five tables have row level security enabled and forced, with the tenant policy`() {
        val rows =
            OwnerJdbc.connect { c ->
                c.query(
                    """
                    select c.relname, c.relrowsecurity, c.relforcerowsecurity,
                           (select count(*) from pg_policy p where p.polrelid = c.oid and p.polname = 'tenant_isolation')
                    from pg_class c join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'memo' and c.relname = any(?)
                    """,
                    c.createArrayOf("text", tables.toTypedArray()),
                ) { "${it.getString(1)}:${it.getBoolean(2)}:${it.getBoolean(3)}:${it.getInt(4)}" }
            }
        assertThat(rows).containsExactlyInAnyOrderElementsOf(tables.map { "$it:true:true:1" })
    }

    @Test
    fun `nothing is deleted or truncated, and a check is never changed`() {
        val tenant = aTenant()
        val alice = aUser(tenant, ALICE)
        trust(tenant)
        val credential = credential(tenant, alice)
        val request = aRequest(tenant)
        sign(tenant, request, alice.id.value, credential)
        val check = aCheck(tenant, request)

        tables.forEach { table ->
            assertThat(refused(tenant, "delete from $table")).describedAs("delete $table").isEqualTo(PERMISSION_DENIED)
            assertThat(refused(tenant, "truncate $table")).describedAs("truncate $table").isEqualTo(PERMISSION_DENIED)
        }
        assertThat(refused(tenant, "update signature_check set revision = 2 where id = ?", check)).isEqualTo(PERMISSION_DENIED)
        assertThat(refused(tenant, "update signature_check set results = '[]'::jsonb where id = ?", check)).isEqualTo(PERMISSION_DENIED)
    }

    @Test
    fun `an anchor or a credential changes only by retiring once, and never its certificate or key`() {
        val tenant = aTenant()
        val alice = aUser(tenant, ALICE)
        val (root, _) = trust(tenant)
        val credential = credential(tenant, alice)

        // Columns outside the retirement are not granted to the app role.
        assertThat(
            refused(tenant, "update signature_trust_anchor set kind = 'CUSTOMER' where id = ?", root.id),
        ).isEqualTo(PERMISSION_DENIED)
        assertThat(refused(tenant, "update signature_credential set key_ciphertext = '\\x00'::bytea where id = ?", credential.id))
            .isEqualTo(PERMISSION_DENIED)
        assertThat(refused(tenant, "update signature_credential set user_id = ? where id = ?", UUID.randomUUID(), credential.id))
            .isEqualTo(PERMISSION_DENIED)
        // Retiring moves the version by one.
        val retire = "update %s set state = 'RETIRED', retired_at = now(), version = version + %d where id = ?"
        assertThat(refused(tenant, retire.format("signature_trust_anchor", 1), root.id)).isNull()
        assertThat(refused(tenant, retire.format("signature_trust_anchor", 2), root.id)).isEqualTo(CHECK_VIOLATION)
        assertThat(refused(tenant, retire.format("signature_credential", 1), credential.id)).isNull()
        // An ACTIVE one cannot stay ACTIVE through an update; a RETIRED one never comes back.
        assertThat(refused(tenant, "update signature_credential set version = version + 1 where id = ?", credential.id))
            .isEqualTo(CHECK_VIOLATION)
        transactions.inTenant(tenant.id) { credentials.retire(credential, java.time.Instant.now()) }
        assertThat(
            refused(
                tenant,
                "update signature_credential set state = 'ACTIVE', retired_at = null, version = version + 1 where id = ?",
                credential.id,
            ),
        ).isEqualTo(CHECK_VIOLATION)
    }

    @Test
    fun `a request keeps its subject and source, its head moves forward one revision at a time, and a closed request never changes`() {
        val tenant = aTenant()
        val alice = aUser(tenant, ALICE)
        trust(tenant)
        val credential = credential(tenant, alice)
        val request = aRequest(tenant, slots = 2)

        assertThat(refused(tenant, "update signature_request set subject_id = ? where id = ?", UUID.randomUUID(), request))
            .isEqualTo(PERMISSION_DENIED)
        assertThat(
            refused(tenant, "update signature_request set source_sha256 = ? where id = ?", SHA_B, request),
        ).isEqualTo(PERMISSION_DENIED)
        // The head jumps two revisions, or changes without a new revision.
        val head = "update signature_request set head_revision = ?, head_sha256 = ?, version = version + 1 where id = ?"
        assertThat(refused(tenant, head, 2, SHA_C, request)).isEqualTo(CHECK_VIOLATION)
        assertThat(refused(tenant, head, 0, SHA_C, request)).isEqualTo(CHECK_VIOLATION)
        assertThat(refused(tenant, head, 1, SHA_C, request)).isNull()

        sign(tenant, request, alice.id.value, credential)
        // Never back.
        assertThat(refused(tenant, head, 0, SHA_A, request)).isEqualTo(CHECK_VIOLATION)
        // The version moves by one.
        assertThat(
            refused(
                tenant,
                "update signature_request set state = 'CANCELLED', closed_at = now(), cancel_reason = 'r' where id = ?",
                request,
            ),
        ).isEqualTo(CHECK_VIOLATION)
        // Closed: COMPLETE, then nothing changes.
        val complete = "update signature_request set state = 'COMPLETE', closed_at = now(), version = version + 1 where id = ?"
        assertThat(refused(tenant, complete, request)).isNull()
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            assertThat(c.update(complete, request)).isEqualTo(1)
            val again =
                try {
                    c.update("update signature_request set closed_by = ?, version = version + 1 where id = ?", alice.id.value, request)
                    null
                } catch (e: SQLException) {
                    e.sqlState
                }
            assertThat(again).isEqualTo(CHECK_VIOLATION)
        }
        // A second OPEN or COMPLETE request for the same subject is refused by the unique index.
        assertThat(secondRequest(tenant, request)).isEqualTo(UNIQUE_VIOLATION)
    }

    /** Opens another request for [request]'s subject, as the app role (rolled back): the SQL state it fails with. */
    private fun secondRequest(
        tenant: TestTenant,
        request: UUID,
    ): String? {
        val subject =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.query("select subject_id from signature_request where id = ?", request) { it.getObject(1, UUID::class.java) }.single()
            }
        val insert =
            """
            insert into signature_request (id, tenant_id, subject_kind, subject_id, forum_id, source_file_id, source_version_id,
                source_sha256, pages, head_file_id, head_version_id, head_sha256, head_size_bytes, opened_at)
            values (?, ?, 'MINUTES_RECORD', ?, ?, ?, ?, ?, 1, ?, ?, ?, 1, now())
            """
        val id = UUID.randomUUID()
        return refused(tenant, insert, id, tenant.id.value, subject, id, request, request, SHA_A, request, request, SHA_A)
    }

    @Test
    fun `a slot moves only as drawn and its signer is set once`() {
        val tenant = aTenant()
        val alice = aUser(tenant, ALICE)
        val bob = aUser(tenant, BOB)
        trust(tenant)
        val credential = credential(tenant, alice)
        val request = aRequest(tenant, slots = 2)
        val waiting = slot(tenant, request, 2)

        // WAITING → SIGNED skips APPLYING; WAITING → FAILED too.
        val signedColumns =
            "revision = 1, field_name = 'Signature1', file_id = id, file_version_id = id, sha256 = '$SHA_C', " +
                "size_bytes = 1, signed_at = now()"
        val applying =
            "signer_id = '${alice.id.value}', credential_id = '${credential.id}', certificate_sha256 = '${credential.sha256}', " +
                "authorised_at = now(), evidence = '{}'::jsonb, evidence_sha256 = '$SHA_B'"
        assertThat(refused(tenant, "update signature set state = 'SIGNED', $applying, $signedColumns, version = 1 where id = ?", waiting))
            .isEqualTo(CHECK_VIOLATION)
        assertThat(
            refused(tenant, "update signature set state = 'FAILED', $applying, error = 'STORAGE', version = 1 where id = ?", waiting),
        ).isEqualTo(CHECK_VIOLATION)
        // Its role and place never change (not granted).
        assertThat(refused(tenant, "update signature set role = 'ISSUER' where id = ?", waiting)).isEqualTo(PERMISSION_DENIED)
        // Named; named again while it waits (E06 T5), but never un-named, and never changed as it moves on.
        assertThat(refused(tenant, "update signature set signer_id = ?, version = 1 where id = ?", bob.id.value, waiting)).isNull()
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.update("update signature set signer_id = ?, version = 1 where id = ?", bob.id.value, waiting)
            assertThat(c.update("update signature set signer_id = ?, version = 2 where id = ?", alice.id.value, waiting)).isEqualTo(1)
            val unnamed = sqlStateOf { c.update("update signature set signer_id = null, version = 3 where id = ?", waiting) }
            assertThat(unnamed).isEqualTo(CHECK_VIOLATION)
        }
        val swapped =
            "update signature set state = 'APPLYING', signer_id = '${bob.id.value}', credential_id = '${credential.id}', " +
                "certificate_sha256 = '${credential.sha256}', authorised_at = now(), evidence = '{}'::jsonb, " +
                "evidence_sha256 = '$SHA_B', version = 2 where id = ?"
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.update("update signature set signer_id = ?, version = 1 where id = ?", alice.id.value, waiting)
            val moved = sqlStateOf { c.update(swapped, waiting) }
            assertThat(moved).isEqualTo(CHECK_VIOLATION)
        }
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.update("update signature set signer_id = ?, version = 1 where id = ?", alice.id.value, waiting)
            assertThat(c.update(swapped.replace(bob.id.value.toString(), alice.id.value.toString()), waiting)).isEqualTo(1)
        }
        // One person, one slot of a request.
        val first = slot(tenant, request, 1)
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.update("update signature set signer_id = ?, version = 1 where id = ?", bob.id.value, waiting)
            val twice = sqlStateOf { c.update("update signature set signer_id = ?, version = 1 where id = ?", bob.id.value, first) }
            assertThat(twice).isEqualTo(UNIQUE_VIOLATION)
        }
    }

    @Test
    fun `a SIGNED slot never changes, and a failed one is tried again or voided`() {
        val tenant = aTenant()
        val alice = aUser(tenant, ALICE)
        trust(tenant)
        val credential = credential(tenant, alice)
        val request = aRequest(tenant)
        // SIGNED: nothing changes any more, not even to VOID.
        val signed = sign(tenant, request, alice.id.value, credential)
        listOf(
            "update signature set state = 'VOID', version = version + 1 where id = ?",
            "update signature set state = 'APPLYING', version = version + 1 where id = ?",
            "update signature set sha256 = '$SHA_A', version = version + 1 where id = ?",
            "update signature set field_name = 'Signature9', version = version + 1 where id = ?",
        ).forEach { sql -> assertThat(refused(tenant, sql, signed)).describedAs(sql).isEqualTo(CHECK_VIOLATION) }

        // APPLYING → FAILED → APPLYING (tried again) → VOID is refused from APPLYING, allowed from FAILED.
        val failing = aRequest(tenant)
        val slot = sign(tenant, failing, alice.id.value, credential, signed = false)
        assertThat(
            refused(tenant, "update signature set state = 'VOID', version = version + 1 where id = ?", slot),
        ).isEqualTo(CHECK_VIOLATION)
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            assertThat(
                c.update("update signature set state = 'FAILED', error = 'STORAGE', version = version + 1 where id = ?", slot),
            ).isEqualTo(1)
            assertThat(
                c.update("update signature set state = 'APPLYING', error = null, version = version + 1 where id = ?", slot),
            ).isEqualTo(1)
            assertThat(
                c.update("update signature set state = 'FAILED', error = 'STORAGE', version = version + 1 where id = ?", slot),
            ).isEqualTo(1)
            assertThat(c.update("update signature set state = 'VOID', error = null, version = version + 1 where id = ?", slot)).isEqualTo(1)
            val back =
                try {
                    c.update("update signature set state = 'WAITING', version = version + 1 where id = ?", slot)
                    null
                } catch (e: SQLException) {
                    e.sqlState
                }
            assertThat(back).isEqualTo(CHECK_VIOLATION)
        }
    }

    private companion object {
        const val PERMISSION_DENIED = "42501"
        const val CHECK_VIOLATION = "23514"
        const val UNIQUE_VIOLATION = "23505"
    }
}

/** The SQL state a statement fails with, or null when it succeeds. */
private fun sqlStateOf(block: () -> Unit): String? =
    try {
        block()
        null
    } catch (e: SQLException) {
        e.sqlState
    }
