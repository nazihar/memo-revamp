package com.memo.memo.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.Clearances
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Policy
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.files.FileInfo
import com.memo.files.FilePurpose
import com.memo.files.Files
import com.memo.files.RenditionKind
import com.memo.files.StorageClass
import com.memo.notification.NotificationKind
import com.memo.tenancy.TenantSettings
import com.memo.workflow.ActionEntry
import com.memo.workflow.WorkflowQueries
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** The note sheet of a memo as read: its entries, the remarks made before E03 (from the actions), and their files. */
data class NoteSheet(
    val memo: Memo,
    val notes: List<MemoNote>,
    /** Actions with a plain remark and no entry of their own (before E03), or with comments and no remark, oldest first. */
    val legacy: List<ActionEntry>,
    val files: Map<UUID, List<UUID>>,
    /** The comments sent with a decision or a note (item 2), in the order they were sent. */
    val comments: List<SentComment> = emptyList(),
)

/**
 * The note sheet (ADR-0049, design E03 §4): append-only entries in `noteDoc/v1`. Readers comment while the memo is not
 * closed (copy recipients only when the tenant allows it, unit readers never); authors correct their own entries by a
 * new entry; a decision's remark is written with its action, in the same transaction. A mention of someone who cannot
 * read the memo is refused: a mention never grants access. Inside a tenant transaction.
 */
