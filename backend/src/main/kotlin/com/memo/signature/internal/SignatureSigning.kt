package com.memo.signature.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.StepUpCheck
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.web.FieldProblem
import com.memo.common.web.RefusedException
import com.memo.common.web.refuseIf
import com.memo.identity.SecurityLimit
import com.memo.identity.SecuritySettings
import com.memo.signature.SignableDocuments
import com.memo.signature.SignerCredential
import com.memo.signature.SignerCredentials
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.security.cert.CertificateException
import java.time.Clock
import java.time.Duration
import java.time.temporal.ChronoUnit
import java.util.Date
import java.util.UUID

/**
 * Signing a slot and naming a signer (design E06 §1.3, §3; the lead's rule, E06 T4), inside a tenant transaction with the
 * request locked, so two authorisations of one request are written one after the other.
 *
 * **Sign** (`POST …/sign`), in this order: 404 for someone who neither reads the document nor holds a slot of the request;
 * 409 `SIGNING_OFF`; 404 for an unknown slot; 412 when the request moved on; the slot rules (403 `NOT_A_SIGNER`, 409
 * `NOT_OPEN`, `ALREADY_SIGNED`, `BUSY`, `ALREADY_SIGNER`); 403 `CANNOT_READ` when the signer cannot read the document in full
 * now (a late declaration changes it: checked at every sign, not only when the request opened); 409 `HEAD_CHANGED` unless
 * they saw the head; 409 `NO_CERTIFICATE`, `CERTIFICATE_NOT_VALID` ([SigningCertificateCheck]: not valid now, no
 * nonRepudiation, or not chaining to an active anchor), before the step-up, so nobody confirms it is them for a signature
 * that cannot be made (PR #404 review); the step-up in the approval window (401). Then the slot is APPLYING with
 * ADR-0051's evidence, audited `signature.sign.authorised`, and the `signature-apply` job scheduled.
 *
 * **Name** (`POST …/slots/{slotId}/signer`): a manager names someone for an open slot (one nobody eligible is left for), or
 * names someone else for a waiting slot whose signer can no longer read the document (a late declaration; the lead, E06 T5):
 * someone of the committee in office who reads the document in full (422 `userId` `NOT_ELIGIBLE`) and holds no other slot
 * (409 `ALREADY_SIGNER`); 409 `SLOT_TAKEN` for a slot under way or signed, or named for someone who still reads it. Audited
 * `signature.slot.named` (the earlier signer as `before`); the person told.
 */
