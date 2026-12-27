package com.memo.memo.internal

import com.memo.common.authz.Clearances
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.docedit.DocumentEditing
import com.memo.files.Files
import com.memo.identity.UserSummaries
import com.memo.memo.MemoOrigin
import com.memo.memo.MemoOriginLabel
import com.memo.memo.MemoOrigins
import com.memo.memo.NoMemoOrigins
import com.memo.memo.internal.legacy.LegacyMemoView
import com.memo.memo.internal.legacy.LegacyMemoViews
import com.memo.memo.internal.rendition.MemoRenditionQueries
import com.memo.memo.internal.rendition.RecordState
import com.memo.org.OrgDirectory
import com.memo.org.OrgUnitDirectory
import com.memo.workflow.ActionKind
import com.memo.workflow.BlockedReason
import com.memo.workflow.GroupMode
import com.memo.workflow.MyTask
import com.memo.workflow.RouteEntry
import com.memo.workflow.TaskRole
import com.memo.workflow.WorkflowForums
import com.memo.workflow.WorkflowQueries
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.beans.factory.ObjectProvider
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/** Something the memo view names: an id with its label for display. */
data class Named(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
)

data class ClassificationView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val rank: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
)

/** The document's current version: what reviewers read and what an approval binds to (ADR-0036). */
data class DocumentView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val fileId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val fileVersion: Long,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val versionId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val number: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val sizeBytes: Long,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val sha256: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val uploadedAt: Instant,
)

/** One route entry (design E04 §4.7): a person ([approver]), a position (with its holder today, if any), a group, or a committee. */
data class RouteEntryView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val ordinal: Int,
    val approver: Named? = null,
    val position: RoutePositionView? = null,
    val group: RouteGroupView? = null,
    val forum: RouteForumView? = null,
)

/** A committee on a route (ADR-0086): the memo waits there for its decision. */
data class RouteForumView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val key: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
)

data class RoutePositionView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val title: String,
    /** Who holds it today; the entry goes to whoever holds it when it is reached. */
    val holder: Named?,
)

data class RouteGroupView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mode: GroupMode,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val members: List<RouteEntryView>,
)

/**
 * What the actor may do on the memo now, for buttons only; the server checks again on every request. EDIT_DOCUMENT and
 * VIEW_DOCUMENT appear only where editing in the browser is configured (ADR-0037).
 */
enum class MemoAction {
    EDIT,
    UPLOAD_DOCUMENT,
    EDIT_ROUTE,
    SUBMIT,
    DISCARD,
    RESUBMIT,
    WITHDRAW,
    APPROVE,
    RETURN,
    REJECT,
    EDIT_DOCUMENT,
    VIEW_DOCUMENT,

    /** Start the document from the type's template (ADR-0048): a draft without a document, of a type with one. */
    FILL_FROM_TEMPLATE,

    /** Start the document in the browser (owner's update 1): no document yet, a type without a template, the editor on. */
    WRITE_DOCUMENT,

    /** Change the copy list (ADR-0050): the initiator or a co-author of a draft or returned memo. */
    EDIT_COPIES,

    /** Copy an approved memo to more people (`memo.copy.add`). */
    ADD_COPIES,

    /** Send the memo to a committee for discussion (ADR-0086): its author, a co-author or an approver, once submitted. */
    SEND_TO_COMMITTEE,

    /** Ask a committee to decide before they do (ADR-0086): the approver whose turn it is, where the author chose the route. */
    ASK_COMMITTEE,

    /** Append a correction to an imported memo's legacy facts or subject (`memo.import`, step-up; design E06 §11). */
    CORRECT_LEGACY,

    /** Raise an imported memo's classification (`memo.import`, step-up; design E06 §11). */
    RECLASSIFY,

    // E03 (design §4.4): the positive action of a review step, hand-ons, and consultations.
    RECOMMEND,
    SEND_BACK,
    FORWARD,
    DELEGATE,
    ASK,
    REFER,
    ANSWER,
    OPINION,
    RECALL,

    /** Take, or give back, a step shared by several candidates (design E04 §4.2). */
    CLAIM,
    RELEASE,

    /** Declare an interest and stand aside (SOD-4). */
    RECUSE,

    /** Close an approved memo for good (Phase 3 E01). */
    CLOSE,

    /** Bring a discarded draft back (owner's update 29): its initiator. */
    RESTORE,

    /** Remind the people the memo waits for (owner's update 25): its initiator, once a day ([MemoView.reminder]). */
    REMIND,
}

