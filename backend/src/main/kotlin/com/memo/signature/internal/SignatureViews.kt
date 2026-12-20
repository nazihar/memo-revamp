package com.memo.signature.internal

import com.memo.common.web.Cursors
import com.memo.identity.UserSummaries
import com.memo.signature.AnchorKind
import com.memo.signature.SignableDocuments
import com.memo.signature.SignatureLevel
import com.memo.signature.SignatureRole
import com.memo.signature.SignatureStatus
import com.memo.signature.SignatureSubject
import com.memo.signature.SignatureSubjectKind
import com.memo.signature.SignerCredentials
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import java.security.cert.CertificateException
import java.time.Clock
import java.time.Instant
import java.util.Date
import java.util.UUID

/** A request as its readers and signers see it (design E06 §3 `GET /signatures/requests/{id}`). */
data class SignatureRequestView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    /** For `If-Match` on cancel (and sign, T4). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Long,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: SignatureRequestState,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val level: SignatureLevel,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: SignatureSubjectView,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val head: SignatureHeadView,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val slots: List<SignatureSlotView>,
    /** What the viewer may do: their slot, or an open one they may take, and whether they can sign it now. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mine: MySignatureView,
    /** The latest check of the head; null before the first. */
    val lastCheck: SignatureCheckView?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val openedAt: Instant,
    val closedAt: Instant?,
    /** Why a secretary cancelled it (CANCELLED only). */
    val cancelReason: String?,
    /** The request for the newer record version (SUPERSEDED only, when one opened). */
    val supersededBy: UUID?,
)

/** The document signed: its kind, id and a label without titles ("Minutes record v1, BRC 3/2026", "Extract BRC/2026/003"). */
data class SignatureSubjectView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: SignatureSubjectKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val label: String,
)

/** The newest signed revision (0: the source itself): what a signer signs next. */
data class SignatureHeadView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val revision: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val sha256: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val pages: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val bytes: Long,
)

data class SignatureSlotView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val ordinal: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val role: SignatureRole,
    /** Named, or the person who took the slot; null while it is open to any eligible secretary or officer. */
    val signer: SignaturePerson?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: SignatureSlotState,
    /** The claimed time (B-B has no trusted time, ADR-0077). */
    val signedAt: Instant?,
    /** FAILED: the code. */
    val error: String?,
    val certificate: SignatureCertificateView?,
    /** The latest check's status of this signature. */
    val status: SignatureStatus?,
)

data class SignaturePerson(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
)

data class SignatureCertificateView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val issuer: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val serial: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val notAfter: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val sha256: String,
    /** Issued by the test PKI: "Signed with test certificates". */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val test: Boolean,
)

/**
 * The viewer's part: [slotId] their slot (or an open one they may take), [canSign] whether they can sign it now, else
 * [reason]: `SIGNING_OFF`, `NOT_A_SIGNER`, `NOT_OPEN`, `ALREADY_SIGNED`, `BUSY`, `ALREADY_SIGNER`, `CANNOT_READ`, `NO_CERTIFICATE`,
 * `CERTIFICATE_NOT_VALID`.
 */
data class MySignatureView(
    val slotId: UUID?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val canSign: Boolean,
    val reason: String?,
)

data class SignatureCheckView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val revision: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val statuses: List<SignatureStatus>,
)

/** One of "my signatures" (design E06 §3 `GET /me/signatures`): ids, the role and the label; never a title. */
data class MySignatureItem(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val requestId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val slotId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val role: SignatureRole,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: SignatureSubjectView,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val openedAt: Instant,
)

data class MySignaturesPage(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<MySignatureItem>,
    /** Pass as `cursor` for the next page; null on the last. */
    val nextCursor: String?,
)

/**
 * The request views (design E06 §3), inside a tenant transaction: one request for its subject's readers and its signers,
 * a subject's requests for its readers (404 for anyone else, the same as for nothing), and the viewer's own waiting slots.
 */
