package com.memo.signature.internal

import com.memo.audit.AuditLog
import com.memo.common.cache.CacheInvalidation
import com.memo.common.cache.TenantCache
import com.memo.common.cache.TenantCaches
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.SignatureTrustAnchorRecord
import com.memo.jooq.tables.references.SIGNATURE_TRUST_ANCHOR
import com.memo.signature.AnchorKind
import org.springframework.stereotype.Component
import java.security.cert.X509Certificate
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** Whether an anchor still takes new credentials (design §1.1). */
enum class AnchorState { ACTIVE, RETIRED }

/** One of the tenant's trust anchors, as stored. */
data class Anchor(
    val id: UUID,
    val kind: AnchorKind,
    val root: Boolean,
    val subject: String,
    val sha256: String,
    val certificate: X509Certificate,
    val notBefore: Instant,
    val notAfter: Instant,
    val state: AnchorState,
    val version: Long,
) {
    /** As the validator takes it. */
    fun forValidation(): ValidationAnchor = ValidationAnchor(certificate, kind)
}

/**
 * The tenant's trust anchors (design §1.1), inside a tenant transaction. Validation trusts all of them, retired ones too
 * ([all]); new credentials chain only to [active] ones. Adding and retiring are reached only from the seeding facade and
 * tests (ArchUnit): Phase 5 has no screen for certificates. The active list is cached per tenant and evicted on change
 * (ADR-0020).
 */
@Component
class TrustAnchors(
    private val tenantDsl: TenantDsl,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val clock: Clock,
    private val invalidation: CacheInvalidation,
    caches: TenantCaches,
) {
    private val cache: TenantCache<String, List<Anchor>> = caches.register(CACHE)

    /** The anchors that take new credentials, oldest first. */
    fun active(): List<Anchor> = cache.get(ACTIVE) { read(SIGNATURE_TRUST_ANCHOR.STATE.eq(AnchorState.ACTIVE.name)) }

    /** Every anchor, retired ones included (validation trusts them for the signatures made before). */
    fun all(): List<Anchor> = read(null)

    fun find(id: UUID): Anchor? =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE_TRUST_ANCHOR)
            .where(SIGNATURE_TRUST_ANCHOR.ID.eq(id))
            .fetchOne { it.anchor() }

    /** Adds [certificate] as an ACTIVE anchor of [kind]; the stored anchor when the certificate is there already. */
    fun add(
        certificate: X509Certificate,
        kind: AnchorKind,
    ): Anchor {
        val t = SIGNATURE_TRUST_ANCHOR
        val sha256 = Certificates.sha256(certificate)
        val id = ids.next()
        val inserted =
            tenantDsl
                .current()
                .insertInto(t)
                .set(t.ID, id)
                .set(t.TENANT_ID, tenantDsl.tenant().value)
                .set(t.KIND, kind.name)
                .set(t.ROOT, Certificates.selfSigned(certificate))
                .set(t.SUBJECT, Certificates.name(certificate.subjectX500Principal))
                .set(t.SHA256, sha256)
                .set(t.CERTIFICATE, certificate.encoded)
                .set(t.NOT_BEFORE, utc(certificate.notBefore.toInstant()))
                .set(t.NOT_AFTER, utc(certificate.notAfter.toInstant()))
                .set(t.STATE, AnchorState.ACTIVE.name)
                .set(t.CREATED_AT, utc(clock.instant()))
                .onConflictDoNothing()
                .execute() == 1
        if (inserted) {
            audit.record(
                "signature.anchor.added",
                OBJECT_TYPE,
                id.toString(),
                after = mapOf("kind" to kind.name, "sha256" to sha256, "root" to Certificates.selfSigned(certificate)),
            )
            invalidation.invalidate(CACHE, tenantDsl.tenant())
        }
        return checkNotNull(
            tenantDsl
                .current()
                .selectFrom(t)
                .where(t.SHA256.eq(sha256))
                .fetchOne { it.anchor() },
        )
    }

    /** Retires [anchor]: no new credential chains to it. False when it was retired (or changed) in between. */
    fun retire(anchor: Anchor): Boolean {
        val t = SIGNATURE_TRUST_ANCHOR
        val retired =
            tenantDsl
                .current()
                .update(t)
                .set(t.STATE, AnchorState.RETIRED.name)
                .set(t.RETIRED_AT, utc(clock.instant()))
                .set(t.VERSION, anchor.version + 1)
                .where(t.ID.eq(anchor.id), t.STATE.eq(AnchorState.ACTIVE.name), t.VERSION.eq(anchor.version))
                .execute() == 1
        if (retired) {
            audit.record("signature.anchor.retired", OBJECT_TYPE, anchor.id.toString(), after = mapOf("sha256" to anchor.sha256))
            invalidation.invalidate(CACHE, tenantDsl.tenant())
        }
        return retired
    }

    private fun read(condition: org.jooq.Condition?): List<Anchor> =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE_TRUST_ANCHOR)
            .where(
                condition ?: org.jooq.impl.DSL
                    .noCondition(),
            ).orderBy(SIGNATURE_TRUST_ANCHOR.CREATED_AT, SIGNATURE_TRUST_ANCHOR.ID)
            .fetch { it.anchor() }

    private fun SignatureTrustAnchorRecord.anchor() =
        Anchor(
            id = id,
            kind = AnchorKind.valueOf(kind),
            root = root,
            subject = subject,
            sha256 = sha256,
            certificate = Certificates.decode(certificate),
            notBefore = notBefore.toInstant(),
            notAfter = notAfter.toInstant(),
            state = AnchorState.valueOf(state!!),
            version = version!!,
        )

    private fun utc(instant: Instant): OffsetDateTime = instant.atOffset(ZoneOffset.UTC)

    companion object {
        const val CACHE = "signature.anchors"
        const val OBJECT_TYPE = "signature.anchor"
        private const val ACTIVE = "active"
    }
}