@Service
class SignatureSigning(
    private val store: SignatureRequestStore,
    private val signing: SigningStore,
    private val documents: SignableRegistry,
    private val credentials: SignerCredentials,
    private val certificates: SigningCertificateCheck,
    private val evidence: SigningEvidence,
    private val stepUp: StepUpCheck,
    private val security: SecuritySettings,
    private val jobs: SignatureJobs,
    private val notifier: SignatureNotifier,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    /** The actor signs [slotId] of request [id] at [expectedVersion], having seen [expectedHead]; the slot's id. */
    fun sign(
        id: UUID,
        slotId: UUID,
        expectedHead: String,
        expectedVersion: Long,
    ): UUID {
        val actor = actorOrNull() ?: notFound()
        val row = store.lock(id) ?: notFound()
        val docs = documents.of(row.subject.kind)
        val slots = store.slots(listOf(id))
        val reads = docs.access(row.subject).read
        if (!reads && slots.none { it.signerId == actor }) notFound()
        refuseIf(!credentials.enabled, SignatureRequestService.SIGNING_OFF) { "Signing is switched off on this installation." }
        val slot = slots.firstOrNull { it.id == slotId } ?: notFound()
        if (row.version != expectedVersion) throw ConcurrentModificationException("signature request $id", expectedVersion)
        refuseSlot(row, slot, slots, actor, docs)
        if (!reads) forbidden(CANNOT_READ, "You cannot read all of this document, so you cannot sign it.")
        refuseIf(
            expectedHead.lowercase() != row.headSha256,
            HEAD_CHANGED,
        ) { "The document has changed since you opened it. Read it again." }
        val credential = credentials.credentialFor(actor) ?: refused(NO_CERTIFICATE, "You have no signing certificate.")
        refuseIf(!certificates.usable(credential), CERTIFICATE_NOT_VALID) { "Your signing certificate cannot be used now." }
        stepUp.require(Duration.ofMinutes(security.int(SecurityLimit.APPROVAL_STEP_UP_MINUTES).toLong()))
        authorise(row, slot, actor, credential)
        return slot.id
    }

    /** A manager names [userId] for open slot [slotId] of request [id]; the slot's id. */
    fun name(
        id: UUID,
        slotId: UUID,
        userId: UUID,
    ): UUID {
        val row = store.lock(id) ?: notFound()
        val docs = documents.of(row.subject.kind)
        val access = docs.access(row.subject)
        if (!access.read) notFound()
        if (!access.manage) forbidden("NOT_A_MANAGER", "Only a secretary of the committee asks for and cancels signatures.")
        SignatureRequestRules.requireOpen(row.state)
        val slots = store.slots(listOf(id))
        val slot = slots.firstOrNull { it.id == slotId } ?: notFound()
        val named = slot.signerId
        val stillReads = named != null && named in docs.readers(row.subject, setOf(named))
        refuseIf(slot.state != SignatureSlotState.WAITING || stillReads, SLOT_TAKEN) { "This signature is already someone's." }
        if (userId !in docs.nameable(row.subject)) {
            throw SignatureRejectedException(
                listOf(FieldProblem("userId", "NOT_ELIGIBLE", "Choose someone who can read the whole document.")),
            )
        }
        refuseIf(slots.any { it.signerId == userId }, SignatureRequestRules.ALREADY_SIGNER) { "They already sign this document." }
        check(signing.name(slot, userId)) { "the open slot moved on" }
        audit.record(
            "signature.slot.named",
            SignatureRequestService.OBJECT_TYPE,
            id.toString(),
            before = named?.let { mapOf("slotId" to slotId.toString(), "signerId" to it.toString()) },
            after = mapOf("slotId" to slotId.toString(), "role" to slot.role.name, "signerId" to userId.toString()),
        )
        docs.source(row.subject)?.let { notifier.requested(row, listOf(slot.copy(signerId = userId)), it, except = actorOrNull()) }
        return slot.id
    }

    /**
     * The demo seeder authorises [slotId] of request [id] for [signerId] (Phase 5 E06 T4): no session, so the evidence
     * records no factors and no step-up is asked; the job is left to the caller. Whether it did. Inside a tenant transaction.
     */
    fun authoriseForSeed(
        id: UUID,
        slotId: UUID,
        signerId: UUID,
    ): Boolean {
        val row = store.lock(id)?.takeIf { !it.state.closed }
        val slot =
            row?.let {
                store.slots(listOf(id)).firstOrNull {
                    it.id == slotId && it.state in setOf(SignatureSlotState.WAITING, SignatureSlotState.FAILED)
                }
            }
        val credential = slot?.let { credentials.credentialFor(signerId)?.takeIf(certificates::usable) }
        if (row == null || slot == null || credential == null) return false
        authorise(row, slot, signerId, credential, schedule = false)
        return true
    }

    private fun refuseSlot(
        row: RequestRow,
        slot: SlotRow,
        slots: List<SlotRow>,
        actor: UUID,
        docs: SignableDocuments,
    ) {
        val facts = slots.map { SlotFacts(it.id, it.signerId, it.state) }
        val eligible = slot.signerId == null && actor in docs.eligible(row.subject, slot.role)
        when (val refusal = SignatureRequestRules.refusal(row.state, facts.single { it.id == slot.id }, actor, eligible, facts)) {
            null -> Unit
            SignatureRequestRules.NOT_A_SIGNER -> throw ForbiddenException(null, refusal, "This signature is not yours to give.")
            else -> throw RefusedException(refusal, REFUSALS[refusal] ?: "This signature cannot be given now.")
        }
    }

    /** [slot] APPLYING for [actor] with [credential] and their evidence now; audited; the job scheduled. */
    private fun authorise(
        row: RequestRow,
        slot: SlotRow,
        actor: UUID,
        credential: SignerCredential,
        schedule: Boolean = true,
    ) {
        val at = clock.instant().truncatedTo(ChronoUnit.MICROS)
        val certificate = Certificates.sha256(credential.chain.first())
        val what =
            mapOf(
                "requestId" to row.id.toString(),
                "slotId" to slot.id.toString(),
                "role" to slot.role.name,
                "signerId" to actor.toString(),
                "credentialId" to credential.id.toString(),
                "certificateSha256" to certificate,
                "headRevision" to row.headRevision,
                "headSha256" to row.headSha256,
                "authorisedAt" to at.toString(),
            )
        val proof = evidence.of(at, what)
        val json = evidence.canonical(proof)
        val hash = evidence.chained(json, null)
        check(signing.authorise(slot, Authorisation(actor, credential.id, certificate, at, json, hash))) { "the locked slot moved on" }
        @Suppress("UNCHECKED_CAST")
        val age = (proof["authentication"] as Map<String, Any?>)["stepUpAgeSeconds"]
        audit.record(
            "signature.sign.authorised",
            SignatureRequestService.OBJECT_TYPE,
            row.id.toString(),
            after =
                mapOf(
                    "slotId" to slot.id.toString(),
                    "role" to slot.role.name,
                    "evidenceSha256" to hash,
                    "stepUpAgeSeconds" to age,
                    "certificateSha256" to certificate,
                    "headRevision" to row.headRevision,
                    "headSha256" to row.headSha256,
                ),
        )
        if (schedule) jobs.apply(row.id, slot.id, slot.version + 1)
    }

    companion object {
        const val CANNOT_READ = "CANNOT_READ"
        const val HEAD_CHANGED = "HEAD_CHANGED"
        const val NO_CERTIFICATE = SignatureViews.NO_CERTIFICATE
        const val CERTIFICATE_NOT_VALID = SignatureViews.CERTIFICATE_NOT_VALID
        const val SLOT_TAKEN = "SLOT_TAKEN"

        private val REFUSALS =
            mapOf(
                SignatureRequestRules.NOT_OPEN to "These signatures are closed: nothing more can be done on them.",
                SignatureRequestRules.ALREADY_SIGNED to "This signature has been given.",
                SignatureRequestRules.BUSY to "This signature is being applied.",
                SignatureRequestRules.ALREADY_SIGNER to "You already sign this document in another capacity.",
            )
    }
}