/**
 * The actor's open task on the memo; [blocked] set means it waits for reassignment and cannot be acted on. [role] says
 * whether it is a decision, a request for an opinion or a question to answer; a decision [waiting] for an answer cannot
 * be decided meanwhile.
 */
data class TaskRef(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    val blocked: BlockedReason?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val role: TaskRole = TaskRole.DECIDE,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val waiting: Boolean = false,
    val stepName: String? = null,
    /** Offered to several candidates; one of them may claim it (design E04 §4.2). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val shared: Boolean = false,
    /** Who claimed the shared step, if anyone. */
    val claimedBy: Named? = null,
)

/** An earlier step of this round the holder may send the memo back to, with who held it. */
data class SendBackTargetView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val stepId: UUID,
    val name: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val holder: Named,
)

/**
 * One detail of a memo (ADR-0043): a field of its type with the value in stored form ([MemoMetadata]) and, for units,
 * people and choices, the name or label to show.
 */
data class MemoDetailView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val key: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val label: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val type: FieldType,
    /** Text, a decimal string, `YYYY-MM-DD`, an id or a choice key; `{value, currency}` for an amount; a list of keys. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val value: Any,
    /** The unit's or person's name, or the chosen options' labels. */
    val display: String? = null,
)

data class MemoView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    /** The memo's number; null until it is numbered (ADR-0044), see [numberedWhen]. */
    val reference: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val type: Named,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val classification: ClassificationView,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: MemoStatus,
    /** Who raised it; null for an imported memo whose legacy initiator is not linked to a user here (see [legacy]). */
    val initiator: Named?,
    val document: DocumentView?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val route: List<RouteEntryView>,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val round: Int,
    /** Who holds the memo now: the approver of the open task while in review. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val holders: List<Named>,
    val myTask: TaskRef?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val allowedActions: List<MemoAction>,
    /** Where the holder may send the memo back to (with SEND_BACK in [allowedActions]). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val sendBackTargets: List<SendBackTargetView> = emptyList(),
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val createdAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val updatedAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Long,
    /** People with a declared interest, who are never asked to decide on the memo (SOD-4, design E04 §4.4). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val interests: List<Named> = emptyList(),
    /** People the initiator named to edit the draft's document and attachments with them (ADR-0047). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val coauthors: List<CoauthorView> = emptyList(),
    /** When the current step is due, from its SLA in working time (design E05 §4.4); null without one. */
    val dueAt: Instant? = null,
    /** The values of the type's fields, in the order of the form (the pinned version's once submitted). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val details: List<MemoDetailView> = emptyList(),
    /** A draft's values for fields its type no longer has; dropped when it is submitted (ADR-0043). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val staleDetails: List<MemoDetailView> = emptyList(),
    /** The type version the memo was submitted under; null for a draft. */
    val typeVersion: Int? = null,
    /** The unit the memo comes from: the initiator's unit when it was created. */
    val originUnit: Named? = null,
    /** For a memo without a number: when it will get one (at submit or at final approval). */
    val numberedWhen: NumberMoment? = null,
    /** Links from this memo to memos the reader may open (Phase 3 E01). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val links: List<MemoLinkView> = emptyList(),
    /** Links to this memo from memos the reader may open ("related files"). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val linkedFrom: List<MemoLinkView> = emptyList(),
    /** Whether the reader may link this memo to another one (it is not closed or discarded). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val canLink: Boolean = false,
    /**
     * How the reader takes part (ADR-0050): their participant kind (`COPY` shows the "copy for information" notice);
     * null for a reader through a unit grant.
     */
    val readingAs: ParticipantKind? = null,
    /** When it was closed; null unless closed. */
    val closedAt: Instant? = null,
    /** Where its final record is (ADR-0053): NONE until it is approved, and always for an imported memo. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val rendition: RecordState = RecordState.NONE,
    /** Raised here, or imported in a final state from a legacy system (ADR-0055). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val origin: MemoOrigin = MemoOrigin.NATIVE,
    /** For an imported memo: what the legacy system said, as given and not verified by this system. */
    val legacy: LegacyMemoView? = null,
    /** The committee the memo waits on (ADR-0058), by name: "With the Credit Committee"; null otherwise. */
    val withForum: String? = null,
    /**
     * The records of other modules this memo follows up (design E07 §1.11): "Raised from action BRC A14/2026 of the Board
     * Risk Committee", with the record's id only for readers who may open it.
     */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val followsUp: List<MemoOriginLabel> = emptyList(),
    /**
     * Where each step of the route stands (X4, design E05 §6): the current round's steps for a live memo, the last
     * round's for an ended one, and the planned route for a draft or a discarded memo; empty for an imported memo.
     */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val progress: List<StepProgressView> = emptyList(),
    /** How long the note sheet, the attachments and the linked memos are for this reader (design E05 §4.3, X7). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val counts: MemoCountsView = MemoCountsView(0, 0, 0, 0),
    /** When it was first submitted; null for a draft, a discarded draft and an imported memo. */
    val submittedAt: Instant? = null,
    /** When it ended (approved, closed, rejected, withdrawn, cancelled or discarded); null while it is live. */
    val endedAt: Instant? = null,
    /** How it was closed (redesign E11 T1): by whom, or by the system, and what was said; null unless it is closed. */
    val closing: MemoClosingView? = null,
    /**
     * Whether the details, the approvers or the interests changed after the latest return (redesign E11 T1); present
     * only while the memo is RETURNED. Copies, uploads and attachments are told by their own times.
     */
    val changedSinceReturn: Boolean? = null,
    /** The declared interests in full (redesign E11 T1, decision 5), oldest first; [interests] keeps its shape. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val interestDetails: List<MemoInterestView> = emptyList(),
    /** What its type asks for in attachments (owner's update 13); present only while it is a draft or returned. */
    val attachmentRules: AttachmentRules? = null,
    /** Whether the reader may start a new draft from it (owner's update 26): a submitted memo raised here, and `memo.create`. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val canCopy: Boolean = false,
    /** The reminders its initiator sent (owner's update 25); null unless the reader is the initiator and it is in review. */
    val reminder: MemoReminderView? = null,
)

