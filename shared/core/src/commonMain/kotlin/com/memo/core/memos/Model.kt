package com.memo.core.memos

import kotlinx.serialization.Serializable
import kotlin.time.Instant

// The parts of the API's answers the apps show (contracts/openapi.json). A field the server adds is skipped; a value it
// adds to a list of choices becomes OTHER.

@Serializable
data class Named(
    val id: String,
    val name: String,
)

enum class MemoStatus { DRAFT, IN_REVIEW, RETURNED, APPROVED, REJECTED, WITHDRAWN, DISCARDED, CANCELLED, CLOSED, OTHER }

enum class StepState { DONE, CURRENT, UPCOMING, RETURNED, REJECTED, STOPPED, NOT_REACHED, PLANNED, OTHER }

enum class StepOutcome { APPROVED, RECOMMENDED, RETURNED, REJECTED, OTHER }

@Serializable
data class StepForum(
    val name: String,
)

/** One line of "Who approves". */
@Serializable
data class Step(
    val ordinal: Int,
    val of: Int,
    val title: String,
    val who: List<Named> = emptyList(),
    val state: StepState = StepState.OTHER,
    val outcome: StepOutcome? = null,
    val actedBy: Named? = null,
    val actingFor: Named? = null,
    val actedAt: Instant? = null,
    val dueAt: Instant? = null,
    val forum: StepForum? = null,
)

@Serializable
data class DocumentInfo(
    val fileId: String,
    val versionId: String,
    val name: String,
    /** The document version as people count it: "version 2". */
    val number: Int,
    val sizeBytes: Long = 0,
)

enum class TaskRole { DECIDE, OPINION, CLARIFY, OTHER }

@Serializable
data class MyTask(
    val id: String,
    val role: TaskRole = TaskRole.OTHER,
    val stepName: String? = null,
    /** Others can act on it too. */
    val shared: Boolean = false,
    val claimedBy: Named? = null,
    /** A question waits for its answer. */
    val waiting: Boolean = false,
)

@Serializable
data class SendBackTarget(
    val stepId: String,
    val name: String? = null,
    val holder: Named,
)

@Serializable
data class MemoCounts(
    val attachments: Int = 0,
    val notes: Int = 0,
)

enum class RecordState { NONE, PENDING, READY, FAILED, OTHER }

@Serializable
data class Memo(
    val id: String,
    val reference: String? = null,
    val subject: String,
    val status: MemoStatus = MemoStatus.OTHER,
    val type: Named,
    val round: Int = 1,
    val initiator: Named? = null,
    val originUnit: Named? = null,
    val dueAt: Instant? = null,
    val endedAt: Instant? = null,
    val holders: List<Named> = emptyList(),
    /** The committee that has it now. */
    val withForum: String? = null,
    val document: DocumentInfo? = null,
    val counts: MemoCounts = MemoCounts(),
    val progress: List<Step> = emptyList(),
    val myTask: MyTask? = null,
    val sendBackTargets: List<SendBackTarget> = emptyList(),
    /** The state of the final record. */
    val rendition: RecordState = RecordState.NONE,
    internal val allowedActions: List<String> = emptyList(),
) {
    /** What the server lets this person do now; the app never works it out itself. */
    val choices: List<DecisionKind> get() = DecisionKind.entries.filter { it.action in allowedActions }
}

@Serializable
data class Attachment(
    val id: String,
    val position: Int = 0,
    val title: String? = null,
    val fileId: String? = null,
    val versionId: String? = null,
    val mediaType: String? = null,
    val sizeBytes: Long? = null,
    /** This person's clearance does not cover it: only that it exists is known. */
    val restricted: Boolean = false,
)

@Serializable
internal data class HistoryRound(
    val round: Int,
    val current: Boolean = false,
    val actions: List<HistoryAction> = emptyList(),
)

@Serializable
internal data class HistoryAction(
    val seq: Int = 0,
    val kind: ActionKind = ActionKind.OTHER,
    val actor: Named,
    val actingFor: Named? = null,
    val to: List<Named> = emptyList(),
    val occurredAt: Instant,
    val remark: String? = null,
)