private fun notFound(): Nothing = throw SignatureNotFoundException()

private fun forbidden(
    code: String,
    message: String,
): Nothing = throw ForbiddenException(null, code, message)

private fun refused(
    code: String,
    message: String,
): Nothing = throw RefusedException(code, message)

/**
 * Whether a signer's certificate can sign now (design E06 §1.3): valid now, with nonRepudiation, chaining to one of the
 * tenant's active anchors. One rule for signing and for the request view's `mine` (PR #404 review), so `canSign` is true
 * only when signing would accept the certificate. Inside a tenant transaction.
 */
@Component
class SigningCertificateCheck(
    private val anchors: TrustAnchors,
    private val clock: Clock,
) {
    fun usable(credential: SignerCredential): Boolean {
        val certificate = credential.chain.first()
        val valid =
            runCatching { certificate.checkValidity(Date.from(clock.instant())) }
                .onFailure { if (it !is CertificateException) throw it }
                .isSuccess
        if (!valid || !Certificates.nonRepudiation(certificate)) return false
        val active = anchors.active().map { it.sha256 }.toSet()
        return credential.chain.any { Certificates.sha256(it) in active }
    }

    /** `NO_CERTIFICATE` without [credential], `CERTIFICATE_NOT_VALID` when it is not [usable], else null. */
    fun refusal(credential: SignerCredential?): String? =
        when {
            credential == null -> SignatureViews.NO_CERTIFICATE
            !usable(credential) -> SignatureViews.CERTIFICATE_NOT_VALID
            else -> null
        }
}
