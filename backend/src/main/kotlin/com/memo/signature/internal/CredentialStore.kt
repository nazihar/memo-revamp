package com.memo.signature.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.SignatureCredentialRecord
import com.memo.jooq.tables.references.SIGNATURE_CREDENTIAL
import com.memo.jooq.tables.references.SIGNATURE_TRUST_ANCHOR
import com.memo.signature.AnchorKind
import org.springframework.stereotype.Repository
import java.security.cert.X509Certificate
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Whether a credential may sign (design §1.1): at most one ACTIVE per user. */
enum class CredentialState { ACTIVE, RETIRED }

/** One user's certificate chain, as stored, without its key (read with [CredentialStore.wrappedKey] only to sign). */
data class CredentialRow(
    val id: UUID,
    val userId: UUID,
    val anchorId: UUID,
    /** The kind of the anchor its chain reaches: a TEST anchor makes a test credential. */
    val anchorKind: AnchorKind,
    val subject: String,
    val issuer: String,
    val serial: String,
    val email: String,
    val sha256: String,
    /** The signer's certificate first. */
    val chain: List<X509Certificate>,
    val notBefore: Instant,
    val notAfter: Instant,
    val state: CredentialState,
    val version: Long,
)

/** A credential to write: its row and its wrapped key. */
class NewCredential(
    val row: CredentialRow,
    val key: WrappedKey,
    val createdAt: Instant,
)

/**
 * The `signature_credential` table, inside a tenant transaction. The wrapped key column is read here only, for
 * [SoftwareCredentials] (ArchUnit: nothing outside `signature.internal` touches it).
 */
@Repository
class CredentialStore(
    private val tenantDsl: TenantDsl,
) {
    /** [userId]'s ACTIVE credential. */
    fun active(userId: UUID): CredentialRow? = select().where(C.USER_ID.eq(userId), C.STATE.eq(CredentialState.ACTIVE.name)).fetchOne(::row)

    /** Every ACTIVE credential of the tenant's users in [userIds]. */
    fun active(userIds: Collection<UUID>): List<CredentialRow> =
        select().where(C.USER_ID.`in`(userIds), C.STATE.eq(CredentialState.ACTIVE.name)).fetch(::row)

    fun find(id: UUID): CredentialRow? = select().where(C.ID.eq(id)).fetchOne(::row)

    /** [credentialId]'s wrapped key, for the one signature it makes. */
    fun wrappedKey(credentialId: UUID): WrappedKey? =
        tenantDsl
            .current()
            .select(C.KEY_CIPHERTEXT, C.KEK_ID)
            .from(C)
            .where(C.ID.eq(credentialId))
            .fetchOne { WrappedKey(it.value1()!!, it.value2()!!) }

    fun insert(credential: NewCredential) {
        val r = credential.row
        tenantDsl
            .current()
            .insertInto(C)
            .set(C.ID, r.id)
            .set(C.TENANT_ID, tenantDsl.tenant().value)
            .set(C.USER_ID, r.userId)
            .set(C.ANCHOR_ID, r.anchorId)
            .set(C.SUBJECT, r.subject)
            .set(C.ISSUER, r.issuer)
            .set(C.SERIAL, r.serial)
            .set(C.EMAIL, r.email)
            .set(C.SHA256, r.sha256)
            .set(C.CHAIN, Certificates.encodeChain(r.chain))
            .set(C.NOT_BEFORE, r.notBefore.atOffset(ZoneOffset.UTC))
            .set(C.NOT_AFTER, r.notAfter.atOffset(ZoneOffset.UTC))
            .set(C.KEY_CIPHERTEXT, credential.key.ciphertext)
            .set(C.KEK_ID, credential.key.kekId)
            .set(C.STATE, CredentialState.ACTIVE.name)
            .set(C.CREATED_AT, credential.createdAt.atOffset(ZoneOffset.UTC))
            .execute()
    }

    /** Retires [credential]; false when it was retired (or changed) in between. */
    fun retire(
        credential: CredentialRow,
        at: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(C)
            .set(C.STATE, CredentialState.RETIRED.name)
            .set(C.RETIRED_AT, at.atOffset(ZoneOffset.UTC))
            .set(C.VERSION, credential.version + 1)
            .where(C.ID.eq(credential.id), C.STATE.eq(CredentialState.ACTIVE.name), C.VERSION.eq(credential.version))
            .execute() == 1

    private fun select() =
        tenantDsl
            .current()
            .select(C.asterisk().except(C.KEY_CIPHERTEXT), A.KIND)
            .from(C)
            .join(A)
            .on(A.TENANT_ID.eq(C.TENANT_ID), A.ID.eq(C.ANCHOR_ID))

    private fun row(record: org.jooq.Record): CredentialRow {
        val c: SignatureCredentialRecord = record.into(C)
        return CredentialRow(
            id = c.id,
            userId = c.userId,
            anchorId = c.anchorId,
            anchorKind = AnchorKind.valueOf(record.get(A.KIND)!!),
            subject = c.subject,
            issuer = c.issuer,
            serial = c.serial,
            email = c.email,
            sha256 = c.sha256,
            chain = Certificates.decodeChain(c.chain),
            notBefore = c.notBefore.toInstant(),
            notAfter = c.notAfter.toInstant(),
            state = CredentialState.valueOf(c.state!!),
            version = c.version!!,
        )
    }

    private companion object {
        val C = SIGNATURE_CREDENTIAL
        val A = SIGNATURE_TRUST_ANCHOR
    }
}