/** Builds [MemoView]s: names from identity, the document from files. Inside a tenant transaction. */
@Component
class MemoViews(
    private val routes: MemoRouteStore,
    private val types: MemoTypes,
    private val clearances: Clearances,
    private val files: Files,
    private val users: UserSummaries,
    private val workflows: WorkflowQueries,
    private val forumWaits: WorkflowForums,
    private val editing: DocumentEditing,
    private val interestStore: MemoInterestStore,
    private val directory: OrgDirectory,
    private val unitDirectory: OrgUnitDirectory,
    private val memoLinks: MemoLinks,
    private val coauthorStore: MemoCoauthorStore,
    private val templateStore: MemoTemplateStore,
    private val readable: MemoReadable,
    private val policy: com.memo.common.authz.Policy,
    private val renditions: MemoRenditionQueries,
    private val legacyViews: LegacyMemoViews,
    private val origins: ObjectProvider<MemoOrigins>,
    private val progress: MemoProgress,
    private val memoCounts: MemoCounts,
    private val additions: MemoViewAdditions,
) {
    // The memo as its reader sees it, field by field (it is long because the view is).
    @Suppress("LongMethod")
    fun of(memo: Memo): MemoView {
        val interests = interestStore.of(memo.id)
        val coauthors = coauthorStore.coauthors(memo.id)
        val route = routes.route(memo.id)
        val positions = route.flatMap { it.positions }
        val holdersToday = directory.holders(positions)
        val committees = forumWaits.namesOn(route)
        val workflow = memo.workflowInstanceId?.let { workflows.viewOf(MemoWorkflowSubject.TYPE, memo.id) }
        val holders = workflow?.currentAssignees.orEmpty()
        val user = (ActorContext.current().actor as? Actor.User)?.userId
        val open = if (workflow != null && user != null) workflows.myTask(MemoWorkflowSubject.TYPE, memo.id, user) else null
        val targets = open?.sendBackTargets.orEmpty()
        val people =
            route.flatMap { it.people } + holdersToday.values + holders + listOfNotNull(memo.initiatorId, open?.claimedBy) +
                targets.map { it.holderId } + interests + coauthors
        val names = users.namesOn(memo, people)
        val level = clearances.level(memo.classificationId)
        val type = types.forMemo(memo)
        val details = details(memo)
        val links = memoLinks.of(memo)
        // A FIXED type's definition names every step: its memos have no route to edit (design E03 §12).
        val allowed =
            actions(memo, user, open, workflow?.recallable == true, user != null && user in coauthors)
                .let {
                    it + committeeActions(open, user, type) + documentActions(memo, it) +
                        copyActions(memo, user, user != null && user in coauthors, policy)
                }.filterNot { it == MemoAction.EDIT_ROUTE && type.routePolicy == RoutePolicy.FIXED }
        return MemoView(
            id = memo.id,
            reference = memo.reference,
            subject = memo.subject,
            type = Named(type.id, type.name),
            classification = ClassificationView(memo.classificationId, memo.classificationRank, level?.name.orEmpty()),
            status = memo.status,
            initiator = memo.initiatorId?.let { Named(it, names[it].orEmpty()) },
            document = document(memo.documentFileId),
            route = routeViews(route, names, directory.positions(positions).mapValues { it.value.title }, holdersToday, committees),
            round = memo.currentRound,
            holders = holders.map { Named(it, names[it].orEmpty()) },
            myTask = open?.let { taskRef(it, names) },
            allowedActions = allowed,
            sendBackTargets = targets.map { SendBackTargetView(it.stepId, it.name, Named(it.holderId, names[it.holderId].orEmpty())) },
            interests = interests.map { Named(it, names[it].orEmpty()) }.sortedBy { it.name },
            coauthors = coauthors.map { CoauthorView(it, names[it].orEmpty()) },
            dueAt = workflow?.let { workflows.dueOf(MemoWorkflowSubject.TYPE, memo.id) },
            details = details.current,
            staleDetails = details.stale,
            typeVersion = details.pinnedVersion,
            numberedWhen = details.numberedWhen.takeIf { memo.reference == null },
            links = links.first,
            linkedFrom = links.second,
            canLink = memo.status !in MemoViewsRules.UNLINKABLE && !memo.imported,
            readingAs = user?.let { readable.kindOf(memo.id, it) },
            rendition = renditions.state(memo.id, approved = memo.approvedAt != null),
            closedAt = memo.closedAt,
            originUnit = originUnit(memo.originUnitId),
            createdAt = memo.createdAt,
            updatedAt = memo.updatedAt,
            version = memo.version,
            origin = memo.origin,
            legacy = legacyViews.of(memo),
            withForum = workflow?.let { forumWaits.waitingOn(MemoWorkflowSubject.TYPE, listOf(memo.id))[memo.id]?.name },
            followsUp = origins.getIfAvailable { NoMemoOrigins }.labels(memo.id),
            progress = progress.of(memo, type, route, holdersToday),
        ).filledBy(memoCounts, memo)
            .filledBy(additions, memo)
    }

    private class Details(
        val current: List<MemoDetailView>,
        val stale: List<MemoDetailView>,
        val pinnedVersion: Int?,
        val numberedWhen: NumberMoment?,
    )

    /**
     * The memo's details: the fields of its version (pinned, else the type's published one) that have a value, in form
     * order; a draft's values for fields its type dropped, labelled by the newest version that had them.
     */
    private fun details(memo: Memo): Details {
        val version = types.versionFor(memo)
        val fields = version?.settings?.fields.orEmpty()
        val keys = fields.map { it.key }.toSet()
        val staleKeys = memo.metadata.keys.filterNot { it in keys }
        val older =
            if (staleKeys.isEmpty()) {
                emptyMap()
            } else {
                types
                    .versions(memo.typeId)
                    .flatMap { it.settings.fields }
                    .filter { it.key in staleKeys }
                    .distinctBy { it.key }
                    .associateBy { it.key }
            }
        val shown = fields.filter { it.key in memo.metadata } + staleKeys.mapNotNull { older[it] }
        val unitIds = shown.filter { it.type == FieldType.UNIT }.mapNotNull { uuid(memo.metadata[it.key]) }
        val personIds = shown.filter { it.type == FieldType.PERSON }.mapNotNull { uuid(memo.metadata[it.key]) }
        val units = unitDirectory.units(unitIds).mapValues { it.value.name }
        val people = users.namesOn(memo, personIds.toSet())

        fun view(field: MemoField): MemoDetailView? {
            val value = memo.metadata[field.key] ?: return null
            val display =
                when (field.type) {
                    FieldType.UNIT -> {
                        uuid(value)?.let(units::get)
                    }

                    FieldType.PERSON -> {
                        uuid(value)?.let(people::get)
                    }

                    FieldType.CHOICE -> {
                        field.rules.choices
                            .firstOrNull { it.key == value }
                            ?.label
                    }

                    FieldType.MULTI_CHOICE -> {
                        (value as? List<*>)
                            ?.mapNotNull { k ->
                                field.rules.choices
                                    .firstOrNull { it.key == k }
                                    ?.label
                            }?.joinToString(", ")
                    }

                    else -> {
                        null
                    }
                }
            return MemoDetailView(field.key, field.label, field.type, value, display)
        }
        return Details(
            current = fields.mapNotNull(::view),
            stale =
                staleKeys.mapNotNull { key ->
                    older[key]?.let(::view)
                        ?: memo.metadata[key]?.let { MemoDetailView(key, key, FieldType.TEXT, it) }
                },
            pinnedVersion = memo.memoTypeVersionId?.let { version?.number },
            numberedWhen = version?.settings?.numbering?.moment,
        )
    }

    private fun originUnit(id: UUID?): Named? = id?.let { unitDirectory.units(listOf(it))[it] }?.let { Named(it.id, it.name) }

    private fun uuid(value: Any?): UUID? = (value as? String)?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    private fun document(fileId: UUID?): DocumentView? {
        val file = fileId?.let { files.info(it) }
        val version = file?.currentVersionId?.let { files.version(it) }
        if (file == null || version == null) return null
        return DocumentView(
            file.id,
            file.version,
            version.id,
            version.number,
            version.name,
            version.sizeBytes,
            version.sha256,
            version.uploadedAt,
        )
    }

    private fun actions(
        memo: Memo,
        user: UUID?,
        task: MyTask?,
        recallable: Boolean,
        coauthor: Boolean,
    ): List<MemoAction> =
        when {
            // An imported memo is final and never in a workflow: corrections, copy-to and following only (design E06 §11).
            memo.imported -> LEGACY.takeIf { policy.allows(com.memo.common.authz.Permission.MEMO_IMPORT) }.orEmpty()

            task != null -> taskActions(task) + claimActions(task, user) + recusal(task, user)

            // A co-author edits the content only (ADR-0047).
            coauthor && memo.status.editable -> listOf(MemoAction.UPLOAD_DOCUMENT)

            user != memo.initiatorId -> emptyList()

            memo.status == MemoStatus.DRAFT -> DRAFT

            memo.status == MemoStatus.RETURNED -> RETURNED

            memo.status == MemoStatus.IN_REVIEW -> listOfNotNull(MemoAction.WITHDRAW, MemoAction.RECALL.takeIf { recallable })

            memo.status == MemoStatus.APPROVED -> listOf(MemoAction.CLOSE)

            memo.status == MemoStatus.DISCARDED -> listOf(MemoAction.RESTORE)

            else -> emptyList()
        }

    /** What the holder can do with their task now (design E03 §4.4): the step's actions, an answer, or an opinion. */
    private fun taskActions(task: MyTask): List<MemoAction> =
        when {
            task.blocked != null -> {
                emptyList()
            }

            task.role == TaskRole.CLARIFY -> {
                listOf(MemoAction.ANSWER)
            }

            task.role == TaskRole.OPINION -> {
                listOf(MemoAction.OPINION)
            }

            task.waiting -> {
                emptyList()
            }

            else -> {
                task.actions.mapNotNull { DECISIONS[it] }.filterNot { action ->
                    (action == MemoAction.SEND_BACK && task.sendBackTargets.isEmpty()) ||
                        (task.delegated && (action == MemoAction.FORWARD || action == MemoAction.DELEGATE))
                }
            }
        }

    /** Claim an unclaimed shared step; release one the user claimed (design E04 §4.2). */
    private fun claimActions(
        task: MyTask,
        user: UUID?,
    ): List<MemoAction> =
        when {
            !task.shared || task.blocked != null || task.role != TaskRole.DECIDE -> emptyList()
            task.claimedBy == null -> listOf(MemoAction.CLAIM)
            task.claimedBy == user -> listOf(MemoAction.RELEASE)
            else -> emptyList()
        }

    /** A decision holder may always declare an interest and stand aside, unless another candidate claimed the step. */
    private fun recusal(
        task: MyTask,
        user: UUID?,
    ): List<MemoAction> =
        listOfNotNull(
            MemoAction.RECUSE.takeIf {
                task.role == TaskRole.DECIDE && task.blocked == null && (task.claimedBy == null || task.claimedBy == user)
            },
        )

    /** Edit in the browser wherever a new version may be uploaded; everyone who sees the memo may view it there. */
    private fun documentActions(
        memo: Memo,
        actions: List<MemoAction>,
    ): List<MemoAction> =
        when {
            memo.documentFileId == null -> {
                when {
                    MemoAction.UPLOAD_DOCUMENT !in actions -> emptyList()
                    hasTemplate(memo) -> listOf(MemoAction.FILL_FROM_TEMPLATE)
                    editing.enabled -> listOf(MemoAction.WRITE_DOCUMENT)
                    else -> emptyList()
                }
            }

            !editing.enabled -> {
                emptyList()
            }

            else -> {
                listOfNotNull(MemoAction.EDIT_DOCUMENT.takeIf { MemoAction.UPLOAD_DOCUMENT in actions }, MemoAction.VIEW_DOCUMENT)
            }
        }

    private fun hasTemplate(memo: Memo): Boolean = types.versionFor(memo)?.let { templateStore.of(it.id)?.present } == true

    private companion object {
        val DECISIONS =
            mapOf(
                ActionKind.APPROVE to MemoAction.APPROVE,
                ActionKind.RECOMMEND to MemoAction.RECOMMEND,
                ActionKind.RETURN to MemoAction.RETURN,
                ActionKind.REJECT to MemoAction.REJECT,
                ActionKind.SEND_BACK to MemoAction.SEND_BACK,
                ActionKind.FORWARD to MemoAction.FORWARD,
                ActionKind.DELEGATE to MemoAction.DELEGATE,
                ActionKind.ASK to MemoAction.ASK,
                ActionKind.REFER to MemoAction.REFER,
            )
        val DRAFT = listOf(MemoAction.EDIT, MemoAction.UPLOAD_DOCUMENT, MemoAction.EDIT_ROUTE, MemoAction.SUBMIT, MemoAction.DISCARD)
        val RETURNED = listOf(MemoAction.EDIT, MemoAction.UPLOAD_DOCUMENT, MemoAction.EDIT_ROUTE, MemoAction.RESUBMIT, MemoAction.WITHDRAW)
        val LEGACY = listOf(MemoAction.CORRECT_LEGACY, MemoAction.RECLASSIFY)
    }
}

