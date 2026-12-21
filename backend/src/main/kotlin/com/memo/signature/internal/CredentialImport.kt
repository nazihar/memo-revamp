package com.memo.signature.internal

import com.memo.audit.AuditLog
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantDsl
import com.memo.identity.UserAccounts
import com.memo.identity.UserId
import com.memo.signature.SigningAlgorithm
import org.springframework.stereotype.Component
import java.security.GeneralSecurityException
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.cert.CertPathValidator
import java.security.cert.CertPathValidatorException
import java.security.cert.CertificateExpiredException
import java.security.cert.CertificateFactory
import java.security.cert.CertificateNotYetValidException
import java.security.cert.PKIXCertPathValidatorResult
import java.security.cert.PKIXParameters
import java.security.cert.TrustAnchor
import java.security.cert.X509Certificate
import java.time.Clock
import java.util.Date
import java.util.Locale
import java.util.UUID

/** Why an import was refused (design §1.1). */
enum class ImportRefusal {
    /** No such user in the tenant. */
    UNKNOWN_USER,

    /** The certificate's SAN email is not the user's. */
    EMAIL_MISMATCH,

    /** The certificate lacks key usage nonRepudiation. */
    NO_NON_REPUDIATION,

    /** The certificate is not valid now (expired or not yet valid). */
    NOT_VALID_NOW,

    /** The chain does not reach one of the tenant's active anchors. */
    UNTRUSTED_CHAIN,

    /** The private key does not belong to the certificate, or is of a kind the signing core does not use. */
    KEY_MISMATCH,
}

class CredentialImportException(
    val refusal: ImportRefusal,
) : IllegalArgumentException("The signing credential was refused: $refusal")

/**
 * Imports a user's certificate chain and private key as their ACTIVE credential (ADR-0077's `software` provider), inside a
 * tenant transaction. Reached only from the seeding facade (the demo seeder) and tests (ArchUnit): Phase 5 imports test
 * certificates only. Checks that the SAN email is the user's, that the certificate carries nonRepudiation and is valid
 * now, that its chain reaches an active anchor of the tenant (PKIX, revocation not checked: no CA is connected) and that
 * the key is the certificate's. The user's earlier credential is retired; the key is wrapped by the KEK (ADR-0028
 * amendment) under the new credential's id.
 */
@Component
class CredentialImport(
    private val store: CredentialStore,
    private val anchors: TrustAnchors,
    private val keys: SigningKeys,
    private val accounts: UserAccounts,
    private val audit: AuditLog,
    private val ids: IdGenerator,
    private val clock: Clock,
    private val tenantDsl: TenantDsl,
) {
    private val random = SecureRandom()

    /** [chain] starts with the user's certificate and goes up to (and may include) the root. */
    fun import(
        userId: UUID,
        chain: List<X509Certificate>,
        privateKey: PrivateKey,
    ): CredentialRow {
        require(chain.isNotEmpty()) { "a credential needs its certificate" }
        val certificate = chain.first()
        val user = accounts.find(UserId(userId)) ?: refuse(ImportRefusal.UNKNOWN_USER)
        if (Certificates.emails(certificate).none { normalise(it) == normalise(user.email) }) refuse(ImportRefusal.EMAIL_MISMATCH)
        if (!Certificates.nonRepudiation(certificate)) refuse(ImportRefusal.NO_NON_REPUDIATION)
        val now = clock.instant()
        try {
            certificate.checkValidity(Date.from(now))
        } catch (_: CertificateExpiredException) {
            refuse(ImportRefusal.NOT_VALID_NOW)
        } catch (_: CertificateNotYetValidException) {
            refuse(ImportRefusal.NOT_VALID_NOW)
        }
        val anchor = reachedAnchor(chain, Date.from(now))
        if (!keyMatches(certificate, privateKey)) refuse(ImportRefusal.KEY_MISMATCH)

        store.active(userId)?.let { earlier ->
            if (store.retire(earlier, now)) {
                audit.record(
                    "signature.credential.retired",
                    OBJECT_TYPE,
                    earlier.id.toString(),
                    after = mapOf("userId" to userId.toString()),
                )
            }
        }
        val id = ids.next()
        val row =
            CredentialRow(
                id = id,
                userId = userId,
                anchorId = anchor.id,
                anchorKind = anchor.kind,
                subject = Certificates.name(certificate.subjectX500Principal),
                issuer = Certificates.name(certificate.issuerX500Principal),
                serial = Certificates.serial(certificate),
                email = Certificates.emails(certificate).first { normalise(it) == normalise(user.email) },
                sha256 = Certificates.sha256(certificate),
                chain = chain,
                notBefore = certificate.notBefore.toInstant(),
                notAfter = certificate.notAfter.toInstant(),
                state = CredentialState.ACTIVE,
                version = 0,
            )
        store.insert(NewCredential(row, keys.wrap(tenantDsl.tenant(), id, privateKey), now))
        audit.record(
            "signature.credential.imported",
            OBJECT_TYPE,
            id.toString(),
            after =
                mapOf(
                    "userId" to userId.toString(),
                    "anchorId" to anchor.id.toString(),
                    "kind" to anchor.kind.name,
                    "certificateSha256" to row.sha256,
                    "notAfter" to row.notAfter.toString(),
                ),
        )
        return row
    }

    /** The active anchor [chain] reaches (PKIX, without revocation); the anchors themselves are left out of the path. */
    private fun reachedAnchor(
        chain: List<X509Certificate>,
        at: Date,
    ): Anchor {
        val active = anchors.active()
        if (active.isEmpty()) refuse(ImportRefusal.UNTRUSTED_CHAIN)
        val anchorShas = active.map { it.sha256 }.toSet()
        val path = chain.takeWhile { Certificates.sha256(it) !in anchorShas }
        if (path.isEmpty()) refuse(ImportRefusal.UNTRUSTED_CHAIN)
        val parameters =
            PKIXParameters(active.map { TrustAnchor(it.certificate, null) }.toSet()).apply {
                isRevocationEnabled = false
                date = at
            }
        val result =
            try {
                CertPathValidator
                    .getInstance("PKIX")
                    .validate(CertificateFactory.getInstance("X.509").generateCertPath(path), parameters) as PKIXCertPathValidatorResult
            } catch (_: CertPathValidatorException) {
                refuse(ImportRefusal.UNTRUSTED_CHAIN)
            }
        val reached = Certificates.sha256(result.trustAnchor.trustedCert)
        return active.first { it.sha256 == reached }
    }

    private fun keyMatches(
        certificate: X509Certificate,
        privateKey: PrivateKey,
    ): Boolean =
        try {
            val algorithm = SigningAlgorithm.forKey(certificate.publicKey)
            val challenge = ByteArray(CHALLENGE_BYTES).also(random::nextBytes)
            val signature =
                algorithm.newSignature().run {
                    initSign(privateKey)
                    update(challenge)
                    sign()
                }
            algorithm.newSignature().run {
                initVerify(certificate.publicKey)
                update(challenge)
                verify(signature)
            }
        } catch (_: GeneralSecurityException) {
            false
        } catch (_: IllegalArgumentException) {
            false
        }

    private fun refuse(refusal: ImportRefusal): Nothing = throw CredentialImportException(refusal)

    private fun normalise(email: String): String = email.trim().lowercase(Locale.ROOT)

    companion object {
        const val OBJECT_TYPE = "signature.credential"
        private const val CHALLENGE_BYTES = 32
    }
}
