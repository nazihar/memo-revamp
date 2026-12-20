package com.memo.minutes.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.files.Files
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.ForumRole
import com.memo.forum.ForumSeat
import com.memo.forum.SigningPolicy
import com.memo.forum.SigningRole
import com.memo.meeting.MeetingViewers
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
 *  - **readers** (the lead's rule, E06 T4: a signer must be able to read the exact document they sign): the minutes'
 *    readers whose redaction set is empty (ADR-0066), so nobody recused from any item or restricted from one;
 *  - **slots:** the committee type's `minutes.signing.minutes` as pinned on the meeting: CHAIR named for the first reader
 *    of the approver of the version (the chair's confirmation, or a correction's approver), the chair in office and the
 *    vice-chairs, and left open when none reads it; SECRETARY open;
 *  - **access:** reading the record itself, and managing for `forums.manage` and the committee's secretaries not recused
 *    from any minuted item;
 *  - **eligible:** the secretaries in office who read it; for CHAIR, the person the slot would be named for now;
 *  - **nameable:** the committee's people in office who read it.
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
            file = record.run { signableFile(files, fileId, fileVersionId, sha256, pages, sizeBytes, compliant) },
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
        val row = store.find(record.meetingId)
        val roles = row?.policy?.signing?.minutes ?: SigningPolicy().minutes
        return roles.mapNotNull { role ->
            when (role) {
                SigningRole.CHAIR -> SlotPlan(SignatureRole.CHAIR, row?.let { chair(record, it) })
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
        val (record, row) = rowOf(subject) ?: return emptySet()
        return when (role) {
            SignatureRole.SECRETARY -> fullReaders(row, people.secretaries(record.forumId))
            SignatureRole.CHAIR -> setOfNotNull(chair(record, row))
            SignatureRole.ISSUER -> emptySet()
        }
    }

    override fun readers(
        subject: SignatureSubject,
        candidates: Set<UUID>,
    ): Set<UUID> {
        val record = records.byId(subject.id) ?: return emptySet()
        return store.find(record.meetingId)?.let { fullReaders(it, candidates) }.orEmpty()
    }

    override fun nameable(subject: SignatureSubject): Set<UUID> {
        val (record, row) = rowOf(subject) ?: return emptySet()
        return fullReaders(row, directory.membersOn(record.forumId).map { it.userId }.toSet())
    }

    /** The record version [subject] and its minutes; null when either is gone. */
    private fun rowOf(subject: SignatureSubject): Pair<RecordRow, MinutesRow>? =
        records.byId(subject.id)?.let { record -> store.find(record.meetingId)?.let { record to it } }

    /**
     * Who signs [record] as the chair: the first of its approver, the chair in office and the vice-chairs who reads the full
     * record now (the vice-chair when the chair is recused from any item, as for extracts); null when none does.
     */
    private fun chair(
        record: RecordRow,
        row: MinutesRow,
    ): UUID? {
        val approver = approvals.ofMeeting(record.meetingId).firstOrNull { it.id == record.approvalId }?.actorId
        val candidates = (listOfNotNull(approver) + chairAndVices(directory.membersOn(record.forumId))).distinct()
        val readers = fullReaders(row, candidates.toSet())
        return candidates.firstOrNull { it in readers }
    }

    /**
     * Which of [candidates] read [row]'s approved record in full now: readers of the minutes (an officer, a member, someone
     * asked; the confirmer) whose redaction set is empty, read together.
     */
    private fun fullReaders(
        row: MinutesRow,
        candidates: Set<UUID>,
    ): Set<UUID> {
        if (candidates.isEmpty() || row.state != MinutesStage.APPROVED) return emptySet()
        val kinds = people.readers(row) + listOfNotNull(people.confirmer(row)?.userId).associateWith { ReaderKind.OFFICER }
        val readers = candidates.filter { it in kinds }.associateWith { kinds[it] }
        return if (readers.isEmpty()) {
            emptySet()
        } else {
            people
                .setsOf(row, readers)
                .filterValues { it.redacted.isEmpty() }
                .keys
        }
    }
}

/**
 * Certified resolution extracts as signable documents (Phase 5 E06, design E06 §2, §3; the lead's Q2):
 *  - **source:** the extract's PDF/A, labelled "Extract BRC/2026/003"; ready once made;
 *  - **readers** (E06 T4, a signer reads what they sign): the committee's officers in office (the chair, the vice-chairs,
 *    the secretaries) who see the extract's item in full and are not recused from it;
 *  - **slots:** the committee type's `minutes.signing.extracts` as pinned on the meeting: ISSUER named for the secretary who
 *    issued it while they read it; CHAIR named for the first reader of the chair in office and the vice-chairs (the
 *    vice-chair when the chair is recused from the item); each left open when nobody reads it;
 *  - **access:** the extract's readers ([ResolutionExtracts.readable]: not recused from the item) and the readers above,
 *    and managing for `forums.manage` and the committee's secretaries not recused from the item;
 *  - **eligible:** the secretaries in office who read it; the chair as above; the issuer while they read it;
 *  - **nameable:** the readers above.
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
    private val viewers: MeetingViewers,
    private val sight: MinutesAccess,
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
            file = extract.run { signableFile(files, fileId, fileVersionId, sha256, pages, sizeBytes, compliant) },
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
                SigningRole.ISSUER -> SlotPlan(SignatureRole.ISSUER, extract.issuedBy.takeIf { it in fullReaders(extract, setOf(it)) })
                SigningRole.CHAIR -> SlotPlan(SignatureRole.CHAIR, chair(extract))
                SigningRole.SECRETARY -> null
            }
        }
    }

    override fun access(subject: SignatureSubject): SubjectAccess {
        val extract = extracts.find(subject.id) ?: return SubjectAccess.NONE
        val actor = actorOrNull()
        val read = readers.readable(extract.resolutionId) || (actor != null && actor in fullReaders(extract, setOf(actor)))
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
            SignatureRole.SECRETARY -> fullReaders(extract, people.secretaries(extract.forumId))
            SignatureRole.CHAIR -> setOfNotNull(chair(extract))
            SignatureRole.ISSUER -> fullReaders(extract, setOf(extract.issuedBy))
        }
    }

    override fun readers(
        subject: SignatureSubject,
        candidates: Set<UUID>,
    ): Set<UUID> = extracts.find(subject.id)?.let { fullReaders(it, candidates) }.orEmpty()

    override fun nameable(subject: SignatureSubject): Set<UUID> {
        val extract = extracts.find(subject.id) ?: return emptySet()
        return fullReaders(extract, directory.membersOn(extract.forumId).map { it.userId }.toSet())
    }

    /** The extract's signers as the committee type pinned on its meeting says (the minutes' copy of it once they exist). */
    private fun roles(extract: ExtractRow): List<SigningRole> {
        val pinned =
            store.find(extract.meetingId)?.policy ?: meetings.find(extract.meetingId)?.let { meeting ->
                directory.forum(extract.forumId)?.let { policies.version(it.typeId, meeting.typeVersion)?.minutes }
            }
        return (pinned?.signing ?: SigningPolicy()).extracts
    }

    /** The first of the chair in office and the vice-chairs who reads the extract (not recused from its item); null when none. */
    private fun chair(extract: ExtractRow): UUID? {
        val candidates = chairAndVices(directory.membersOn(extract.forumId))
        val readers = fullReaders(extract, candidates.toSet())
        return candidates.firstOrNull { it in readers }
    }

    /** Which of [candidates] read [extract] in full: officers in office who see its item in full and are not recused from it. */
    private fun fullReaders(
        extract: ExtractRow,
        candidates: Set<UUID>,
    ): Set<UUID> {
        val item = itemOf(extract) ?: return emptySet()
        val officers =
            directory
                .membersOn(extract.forumId)
                .filter { it.role in OFFICER_SEATS }
                .map { it.userId }
                .toSet()
        val asked = candidates.filter { it in officers }
        return if (asked.isEmpty()) {
            emptySet()
        } else {
            viewers
                .ofUsers(extract.meetingId, asked.associateWith { false })
                .filterValues { view -> item !in view.recused && sight.sight(view, item) == DecisionSight.FULL }
                .keys
        }
    }

    /** Who is recused from the extract's item. */
    private fun recused(extract: ExtractRow): Set<UUID> {
        val item = itemOf(extract) ?: return emptySet()
        return people.recusedOf(extract.meetingId)[item].orEmpty()
    }

    private fun itemOf(extract: ExtractRow): UUID? = resolutions.find(extract.resolutionId)?.let { decisions.find(it.decisionId) }?.itemId
}

/** The officers who may read and sign an extract. */
private val OFFICER_SEATS = setOf(ForumRole.CHAIR, ForumRole.VICE_CHAIR, ForumRole.SECRETARY)

/** The chair in office, then the vice-chairs in id order: who signs as the chair, the first able. */
private fun chairAndVices(seats: List<ForumSeat>): List<UUID> =
    seats.filter { it.role == ForumRole.CHAIR }.map { it.userId } +
        seats
            .filter { it.role == ForumRole.VICE_CHAIR }
            .map { it.userId }
            .sorted()

/** The made file of a record or extract, with the lock date its stored version carries; null while it is not made. */
private fun signableFile(
    files: Files,
    fileId: UUID?,
    versionId: UUID?,
    sha256: String?,
    pages: Int?,
    sizeBytes: Long?,
    compliant: Boolean?,
): SignableFile? =
    if (fileId != null && versionId != null && sha256 != null) {
        pages?.let { p ->
            sizeBytes?.let { size ->
                SignableFile(fileId, versionId, sha256, p, size, files.version(versionId)?.retainUntil, compliant == true)
            }
        }
    } else {
        null
    }