/** The route as shown: each entry with its person, or its position with today's holder, or its group. */
private fun routeViews(
    route: List<RouteEntry>,
    names: Map<UUID, String>,
    titles: Map<UUID, String>,
    holders: Map<UUID, UUID>,
    committees: Map<String, String>,
): List<RouteEntryView> {
    fun view(
        ordinal: Int,
        e: RouteEntry,
    ): RouteEntryView =
        RouteEntryView(
            ordinal,
            e.userId?.let { Named(it, names[it].orEmpty()) },
            e.positionId?.let { p -> RoutePositionView(p, titles[p].orEmpty(), holders[p]?.let { Named(it, names[it].orEmpty()) }) },
            e.group?.let { g -> RouteGroupView(g.mode, g.members.mapIndexed { i, m -> view(i + 1, m) }) },
            e.forumKey?.let { RouteForumView(it, committees[it] ?: it) },
        )
    return route.mapIndexed { index, entry -> view(index + 1, entry) }
}

/** The approver whose turn it is may have a committee decide first (ADR-0086), where the author chose the route. */
private fun committeeActions(
    task: MyTask?,
    user: UUID?,
    type: MemoType,
): List<MemoAction> {
    val turn =
        task != null && task.role == TaskRole.DECIDE && task.positive == ActionKind.APPROVE && task.blocked == null && !task.waiting
    val mine = task?.claimedBy == null || task.claimedBy == user
    return listOfNotNull(MemoAction.ASK_COMMITTEE.takeIf { turn && mine && type.routePolicy != RoutePolicy.FIXED })
}

private fun taskRef(
    task: MyTask,
    names: Map<UUID, String>,
): TaskRef {
    val claimer = task.claimedBy?.let { Named(it, names[it].orEmpty()) }
    return TaskRef(task.id, task.blocked, task.role, task.waiting, task.stepName, task.shared, claimer)
}

/** Copy-list actions (ADR-0050): editing while the memo is editable, adding after approval with `memo.copy.add`. */
private fun copyActions(
    memo: Memo,
    user: UUID?,
    coauthor: Boolean,
    policy: com.memo.common.authz.Policy,
): List<MemoAction> =
    listOfNotNull(
        MemoAction.EDIT_COPIES.takeIf { memo.status.editable && (user == memo.initiatorId || coauthor) },
        MemoAction.ADD_COPIES.takeIf {
            memo.status in MemoCopies.AFTER_APPROVAL_STATES && policy.allows(com.memo.common.authz.Permission.MEMO_COPY_ADD)
        },
    )
