package com.memo.signature

import com.memo.common.events.TenantScopedEvent
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** What a signature request signs (design E06 §1.1): a minutes record version or a certified resolution extract. */
enum class SignatureSubjectKind {
    /** One version of a meeting's approved minutes record (a `minutes_record` id). */
    MINUTES_RECORD,

    /** One certified resolution extract (a `minutes_extract` id). */
    RESOLUTION_EXTRACT,
}

/** The capacity a slot is signed in (design E06 §1.1, §4.4). */
enum class SignatureRole {
    /** The chair: the confirmer of the minutes, or the committee's chair (the vice-chair when the chair is recused). */
    CHAIR,

    /** A secretary of the committee, not recused: an open slot any of them may take. */
    SECRETARY,

    /** The secretary who issued the extract. */
    ISSUER,
}

/** One document to be signed: its kind and id in the module that owns it. */
data class SignatureSubject(
    val kind: SignatureSubjectKind,
    val id: UUID,
)

/**
 * The document a request signs, as its owning module answers it (design E06 §2), without an access check: the source file
 * version and its hash, the lock date the signed revisions inherit, and what notices and lists may say of it. Never a title.
 */
data class SignableSource(
    val forumId: UUID,
    val meetingId: UUID,
    /** The made file; null while it is being made (or it failed). */
    val file: SignableFile?,
    /** "Minutes record v1, BRC 3/2026", "Extract BRC/2026/003": numbers only, never a title. */
    val label: String,
    /** The committee's name and the meeting's date, as the notices name them. */
    val committee: String,
    val meetingDate: LocalDate,
    /** The meeting's name ("BRC 3/2026"), for a notice's second line read by someone who may read the document now. */
    val meetingName: String,
    /** The page a notice opens (`/meetings/{id}/minutes`, `/resolutions/{id}`). */
    val link: String,
    /** Made, and (a record) the version of reference: a request may open on it. */
    val ready: Boolean,
)

/** The file a request signs: its version, SHA-256, size, and the object-lock date each signed revision inherits. */
data class SignableFile(
    val fileId: UUID,
    val fileVersionId: UUID,
    val sha256: String,
    val pages: Int,
    val sizeBytes: Long,
    val lockUntil: Instant?,
    /** veraPDF found it PDF/A-2u when it was made: each signed revision must stay so (signing cannot mend one that was not). */
    val compliant: Boolean = true,
)

/** One slot to open: its role, and the person named for it (null: open to [SignableDocuments.eligible]). */
data class SlotPlan(
    val role: SignatureRole,
    val signerId: UUID?,
)

/** What the actor may do with a subject now (design E06 §3): read it in full (its request, document and checks), manage it. */
data class SubjectAccess(
    val read: Boolean,
    val manage: Boolean,
) {
    companion object {
        val NONE = SubjectAccess(read = false, manage = false)
    }
}

/**
 * The SPI a module implements for the documents it lets be signed (design E06 §2; `minutes` for both kinds). Called inside
 * the caller's tenant transaction; [access] answers for the actor of the current request, by the rule of the page that
 * shows the document (for a minutes record: a reader with an empty redaction set, ADR-0066).
 */
interface SignableDocuments {
    /** The kinds this module answers for. */
    val kinds: Set<SignatureSubjectKind>

    /** [subject]'s source file and what may be said of it; null when it does not exist. */
    fun source(subject: SignatureSubject): SignableSource?

    /** The slots the committee's signing policy asks for, in order; empty when it lists no role for this kind. */
    fun slots(subject: SignatureSubject): List<SlotPlan>

    /** The actor's access to [subject] now. */
    fun access(subject: SignatureSubject): SubjectAccess

    /**
     * Who may take an open slot of [role] on [subject] now (and is told of it): in office, not recused, and reading the
     * document in full (the lead's rule, E06 T4: a signer must be able to read the exact document they sign).
     */
    fun eligible(
        subject: SignatureSubject,
        role: SignatureRole,
    ): Set<UUID>

    /** Which of [candidates] read [subject] in full now, by its own rule (a recused or restricted reader does not). */
    fun readers(
        subject: SignatureSubject,
        candidates: Set<UUID>,
    ): Set<UUID>

    /**
     * Whom a manager may name for an open slot (E06 T4: one nobody eligible is left for): the committee's people in office
     * who read [subject] in full now.
     */
    fun nameable(subject: SignatureSubject): Set<UUID>
}

/**
 * Signature requests (design E06 §1.2, §2), for the modules that own signable documents, inside their transaction. The
 * dependency runs from those modules to `signature` only.
 */
interface SignatureRequests {
    /**
     * Opens a request on [subject] as the system (its record version or extract just became READY): only when signing is on,
     * the subject is ready, its policy lists roles and no live request exists. Audited, the signers told. Returns the new
     * request's id, or null when none opened.
     */
    fun open(subject: SignatureSubject): UUID?

    /** Closes [previous]'s OPEN request as SUPERSEDED by the request [by] (if any), its waiting slots void. Audited. */
    fun supersede(
        previous: SignatureSubject,
        by: UUID?,
    )

    /** Whether [subject] has a COMPLETE request: every slot signed. */
    fun fullySigned(subject: SignatureSubject): Boolean
}

/** A request was opened (design E06 §2), in its transaction. Ids only (ADR-0017). */
data class SignatureRequestOpened(
    override val tenantId: UUID,
    val requestId: UUID,
    val subjectKind: SignatureSubjectKind,
    val subjectId: UUID,
) : TenantScopedEvent

/** A signature was applied: [revision] of the request's document is stored (design E06 §2; the signing job). Ids only. */
data class DocumentSigned(
    override val tenantId: UUID,
    val requestId: UUID,
    val slotId: UUID,
    val revision: Int,
    val subjectKind: SignatureSubjectKind,
    val subjectId: UUID,
) : TenantScopedEvent

/** A request's last slot was signed (design E06 §2; published by the signing job, T4). Ids only. */
data class SignatureRequestCompleted(
    override val tenantId: UUID,
    val requestId: UUID,
    val subjectKind: SignatureSubjectKind,
    val subjectId: UUID,
) : TenantScopedEvent
