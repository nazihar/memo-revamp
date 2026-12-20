package com.memo.minutes.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.files.Files
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.ForumRole
import com.memo.forum.SigningPolicy
import com.memo.forum.SigningRole
import com.memo.meeting.Meetings
import com.memo.minutes.Decisions
import com.memo.minutes.Resolutions
import com.memo.signature.SignableDocuments
import com.memo.signature.SignableFile
import com.memo.signature.SignableSource
import com.memo.signature.SignatureRole
import com.memo.signature.SignatureSubject
import com.memo.signature.SignatureSubjectKind
import com.memo.signature.SlotPlan
import com.memo.signature.SubjectAccess
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The approved minutes' record versions as signable documents (Phase 5 E06, design E06 §2, §3; ADR-0077):
 *  - **source:** the version's PDF/A, labelled "Minutes record v1, BRC 3/2026"; ready once made and while it is the record
 *    of reference (the newest made version);
 *  - **slots:** the committee type's `minutes.signing.minutes` as pinned on the meeting: CHAIR named for the one who approved
 *    the version (the chair's confirmation, or a correction's approver), SECRETARY open;
 *  - **access:** reading the record itself (an empty redaction set, ADR-0066), and managing for `forums.manage` and the
 *    committee's secretaries not recused from any minuted item;
 *  - **eligible:** the secretaries in office not recused from any item; the chair (the vice-chair when the chair is
 *    recused), as the correction approver's rule.
 */
@Component
class RecordSignables(
    private val records: MinutesRecordStore,
    private val store: MinutesStore,
    private val approvals: MinutesApprovalStore,
    private val reading: MinutesRecordReading,
    private val people: MinutesPeople,
    private val directory: ForumDirectory,
    private val meetings: Meetings,
    private val files: Files,
    private val policy: Policy,
) : SignableDocuments {
    override val kinds = setOf(SignatureSubjectKind.MINUTES_RECORD)

    override fun source(subject: SignatureSubject): SignableSource? {
        val (record, meeting) = records.byId(subject.id)?.let { r -> meetings.find(r.meetingId)?.let { r to it } } ?: return null
        val committee = directory.forum(record.forumId)?.name.orEmpty()
        val newest = records.of(record.meetingId).firstOrNull { it.state == RecordState.READY }
        val name = meeting.label ?: committee
        return SignableSource(
            forumId = record.forumId,
            meetingId = record.meetingId,
            file = signableFile(files, record.fileId, record.fileVersionId, record.sha256, record.pages, record.sizeBytes),
            label = "Minutes record v${record.recordVersion}, $name",
            committee = committee,
            meetingDate = meeting.date(),
            meetingName = name,
            link = "/meetings/${record.meetingId}/minutes",
            ready = record.state == RecordState.READY && newest?.id == record.id,
        )
    }

    override fun slots(subject: SignatureSubject): List<SlotPlan> {
        val record = records.byId(subject.id) ?: return emptyList()
        val roles =
            store
                .find(record.meetingId)
                ?.policy
                ?.signing
                ?.minutes ?: SigningPolicy().minutes
        val approver = approvals.ofMeeting(record.meetingId).firstOrNull { it.id == record.approvalId }?.actorId
        return roles.mapNotNull { role ->
            when (role) {
                SigningRole.CHAIR -> SlotPlan(SignatureRole.CHAIR, approver)
                SigningRole.SECRETARY -> SlotPlan(SignatureRole.SECRETARY, null)
                SigningRole.ISSUER -> null
            }
        }
    }

    override fun access(subject: SignatureSubject): SubjectAccess {
        val record = records.byId(subject.id) ?: return SubjectAccess.NONE
        val read =
            runCatching {
                reading
                    .approvedReader(record.meetingId)
                    .set.redacted
                    .isEmpty()
            }.getOrElse { if (it is MinutesNotFoundException) false else throw it }
        val actor = actorOrNull()
        val manages =
            policy.allows(Permission.FORUMS_MANAGE) ||
                (actor != null && actor in people.secretaries(record.forumId) && actor !in people.recusedFromAny(record.meetingId))
        return SubjectAccess(read = read, manage = read && manages)
    }

    override fun eligible(
        subject: SignatureSubject,
        role: SignatureRole,
    ): Set<UUID> {
        val record = records.byId(subject.id) ?: return emptySet()
        return when (role) {
            SignatureRole.SECRETARY -> people.secretaries(record.forumId) - people.recusedFromAny(record.meetingId)
            SignatureRole.CHAIR -> setOfNotNull(store.find(record.meetingId)?.let(people::correctionApprover)?.userId)
            SignatureRole.ISSUER -> emptySet()
        }
    }
}