@Service
class MemoNotes(
    private val memos: Memos,
    private val store: MemoStore,
    private val notes: MemoNoteStore,
    private val readable: MemoReadable,
    private val checks: NoteChecks,
    private val settings: TenantSettings,
    private val queries: WorkflowQueries,
    private val notifier: MemoNotifier,
    private val audit: AuditLog,
    private val json: JsonMapper,
    private val clock: Clock,
    private val news: MemoNews,
    private val sent: MemoSentCommentStore,
    private val comments: MemoComments,
) {
    fun sheet(memoId: UUID): NoteSheet {
        val memo = memos.get(memoId)
        val entries = notes.of(memo.id)
        val comments = sent.of(memo.id)
        val history = memo.workflowInstanceId?.let(queries::history).orEmpty()
        return NoteSheet(memo, entries, unlinked(history, entries, comments), notes.files(memo.id), comments)
    }

    /** Whether the actor may write comments and corrections on [memo] now. */
    fun mayWrite(memo: Memo): Boolean {
        val kind = signedIn()?.let { readable.kindOf(memo.id, it) }
        val copiesMay = settings.get(COPY_COMMENTS_SETTING)?.value == "true"
        // Note-sheet comments on imported memos are carried (design E06 §1).
        return kind != null && !memo.imported && memo.status != MemoStatus.CLOSED && (kind != ParticipantKind.COPY || copiesMay)
    }

    /** Posts a comment, or a correction of [correctsId] with its [reason]; the draft is removed. */
    fun post(
        memoId: UUID,
        body: JsonNode,
        correctsId: UUID?,
        fileIds: List<UUID>,
        reason: String? = null,
        commentIds: List<UUID> = emptyList(),
    ): MemoNote {
        val actor = checkNotNull(signedIn()) { "notes need a signed-in user" }
        val memo = memos.get(memoId)
        comments.hold(actor, commentIds)
        store.lock(memo.id)
        if (!mayWrite(memo)) throw ForbiddenException(null)
        val doc = NoteDoc.parse(body)
        val corrected = correctsId?.let { checks.correctable(memo, it, actor) }
        val why = checks.reason(reason, correction = corrected != null)
        checks.mentions(memo, doc)
        checks.files(memo, actor, fileIds)
        checks.comments(commentIds, correction = corrected != null)
        val picked = comments.pick(memo, actor, commentIds)
        val kind = if (corrected != null) NoteKind.CORRECTION else NoteKind.COMMENT
        val note =
            NewNote(memo.id, maxOf(1, memo.currentRound), kind, actor, null, null, null, corrected?.id, canonical(doc), doc.text(), why)
        val id = write(note, doc, fileIds)
        comments.send(memo.id, actor, picked, noteId = id, actionSeq = null)
        notes.deleteDraft(memo.id, actor)
        return notes.of(memo.id).single { it.id == id }
    }

    /**
     * A system entry on [memoId]'s note sheet, written by another module for the signed-in actor (ADR-0065: the committee's
     * decision on the memo was corrected): a comment marked with [actionKind], in plain text cut to the note sheet's
     * length, never correctable. It does not need the actor to read the memo (the committee's secretary records it); it
     * mentions nobody. Its id.
     */
    fun system(
        memoId: UUID,
        actionKind: String,
        text: String,
    ): UUID {
        val actor = checkNotNull(signedIn()) { "a system note is written for a signed-in user" }
        val memo = store.find(memoId) ?: throw MemoNotFoundException("memo")
        store.lock(memo.id)
        val doc = NoteDocument.ofText(text.take(NoteDoc.MAX_TEXT))
        val note =
            NewNote(memo.id, maxOf(1, memo.currentRound), NoteKind.COMMENT, actor, null, null, actionKind, null, canonical(doc), doc.text())
        return write(note, doc, emptyList())
    }

    /**
     * A decision with its remark (ADR-0049): [request]'s `remarkBody`, or its plain `remark` as one paragraph, is checked
     * first, and so are the comments to send, the actor's marks [commentIds] (item 2); [act] takes the derived text; then
     * the entry and the comments are written, linked to the action just taken.
     */
    fun <T> decision(
        memoOf: () -> Memo,
        request: RemarkRequest?,
        commentIds: List<UUID> = emptyList(),
        act: (String?) -> T,
    ): T {
        val doc = request?.remarkBody?.let(NoteDoc::parse) ?: request?.remark?.takeIf { it.isNotBlank() }?.let(NoteDocument::ofText)
        val memo = memoOf()
        doc?.let { checks.mentions(memo, it) }
        val actor = signedIn()
        val picked = if (actor == null) emptyList() else comments.pick(memo, actor, commentIds)
        val before = if (picked.isEmpty()) 0 else history(memo.id).maxOfOrNull { it.seq } ?: 0
        val result = act(doc?.text()?.ifBlank { null } ?: request?.remark)
        if (doc != null && doc.text().length in 1..NoteDoc.MAX_TEXT) remark(memo.id, doc)
        if (actor != null && picked.isNotEmpty()) {
            // The decision itself: the actor's first action since (an automatic one of theirs may follow it).
            val action = history(memo.id).first { it.seq > before && it.actorId == actor }
            comments.send(memo.id, actor, picked, noteId = null, actionSeq = action.seq)
        }
        return result
    }

    private fun history(memoId: UUID): List<ActionEntry> =
        store
            .find(memoId)
            ?.workflowInstanceId
            ?.let(queries::history)
            .orEmpty()

    private fun remark(
        memoId: UUID,
        doc: NoteDocument,
    ) {
        val actor = signedIn()
        val memo = store.find(memoId)
        val action =
            memo?.workflowInstanceId?.let(queries::history)?.lastOrNull { it.actorId == actor && !it.remark.isNullOrBlank() }
        if (actor == null || memo == null || action == null) return
        val note =
            NewNote(
                memo.id,
                action.round,
                NoteKind.REMARK,
                actor,
                action.actingForId,
                action.seq,
                action.kind.name,
                null,
                canonical(doc),
                doc.text(),
            )
        write(note, doc, emptyList())
    }

    private fun write(
        note: NewNote,
        doc: NoteDocument,
        fileIds: List<UUID>,
    ): UUID {
        val mentioned = doc.mentions() - note.authorId
        val id = notes.insert(note, mentioned, fileIds, now())
        val action = if (note.kind == NoteKind.CORRECTION) "memo.note.corrected" else "memo.note.posted"
        audit.record(action, Memos.OBJECT_TYPE, note.memoId.toString(), after = mapOf("note" to id.toString(), "kind" to note.kind.name))
        if (mentioned.isNotEmpty()) {
            mentioned.forEach { notifier.tell(it, NotificationKind.MEMO_MENTIONED, note.memoId, id) }
            audit.record(
                "memo.mentioned",
                Memos.OBJECT_TYPE,
                note.memoId.toString(),
                after = mapOf("note" to id.toString(), "users" to mentioned.map(UUID::toString).sorted()),
            )
        }
        news.touch(note.memoId, note.authorId)
        return id
    }

    private fun canonical(doc: NoteDocument): String = json.writeValueAsString(NoteDoc.json(doc, json))

    private fun signedIn(): UUID? = (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId

    private fun now(): OffsetDateTime = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    companion object {
        /** Tenant setting: may copy recipients comment (ADR-0050; off by default, owner's answer 2). */
        const val COPY_COMMENTS_SETTING = "memo.copy.comments"
    }
}

/** What a note must satisfy beyond its format (ADR-0049): mentions, files, and which entry may be corrected. */
@Component
class NoteChecks(
    private val notes: MemoNoteStore,
    private val readable: MemoReadable,
    private val clearances: Clearances,
    private val files: Files,
) {
    /** The entry [id] if the actor may correct it: theirs (or written for them), on this memo, not deep in corrections. */
    fun correctable(
        memo: Memo,
        id: UUID,
        actor: UUID,
    ): MemoNote {
        val all = notes.of(memo.id).associateBy { it.id }
        val target = all[id] ?: throw MemoNotFoundException("note")
        refuseIf(target.authorId != actor && target.actingForId != actor, "NOT_YOURS") { "You can correct only your own notes." }
        refuseIf(target.system(), "NOT_YOURS") { "A system entry is not corrected." }
        val depth = generateSequence(target) { it.correctsId?.let(all::get) }.count()
        refuseIf(depth > MAX_CORRECTIONS, "TOO_MANY_CORRECTIONS") { "This note was corrected too often; write a new note." }
        return target
    }

    /**
     * A correction's reason, trimmed: required on a correction, at most [MAX_REASON] characters, and refused on anything
     * else (only a correction says why). A blank reason counts as none.
     */
    fun reason(
        reason: String?,
        correction: Boolean,
    ): String? {
        val given = reason?.trim()?.ifEmpty { null }
        val problem =
            when {
                correction && given == null -> FieldProblem("reason", "REQUIRED", "Give the reason for the correction.")
                !correction && given != null -> FieldProblem("reason", "CORRECTION_ONLY", "Only a correction has a reason.")
                given != null && given.length > MAX_REASON -> FieldProblem("reason", "TOO_LONG", "At most $MAX_REASON characters.")
                else -> null
            }
        if (problem != null) throw MemoRejectedException(listOf(problem))
        return given
    }

    /** Everyone mentioned must be able to read the memo now: an active participant cleared for it. */
    fun mentions(
        memo: Memo,
        doc: NoteDocument,
    ) {
        val mentioned = doc.mentions()
        if (mentioned.isEmpty()) return
        val ranks = clearances.rankOf(mentioned)
        val blind = mentioned.filter { readable.kindOf(memo.id, it) == null || (ranks[it] ?: 0) < memo.classificationRank }
        val labels = doc.inlines().filterIsInstance<NoteMention>().associate { it.userId to it.label }
        val problems = blind.map { FieldProblem("mentions.$it", "MENTION_NO_ACCESS", "${labels[it]} cannot see this memo.") }
        if (problems.isNotEmpty()) throw MemoRejectedException(problems)
    }

    /** Comments go with a comment or a decision, never with a correction. */
    fun comments(
        ids: List<UUID>,
        correction: Boolean,
    ) {
        if (correction && ids.isNotEmpty()) {
            throw MemoRejectedException(listOf(FieldProblem("commentIds", "CORRECTION", "A correction carries no comments.")))
        }
    }

    /** At most five files, each a note attachment uploaded for this memo by the author and not yet bound to an entry. */
    fun files(
        memo: Memo,
        author: UUID,
        fileIds: List<UUID>,
    ) {
        refuseIf(
            fileIds.size > MAX_FILES || fileIds.toSet().size != fileIds.size,
            "TOO_MANY_FILES",
        ) { "At most $MAX_FILES files, once each." }
        val problems =
            fileIds.mapIndexedNotNull { i, id ->
                val info = files.info(id)
                val ok =
                    info != null &&
                        info.purpose == MemoNoteAttachmentPurpose.KEY &&
                        info.ownerId == memo.id.toString() &&
                        info.createdBy == author &&
                        !notes.bound(id)
                FieldProblem("attachmentIds[$i]", "UNKNOWN", "Attach a file you uploaded for this note.").takeIf { !ok }
            }
        if (problems.isNotEmpty()) throw MemoRejectedException(problems)
    }

    companion object {
        const val MAX_FILES = 5
        const val MAX_CORRECTIONS = 10
        const val MAX_REASON = 500
    }
}

/** Private drafts of notes (ADR-0049): one per person and memo, auto-saved, never shown to anyone else. */
@Service
class MemoNoteDrafts(
    private val memos: Memos,
    private val notes: MemoNoteStore,
    private val json: JsonMapper,
    private val clock: Clock,
) {
    fun draft(memoId: UUID): NoteDraft? = notes.draft(memos.get(memoId).id, checkNotNull(signedIn()))

    /** Saves the actor's draft; [version] null creates it. Not validated beyond size: a draft may be half-written. */
    fun saveDraft(
        memoId: UUID,
        body: JsonNode,
        version: Long?,
    ): NoteDraft {
        val memo = memos.get(memoId)
        val actor = checkNotNull(signedIn())
        val text = json.writeValueAsString(body)
        refuseIf(!body.isObject || text.length > NoteDoc.MAX_JSON_BYTES, "TOO_LARGE") { "A draft is a note's JSON, at most 64 KiB." }
        if (!notes.saveDraft(memo.id, actor, text, version, now())) throw ConcurrentModificationException("note draft", version ?: 0)
        return checkNotNull(notes.draft(memo.id, actor))
    }

    fun deleteDraft(memoId: UUID) = notes.deleteDraft(memos.get(memoId).id, checkNotNull(signedIn()))

    private fun signedIn(): UUID? = (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId

    private fun now(): OffsetDateTime = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)
}

/**
 * Files on a note (ADR-0049): the memo attachments' safe types and size; uploaded while drafting by someone who may
 * write on the memo, owned by the memo, bound to an entry when it is posted; read by the memo's readers.
 */
@Component
class MemoNoteAttachmentPurpose(
    private val memos: MemoStore,
    private val notes: MemoNotes,
    private val policy: Policy,
) : FilePurpose {
    override val key = KEY
    override val allowedTypes = MemoAttachmentPurpose.SAFE
    override val maxBytes = MemoAttachmentPurpose.MAX_BYTES
    override val storage = StorageClass.RECORD
    override val auditReads = true
    override val inlineTypes = setOf(com.memo.files.FileType.PDF, com.memo.files.FileType.PNG, com.memo.files.FileType.JPEG)
    override val renditions = setOf(RenditionKind.PDF)

    override fun mayUpload(ownerId: String?): Boolean = memoOf(ownerId)?.let(notes::mayWrite) == true

    override fun mayRead(file: FileInfo): Boolean = memoOf(file.ownerId) != null

    private fun memoOf(ownerId: String?): Memo? {
        val id = ownerId?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val user = (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId
        return if (id == null || user == null) null else memos.visible(id, user, policy.clearanceRank())
    }

    companion object {
        const val KEY = "memo.note.attachment"
    }
}

/** A system entry another module wrote (a committee's corrected decision, ADR-0065): a comment with a kind of its own. */
internal fun MemoNote.system(): Boolean = kind == NoteKind.COMMENT && actionKind != null

/**
 * The actions of [history] the note sheet shows without an entry of their own: with a remark that no entry of [notes] holds
 * (before E03, and a committee's), or with [comments] sent and no remark (item 2).
 */
internal fun unlinked(
    history: List<ActionEntry>,
    notes: List<MemoNote>,
    comments: List<SentComment>,
): List<ActionEntry> {
    val linked = notes.mapNotNull { it.actionSeq }.toSet()
    val commented = comments.mapNotNull { it.actionSeq }.toSet()
    return history.filter { it.seq !in linked && (!it.remark.isNullOrBlank() || it.seq in commented) }
}
