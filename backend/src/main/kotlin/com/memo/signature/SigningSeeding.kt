package com.memo.signature

import com.memo.signature.internal.CredentialImport
import com.memo.signature.internal.CredentialStore
import com.memo.signature.internal.TrustAnchors
import com.memo.signature.testpki.TestPki
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** A demo signer: the user, and the name and email their test certificate carries. */
data class SeedSigner(
    val userId: UUID,
    val name: String,
    val email: String,
)

/**
 * Test certificates for seeders (ADR-0077, Phase 5 Q3): the demo seeder's only way to the test PKI and the credential
 * import, which nothing else reaches (ArchUnit). Never called from requests. Inside a tenant transaction.
 */
@Service
class SigningSeeding(
    private val anchors: TrustAnchors,
    private val credentials: CredentialStore,
    private val import: CredentialImport,
    private val clock: Clock,
) {
    /**
     * Gives each of [signers] an ACTIVE test credential, filling gaps only: when every signer already holds one that chains
     * to an active anchor and stays valid for [RENEW_BEFORE], nothing changes and 0 is returned. Otherwise one new
     * [TestPki] run issues a root, an issuing CA and a certificate for every signer (so the demo keeps one test root to
     * trust in a reader); the two certificates become the tenant's TEST anchors, the earlier TEST anchors are retired
     * (validation still trusts them for the signatures made before), and each signer's earlier credential is retired by
     * the import. Returns how many credentials were issued.
     */
    fun ensureTestSigners(signers: List<SeedSigner>): Int {
        val now = clock.instant()
        val active = anchors.active()
        val activeIds = active.map { it.id }.toSet()
        val covered =
            credentials
                .active(signers.map { it.userId })
                .filter { it.anchorId in activeIds && it.notAfter.isAfter(now.plus(RENEW_BEFORE)) }
                .map { it.userId }
                .toSet()
        if (signers.all { it.userId in covered }) return 0
        val issued = TestPki.generate(signers.map { TestPki.Signer(it.name, it.email) }, now)
        active.filter { it.kind == AnchorKind.TEST }.forEach { anchors.retire(it) }
        anchors.add(issued.root, AnchorKind.TEST)
        anchors.add(issued.issuing, AnchorKind.TEST)
        issued.signers.zip(signers).forEach { (certificate, signer) ->
            import.import(signer.userId, certificate.chain, certificate.privateKey)
        }
        return signers.size
    }

    companion object {
        /** A demo credential this close to expiry is issued again (B-B signatures cannot be checked after it, ADR-0077). */
        val RENEW_BEFORE: Duration = Duration.ofDays(30)
    }
}
