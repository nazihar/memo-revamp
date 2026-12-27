package com.memo.memo.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.Clearances
import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.refuseIf
import com.memo.files.FileUploads
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.files.UploadRefusedException
import com.memo.identity.UserSummaries
import com.memo.org.OrgDirectory
import com.memo.system.Idempotency
import com.memo.workflow.RouteEntry
import com.memo.workflow.RouteGroup
import com.memo.workflow.WorkflowForums
import io.swagger.v3.oas.annotations.media.Schema
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/** Starting a new draft from a memo (owner's update 26). */
data class CopyMemoRequest(
    /** The new memo's type; the source's when left out. Needed when the source's type is no longer used. */
    val typeId: UUID? = null,
    /** Copy the source's current document too; otherwise the draft starts without one. */
    val copyDocument: Boolean = false,
)

/** The new draft, and what could not be carried over. */
data class MemoCopyView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val memoId: UUID,
    /** Approvers of the source who cannot approve the new memo, by name or position: the author chooses others. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val approversLeftOut: List<String> = emptyList(),
    /** Details the new memo's type does not have, or no longer takes, by label. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val detailsLeftOut: List<String> = emptyList(),
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val documentCopied: Boolean = false,
)

/** Which memos can be started from: any submitted one raised here; a draft is not finished and an imported memo has no parts. */
internal val Memo.startingPoint: Boolean
    get() = !imported && status != MemoStatus.DRAFT && status != MemoStatus.DISCARDED

/**
 * The subject, details and approvers of a new draft taken from an earlier memo. Not copied: attachments, copies, links,
 * notes, co-authors and declared interests. The level is the source's, or the type's when that is higher, never lower.
 * Inside a tenant transaction.
 */
@Component
class MemoCopyDrafts(
    private val memos: Memos,
    private val types: MemoTypes,
    private val metadata: MemoMetadata,
    private val routeStore: MemoRouteStore,
    private val routes: MemoRoutes,
    private val clearances: Clearances,
    private val users: UserSummaries,
    private val directory: OrgDirectory,
    private val forums: WorkflowForums,
    private val audit: AuditLog,
) {
    /** The new draft's id; [sourceId] must be readable by the actor (404) and submitted (409). */
    fun create(
        sourceId: UUID,
        typeId: UUID?,
    ): UUID {
        val source = memos.get(sourceId)
        refuseIf(!source.startingPoint, "WRONG_STATE") { "Only a memo that was submitted here can be used as a starting point." }
        val type = types.get(typeId ?: source.typeId)
        val fields =
            types
                .published(type.id)
                ?.settings
                ?.fields
                .orEmpty()
        val keys = fields.map { it.key }.toSet()
        val floor = type.defaultClassificationId?.let(clearances::level)?.rank ?: 0
        val draft =
            memos.create(
                MemoFields(
                    subject = source.subject,
                    typeId = type.id,
                    classificationId = source.classificationId.takeIf { source.classificationRank >= floor },
                    metadata = metadata.check(fields, source.metadata.filterKeys { it in keys }, requireAll = false).values,
                ),
            )
        if (type.routePolicy != RoutePolicy.FIXED) {
            val entries = usable(draft, routeStore.route(sourceId))
            if (entries.isNotEmpty()) routes.replace(draft.id, draft.version, entries)
        }
        audit.record("memo.copied", Memos.OBJECT_TYPE, draft.id.toString(), after = mapOf("from" to sourceId.toString()))
        return draft.id
    }

    /** What of the source the new draft does not have: read from the two memos, so a repeated request answers the same. */
    fun leftOut(
        sourceId: UUID,
        draftId: UUID,
    ): MemoCopyView {
        val source = memos.get(sourceId)
        val draft = memos.get(draftId)
        val before = routeStore.route(sourceId)
        val after = routeStore.route(draftId)
        val people = before.flatMap { it.people } - after.flatMap { it.people }.toSet() - listOfNotNull(draft.initiatorId).toSet()
        val positions = before.flatMap { it.positions } - after.flatMap { it.positions }.toSet()
        val committees = before.mapNotNull { it.forumKey } - after.mapNotNull { it.forumKey }.toSet()
        val committeeNames = forums.namesOn(before)
        val names = users.of(people)
        val titles = directory.positions(positions)
        val labels =
            types
                .versionFor(source)
                ?.settings
                ?.fields
                .orEmpty()
                .associate { it.key to it.label }
        return MemoCopyView(
            memoId = draftId,
            approversLeftOut =
                people.mapNotNull { names[it]?.displayName } + positions.mapNotNull { titles[it]?.title } +
                    committees.map { committeeNames[it] ?: it },
            detailsLeftOut = (source.metadata.keys - draft.metadata.keys).map { labels[it] ?: it },
            documentCopied = draft.documentFileId != null,
        )
    }

    /** The entries of [route] that may approve [draft]: people who left, are not cleared or may not are taken out of it. */
    private fun usable(
        draft: Memo,
        route: List<RouteEntry>,
    ): List<RouteEntry> {
        fun fits(entry: RouteEntry) = routes.problems(draft, listOf(entry), allowEmpty = true).isEmpty()
        val kept =
            route.mapNotNull { entry ->
                val group = entry.group
                if (group == null) {
                    entry.takeIf(::fits)
                } else {
                    val members = group.members.filter(::fits)
                    if (members.size > 1) RouteEntry(group = RouteGroup(group.mode, members)) else members.firstOrNull()
                }
            }
        // Someone may stand on it twice today (a person and the position they now hold): the first one stays.
        val problems = routes.problems(draft, kept, allowEmpty = true).map { it.field }.toSet()
        return if ("route" in problems) emptyList() else kept.filterIndexed { index, _ -> "route[$index]" !in problems }
    }
}