@Component
class SignatureViews(
    private val store: SignatureRequestStore,
    private val documents: SignableRegistry,
    private val credentials: SignerCredentials,
    private val credentialStore: CredentialStore,
    private val users: UserSummaries,
    private val clock: Clock,
) {
    /** Request [id] for a reader of its subject or one of its signers; 404 otherwise. */
    fun view(id: UUID): SignatureRequestView {
        val row = store.find(id) ?: throw SignatureNotFoundException()
        val slots = store.slots(listOf(id))
        val docs = documents.of(row.subject.kind)
        val actor = actorOrNull()
        val signer = actor != null && slots.any { it.signerId == actor }
        val reads = docs.access(row.subject).read
        if (!signer && !reads) throw SignatureNotFoundException()
        return build(row, slots, docs, reads)
    }

    /** [subject]'s requests, the newest first, for its readers; 404 otherwise. */
    fun ofSubject(subject: SignatureSubject): List<SignatureRequestView> {
        val docs = documents.of(subject.kind)
        if (!docs.access(subject).read) throw SignatureNotFoundException()
        val rows = store.ofSubject(subject)
        val slots = store.slots(rows.map { it.id }).groupBy { it.requestId }
        return rows.map { build(it, slots[it.id].orEmpty(), docs) }
    }

    /** The viewer's slots in [state] of open requests, oldest first, a page of at most [limit] after [cursor]. */
    fun mine(
        state: SignatureSlotState,
        cursor: String?,
        limit: Int,
    ): MySignaturesPage {
        val actor = actorOrNull() ?: return MySignaturesPage(emptyList(), null)
        val rows = store.mine(actor, state, cursor?.let(Cursors::decode), limit + 1)
        val page = rows.take(limit)
        val sources = page.map { it.request.subject }.distinct().associateWith { documents.of(it.kind).source(it) }
        val items =
            page.mapNotNull { (slot, request) ->
                sources[request.subject]?.let { source ->
                    MySignatureItem(
                        requestId = request.id,
                        slotId = slot.id,
                        role = slot.role,
                        subject = SignatureSubjectView(request.subject.kind, request.subject.id, source.label),
                        meetingId = source.meetingId,
                        openedAt = request.openedAt,
                    )
                }
            }
        val next = if (rows.size > limit) page.last().slot.let { Cursors.encode(it.createdAt, it.id) } else null
        return MySignaturesPage(items, next)
    }

    private fun build(
        row: RequestRow,
        slots: List<SlotRow>,
        docs: SignableDocuments,
        reads: Boolean = true,
    ): SignatureRequestView {
        val source = docs.source(row.subject)
        val check = store.latestCheck(row.id)
        val names = users.names(slots.mapNotNull { it.signerId }.toSet())
        val certificates =
            slots
                .mapNotNull { it.credentialId }
                .distinct()
                .mapNotNull(credentialStore::find)
                .associateBy { it.id }
        return SignatureRequestView(
            id = row.id,
            version = row.version,
            state = row.state,
            level = row.level,
            subject = SignatureSubjectView(row.subject.kind, row.subject.id, source?.label.orEmpty()),
            head = SignatureHeadView(row.headRevision, row.headSha256, row.pages, row.headSizeBytes),
            slots =
                slots.map { slot ->
                    SignatureSlotView(
                        id = slot.id,
                        ordinal = slot.ordinal,
                        role = slot.role,
                        signer = slot.signerId?.let { SignaturePerson(it, names[it].orEmpty()) },
                        state = slot.state,
                        signedAt = slot.authorisedAt.takeIf { slot.state == SignatureSlotState.SIGNED },
                        error = slot.error,
                        certificate =
                            slot.credentialId?.let(certificates::get)?.let {
                                SignatureCertificateView(
                                    it.subject,
                                    it.issuer,
                                    it.serial,
                                    it.notAfter,
                                    it.sha256,
                                    it.anchorKind == AnchorKind.TEST,
                                )
                            },
                        status =
                            check
                                ?.results
                                ?.firstOrNull { r ->
                                    r.slot == slot.id || (r.field != null && r.field == slot.fieldName)
                                }?.status,
                    )
                },
            mine = mine(row, slots, docs, reads),
            lastCheck = check?.let { c -> SignatureCheckView(c.checkedAt, c.revision, c.results.map { it.status }) },
            openedAt = row.openedAt,
            closedAt = row.closedAt,
            cancelReason = row.cancelReason,
            supersededBy = row.supersededBy,
        )
    }

    /** The viewer's slot (named, else an open one they are eligible for) and whether they can sign it now. */
    private fun mine(
        row: RequestRow,
        slots: List<SlotRow>,
        docs: SignableDocuments,
        reads: Boolean,
    ): MySignatureView {
        val actor = actorOrNull() ?: return MySignatureView(null, false, SignatureRequestRules.NOT_A_SIGNER)
        val facts = slots.map { SlotFacts(it.id, it.signerId, it.state) }
        val named = slots.firstOrNull { it.signerId == actor }
        val open =
            named ?: slots.firstOrNull {
                it.signerId == null &&
                    it.state in setOf(SignatureSlotState.WAITING, SignatureSlotState.FAILED) &&
                    actor in docs.eligible(row.subject, it.role)
            }
        val reason =
            when {
                !credentials.enabled -> {
                    SignatureRequestService.SIGNING_OFF
                }

                open == null -> {
                    SignatureRequestRules.NOT_A_SIGNER
                }

                else -> {
                    SignatureRequestRules.refusal(row.state, facts.single { it.id == open.id }, actor, true, facts)
                        ?: if (reads) certificate(actor) else SignatureSigning.CANNOT_READ
                }
            }
        return MySignatureView(open?.id, reason == null, reason)
    }

    /** `NO_CERTIFICATE` or `CERTIFICATE_NOT_VALID` for [actor] now, or null when their certificate is good. */
    private fun certificate(actor: UUID): String? {
        val credential = credentials.credentialFor(actor) ?: return NO_CERTIFICATE
        val valid =
            runCatching { credential.chain.first().checkValidity(Date.from(clock.instant())) }
                .onFailure { if (it !is CertificateException) throw it }
                .isSuccess
        return if (valid) null else CERTIFICATE_NOT_VALID
    }

    companion object {
        const val NO_CERTIFICATE = "NO_CERTIFICATE"
        const val CERTIFICATE_NOT_VALID = "CERTIFICATE_NOT_VALID"
    }
}