/**
 * Certified resolution extracts as signable documents (Phase 5 E06, design E06 §2, §3; the lead's Q2):
 *  - **source:** the extract's PDF/A, labelled "Extract BRC/2026/003"; ready once made;
 *  - **slots:** the committee type's `minutes.signing.extracts` as pinned on the meeting: ISSUER named for the secretary who
 *    issued it; CHAIR named for the chair in office, or the vice-chair when the chair is recused from the item (open when
 *    neither is able);
 *  - **access:** the extract's readers ([ResolutionExtracts.readable]: not recused from the item), and managing for
 *    `forums.manage` and the committee's secretaries not recused from the item;
 *  - **eligible:** the secretaries in office not recused from the item; the chair as above; the issuer.
 */
@Component
class ExtractSignables(
    private val extracts: MinutesExtractStore,
    private val readers: ResolutionExtracts,
    private val resolutions: Resolutions,
    private val decisions: Decisions,
    private val store: MinutesStore,
    private val people: MinutesPeople,
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val meetings: Meetings,
    private val files: Files,
    private val policy: Policy,
) : SignableDocuments {
    override val kinds = setOf(SignatureSubjectKind.RESOLUTION_EXTRACT)

    override fun source(subject: SignatureSubject): SignableSource? {
        val (extract, meeting) = extracts.find(subject.id)?.let { e -> meetings.find(e.meetingId)?.let { e to it } } ?: return null
        val committee = directory.forum(extract.forumId)?.name.orEmpty()
        val number = resolutions.find(extract.resolutionId)?.number.orEmpty()
        return SignableSource(
            forumId = extract.forumId,
            meetingId = extract.meetingId,
            file = signableFile(files, extract.fileId, extract.fileVersionId, extract.sha256, extract.pages, extract.sizeBytes),
            label = "Extract $number",
            committee = committee,
            meetingDate = meeting.date(),
            meetingName = meeting.label ?: committee,
            link = "/resolutions/${extract.resolutionId}",
            ready = extract.state == RecordState.READY,
        )
    }

    override fun slots(subject: SignatureSubject): List<SlotPlan> {
        val extract = extracts.find(subject.id) ?: return emptyList()
        return roles(extract).mapNotNull { role ->
            when (role) {
                SigningRole.ISSUER -> SlotPlan(SignatureRole.ISSUER, extract.issuedBy)
                SigningRole.CHAIR -> SlotPlan(SignatureRole.CHAIR, chair(extract))
                SigningRole.SECRETARY -> null
            }
        }
    }

    override fun access(subject: SignatureSubject): SubjectAccess {
        val extract = extracts.find(subject.id) ?: return SubjectAccess.NONE
        val read = readers.readable(extract.resolutionId)
        val actor = actorOrNull()
        val manages =
            policy.allows(Permission.FORUMS_MANAGE) ||
                (actor != null && actor in people.secretaries(extract.forumId) && actor !in recused(extract))
        return SubjectAccess(read = read, manage = read && manages)
    }

    override fun eligible(
        subject: SignatureSubject,
        role: SignatureRole,
    ): Set<UUID> {
        val extract = extracts.find(subject.id) ?: return emptySet()
        return when (role) {
            SignatureRole.SECRETARY -> people.secretaries(extract.forumId) - recused(extract)
            SignatureRole.CHAIR -> setOfNotNull(chair(extract))
            SignatureRole.ISSUER -> setOf(extract.issuedBy)
        }
    }

    /** The extract's signers as the committee type pinned on its meeting says (the minutes' copy of it once they exist). */
    private fun roles(extract: ExtractRow): List<SigningRole> {
        val pinned =
            store.find(extract.meetingId)?.policy ?: meetings.find(extract.meetingId)?.let { meeting ->
                directory.forum(extract.forumId)?.let { policies.version(it.typeId, meeting.typeVersion)?.minutes }
            }
        return (pinned?.signing ?: SigningPolicy()).extracts
    }

    /** The chair in office, or (the chair recused from the item, or none) the first vice-chair who is not; null when neither. */
    private fun chair(extract: ExtractRow): UUID? {
        val recused = recused(extract)
        val seats = directory.membersOn(extract.forumId)
        return seats.firstOrNull { it.role == ForumRole.CHAIR && it.userId !in recused }?.userId
            ?: seats
                .filter { it.role == ForumRole.VICE_CHAIR }
                .map { it.userId }
                .sorted()
                .firstOrNull { it !in recused }
    }

    /** Who is recused from the extract's item. */
    private fun recused(extract: ExtractRow): Set<UUID> {
        val item =
            resolutions.find(extract.resolutionId)?.let { decisions.find(it.decisionId) }?.itemId ?: return emptySet()
        return people.recusedOf(extract.meetingId)[item].orEmpty()
    }
}

/** The made file of a record or extract, with the lock date its stored version carries; null while it is not made. */
private fun signableFile(
    files: Files,
    fileId: UUID?,
    versionId: UUID?,
    sha256: String?,
    pages: Int?,
    sizeBytes: Long?,
): SignableFile? =
    if (fileId != null && versionId != null && sha256 != null) {
        pages?.let { p ->
            sizeBytes?.let { size -> SignableFile(fileId, versionId, sha256, p, size, files.version(versionId)?.retainUntil) }
        }
    } else {
        null
    }