@Serializable
internal data class NoteSheetAnswer(
    val entries: List<NoteEntry> = emptyList(),
)

@Serializable
internal data class NoteEntry(
    val id: String,
    val author: Named,
    val actingFor: Named? = null,
    /** `REMARK` for one that came with a decision: the history has it already. */
    val kind: String = "",
    val createdAt: Instant,
    val round: Int = 1,
    val text: String = "",
    /** The kind of decision a `REMARK` came with. */
    val actionKind: String? = null,
    val correctsId: String? = null,
    val correctedBy: List<String> = emptyList(),
    /** Why it was corrected. */
    val reason: String? = null,
)

/** What an entry of the note sheet records. */
enum class ActionKind {
    SUBMIT,
    RESUBMIT,
    APPROVE,
    RECOMMEND,
    RETURN,
    REJECT,
    WITHDRAW,
    SEND_BACK,
    FORWARD,
    DELEGATE,
    ASK,
    ANSWER,
    REFER,
    OPINION,
    RECUSE,
    RECALL,
    FORUM_DECIDED,

    /** A note written on its own, not with a decision. */
    NOTE,
    OTHER,
}

/** One entry of the note sheet: who did what, when, and what they wrote. */
@Serializable
data class SheetEntry(
    val by: Named,
    val actingFor: Named? = null,
    val kind: ActionKind,
    /** Whom it was handed to or asked of. */
    val to: List<Named> = emptyList(),
    val at: Instant,
    val remark: String? = null,
    /** A later note corrects this one: it no longer stands. */
    val corrected: Boolean = false,
    /** It corrects an earlier note, which it follows when both are of the same round. */
    val correction: Boolean = false,
    /** Why it was corrected. */
    val reason: String? = null,
)

@Serializable
data class SheetRound(
    val round: Int,
    /** Newest first, except that a correction follows the note it corrects. */
    val entries: List<SheetEntry>,
)

/** The question or request an answer or an opinion replies to. */
@Serializable
data class Asked(
    val by: Named,
    val text: String,
)

/** Everything a memo's page shows. */
@Serializable
data class MemoPage(
    val memo: Memo,
    val attachments: List<Attachment> = emptyList(),
    /** Newest round first. */
    val sheet: List<SheetRound> = emptyList(),
    val asked: Asked? = null,
    /** The person's own id: a step or an entry of theirs says "You". */
    val me: String = "",
    /** How many pages the document has, once the server has counted them. */
    val documentPages: Int? = null,
    /** Set when this is the copy saved on the phone: when it was read from the server. */
    val savedAt: Instant? = null,
) {
    /** The latest remark by someone else, for the foot of the page; the return's reason when it came back. */
    fun latestRemark(): SheetEntry? {
        val remarks = sheet.flatMap { it.entries }.filter { !it.remark.isNullOrBlank() && !it.corrected }
        return remarks.takeIf { memo.status == MemoStatus.RETURNED }?.filter { it.kind == ActionKind.RETURN }?.maxByOrNull { it.at }
            ?: remarks.filter { it.kind != ActionKind.SUBMIT && it.by.id != me }.maxByOrNull { it.at }
    }
}

/** Who is signed in. */
@Serializable
data class Profile(
    val id: String,
    val displayName: String = "",
    val email: String = "",
)

@Serializable
data class SigningPreview(
    val name: String,
    val position: String? = null,
    val actingFor: String? = null,
    /** This memo type cannot be approved without a signature. */
    val required: Boolean = false,
    val signatureId: String? = null,
)

/** A person to ask, forward to or delegate to. */
data class Colleague(
    val id: String,
    val name: String,
    /** "Head of Risk, Head Office". */
    val position: String?,
)

@Serializable
internal data class DirectoryAnswer(
    val users: List<DirectoryUser> = emptyList(),
)

@Serializable
internal data class DirectoryUser(
    val person: DirectoryPerson,
    val position: DirectoryPosition? = null,
)

@Serializable
internal data class DirectoryPerson(
    val id: String,
    val displayName: String = "",
)

@Serializable
internal data class DirectoryPosition(
    val title: String = "",
    val unitName: String? = null,
)