/**
 * "Use as a starting point" (owner's update 26): the draft and what it takes over in one transaction, once per key; then,
 * when asked, the source's current document through the whole upload pipeline (a new scan, the new memo's own file). A
 * document that cannot be copied leaves the draft without one, and the answer says so. The copy of the document is
 * audited on the memo it came from.
 */
@Service
class MemoCopying(
    private val drafts: MemoCopyDrafts,
    private val memos: Memos,
    private val files: Files,
    private val uploads: FileUploads,
    private val limiter: RateLimiter,
    private val policy: Policy,
    private val audit: AuditLog,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
    private val json: JsonMapper,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    fun copy(
        sourceId: UUID,
        key: String,
        request: CopyMemoRequest,
    ): MemoCopyView {
        // A copied document costs what an upload costs, so it counts as one (ADR-0025).
        if (request.copyDocument) limiter.consume(RateLimit.UPLOAD_PER_USER, checkNotNull(ActorContext.current().actor.id))
        val (draftId, document) =
            inTenant {
                policy.require(Permission.MEMO_CREATE)
                val id =
                    idempotency.once("memo.copy", key, fingerprint("$sourceId\n${json.writeValueAsString(request)}")) {
                        drafts.create(sourceId, request.typeId).toString()
                    }
                UUID.fromString(id) to documentToCopy(sourceId, UUID.fromString(id)).takeIf { request.copyDocument }
            }
        document?.let { copyDocument(sourceId, draftId, it) }
        return inTenant { drafts.leftOut(sourceId, draftId) }
    }

    private fun documentToCopy(
        sourceId: UUID,
        draftId: UUID,
    ): FileVersionInfo? {
        val source = memos.get(sourceId).documentFileId ?: return null
        val draft = memos.get(draftId)
        return if (draft.documentFileId != null || !draft.status.editable) {
            null
        } else {
            files.info(source)?.currentVersionId?.let(files::version)
        }
    }

    private fun copyDocument(
        sourceId: UUID,
        draftId: UUID,
        document: FileVersionInfo,
    ) {
        try {
            uploads.copyFrom(document.id, MemoDocumentPurpose.KEY, draftId.toString(), "memo-copy:$draftId", document.sha256)
        } catch (e: UploadRefusedException) {
            // The draft's audit entry (memo.copied) names the memo it came from.
            log.warn("The earlier memo's document was not copied to draft {}: {}", draftId, e.reason)
            return
        }
        inTenant {
            audit.record(
                "memo.document.copied",
                Memos.OBJECT_TYPE,
                sourceId.toString(),
                after = mapOf("versionId" to document.id.toString(), "to" to draftId.toString()),
            )
        }
    }

    private fun <T> inTenant(block: () -> T): T = transactions.inTenant(TenantContext.current(), block)
}
