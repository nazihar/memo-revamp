package com.memo.signature

import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.signature.internal.CredentialImport
import com.memo.signature.internal.CredentialStore
import com.memo.signature.internal.SignableRegistry
import com.memo.signature.internal.SignatureApplier
import com.memo.signature.internal.SignatureRequestState
import com.memo.signature.internal.SignatureRequestStore
import com.memo.signature.internal.SignatureSigning
import com.memo.signature.internal.SignatureSlotState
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
 * Test certificates and signed documents for seeders (ADR-0077, Phase 5 Q3): the demo seeder's only way to the test PKI and
 * the credential import, which nothing else reaches (ArchUnit). Never called from requests.
 */
@Service
class SigningSeeding(
    private val anchors: TrustAnchors,
    private val credentials: CredentialStore,
    private val import: CredentialImport,
    private val requests: SignatureRequests,
    private val store: SignatureRequestStore,
    private val documents: SignableRegistry,
    private val signing: SignatureSigning,
    private val applier: SignatureApplier,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) {
    /**
     * Gives each of [signers] an ACTIVE test credential, filling gaps only: when every signer already holds one that chains
     * to an active anchor and stays valid for [RENEW_BEFORE], nothing changes and 0 is returned. Otherwise one new
     * [TestPki] run issues a root, an issuing CA and a certificate for every signer (so the demo keeps one test root to
     * trust in a reader); the two certificates become the tenant's TEST anchors, the earlier TEST anchors are retired
     * (validation still trusts them for the signatures made before), and each signer's earlier credential is retired by
     * the import. Returns how many credentials were issued. Inside a tenant transaction.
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

    /**
     * [subject] signed by [signerId] (Phase 5 E06 T4, the demo's signed documents), filling gaps only: its request opened
     * when it has none (and it is made), the slot named for [signerId] or an open one they may take authorised without a
     * session, and the signature applied at once, as the job would. False when there is nothing to do: not made yet, signed
     * already, complete, or no slot of theirs. Outside a transaction, the tenant bound.
     */
    fun signForDemo(
        subject: SignatureSubject,
        signerId: UUID,
    ): Boolean {
        val target =
            transactions.inTenant(TenantContext.current()) {
                val all = store.ofSubject(subject)
                val request =
                    all.firstOrNull { it.state == SignatureRequestState.OPEN }
                        ?: if (all.none { it.state == SignatureRequestState.COMPLETE }) requests.open(subject)?.let(store::find) else null
                request?.let { row -> slotOf(row.id, subject, signerId)?.let { row.id to it } }
            } ?: return false
        applier.apply(target.first, target.second, last = true)
        return true
    }

    /** [signerId]'s slot of [requestId] to sign now, authorised; null when they have none (or signed it). */
    private fun slotOf(
        requestId: UUID,
        subject: SignatureSubject,
        signerId: UUID,
    ): UUID? {
        val slots = store.slots(listOf(requestId))
        val waiting = setOf(SignatureSlotState.WAITING, SignatureSlotState.FAILED)
        val slot =
            slots.firstOrNull { it.signerId == signerId && it.state in waiting }
                ?: slots
                    .takeIf { all -> all.none { it.signerId == signerId } }
                    ?.firstOrNull {
                        it.signerId == null &&
                            it.state == SignatureSlotState.WAITING &&
                            signerId in documents.of(subject.kind).eligible(subject, it.role)
                    }
        return slot?.id?.takeIf { signing.authoriseForSeed(requestId, it, signerId) }
    }

    companion object {
        /** A demo credential this close to expiry is issued again (B-B signatures cannot be checked after it, ADR-0077). */
        val RENEW_BEFORE: Duration = Duration.ofDays(30)
    }
}
