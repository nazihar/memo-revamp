package com.memo.forum.internal

import com.memo.common.authz.Clearances
import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.common.authz.RequiresPermission
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.refuseIf
import com.memo.forum.CommitteeNextMeeting
import com.memo.forum.CommitteeNextMeetings
import com.memo.forum.CommitteeOpenActions
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumStatus
import com.memo.forum.Quorum
import com.memo.forum.QuorumPresence
import com.memo.forum.QuorumSeat
import com.memo.jooq.tables.references.FORUM
import com.memo.workflow.WorkingDays
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.jooq.impl.DSL
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** A committee using a type, as the type's administrators see it named. */
data class TypeCommitteeRef(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val code: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
)

/** The committees using a type ("Used by"): those the caller is cleared for by name, the others only counted. */
data class TypeCommitteesView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val committees: List<TypeCommitteeRef>,
    /** Active committees of the type above the caller's clearance: counted, never named. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val restricted: Int,
)

/** A committee's next meeting in an impact. */
data class ImpactMeeting(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    /**
     * The meeting pinned the type version published when it was created, so it keeps the current rules: true for every
     * meeting already drafted or scheduled. The draft applies to meetings scheduled after it is published.
     */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val pinned: Boolean,
)

/** The papers deadline under the draft, and under the published version. */
data class ImpactDeadline(
    /** The draft's papers deadline, in working days before a meeting. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val workingDays: Int,
    /** The published version's; absent when the type has none published. */
    val was: Int?,
    /** The day the draft's deadline would fall for the next meeting, on the tenant's calendar; absent without one. */
    val date: LocalDate?,
)

/** What a type draft would mean for one committee using the type (NOTES 15). */
data class CommitteeImpact(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val committee: TypeCommitteeRef,
    val nextMeeting: ImpactMeeting?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val papersDeadline: ImpactDeadline,
    /** Whether the draft's quorum rule is met with every member in office today present; false raises a warning. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val quorate: Boolean,
    /**
     * The committee's OPEN, IN_PROGRESS and DONE_PENDING actions, given only when the draft changes the actions policy,
     * which applies to them at once.
     */
    val openActions: Int?,
)

/** Who a committee type draft affects (NOTES 15, design E11 §3.3, decision 7). */
data class ForumTypeImpactView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val committees: List<CommitteeImpact>,
    /** Active committees of the type above the caller's clearance: counted, never named. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val restricted: Int,
    /** How many of [committees] would not be quorate under the draft. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val warnings: Int,
)

/**
 * The active committees using each type (redesign E11 T3): counted for the list of types in one grouped query, and named
 * for one type up to the caller's clearance (`ForumAccess.rank`, the type's default level and the ranks read once). Inside a
 * tenant transaction.
 */
@Component
class TypeCommittees(
    private val tenantDsl: TenantDsl,
    private val store: ForumStore,
    private val access: ForumAccess,
    private val versions: ForumTypeVersionStore,
    private val clearances: Clearances,
    private val policy: Policy,
) {
    /** The active committees of each type that has any, through `forum_type_idx`. */
    fun counts(): Map<UUID, Int> =
        tenantDsl
            .current()
            .select(FORUM.FORUM_TYPE_ID, DSL.count())
            .from(FORUM)
            .where(FORUM.STATUS.eq(ForumStatus.ACTIVE.name))
            .groupBy(FORUM.FORUM_TYPE_ID)
            .fetch()
            .associate { it.value1()!! to it.value2() }

    /** [typeId]'s active committees, by name: those within the caller's clearance, and how many are not. */
    fun of(typeId: UUID): Pair<List<ForumRow>, Int> {
        val all = store.all().filter { it.typeId == typeId && it.status == ForumStatus.ACTIVE }
        if (all.isEmpty()) return emptyList<ForumRow>() to 0
        val typeLevel = versions.published(typeId)?.settings?.defaultClassificationId
        val ranks = clearances.levels().associate { it.id to it.rank }
        val clearance = policy.clearanceRank()
        val (cleared, restricted) = all.partition { clearance >= access.rank(it, { typeLevel }, ranks::get) }
        return cleared to restricted.size
    }
}

/**
 * A committee type draft's impact and the committees using a type (NOTES 15, design E11 §3.3, decision 7, threat model
 * "the impact names committees"): for holders of `forum.types.manage` or `forum.types.approve`, each committee within their
 * clearance with its next meeting, the draft's papers deadline, whether the draft's quorum can be met and, when the draft
 * changes the actions policy, its open actions. Committees above their clearance are only counted. Inside a tenant
 * transaction.
 */
@Service
class ForumTypeImpact(
    private val versions: ForumTypeVersionStore,
    private val types: ForumTypes,
    private val committees: TypeCommittees,
    private val directory: ForumDirectory,
    private val meetings: CommitteeNextMeetings,
    private val actions: CommitteeOpenActions,
    private val workingDays: WorkingDays,
) {
    /** The committees using [typeId] ("Used by"); 404 for no such type. */
    fun committees(typeId: UUID): TypeCommitteesView {
        types.get(typeId)
        val (cleared, restricted) = committees.of(typeId)
        return TypeCommitteesView(cleared.map { it.named() }, restricted)
    }

    /** Who version [number] of [typeId] affects; a version neither DRAFT nor IN_REVIEW is 409 `WRONG_STATE`. */
    fun impact(
        typeId: UUID,
        number: Int,
    ): ForumTypeImpactView {
        val draft = versions.version(typeId, number) ?: throw ForumNotFoundException("forum type version")
        refuseIf(!draft.state.open, "WRONG_STATE") { "Only a draft or a version in review has an impact to show." }
        val published = versions.published(typeId)?.settings
        val settings = draft.settings
        val (cleared, restricted) = committees.of(typeId)
        val ids = cleared.map { it.id }
        val next = meetings.next(ids)
        val days = settings.submissionPolicy.deadlineWorkingDays
        val dates = deadlines(next.values.toList(), days)
        val open = if (published != null && published.actions == settings.actions) null else actions.count(ids)
        val listed =
            cleared.map { forum ->
                val meeting = next[forum.id]
                CommitteeImpact(
                    committee = forum.named(),
                    nextMeeting = meeting?.let { ImpactMeeting(it.meetingId, it.startsAt, it.zone.id, pinned = true) },
                    papersDeadline = ImpactDeadline(days, published?.submissionPolicy?.deadlineWorkingDays, dates[forum.id]),
                    quorate = quorate(forum.id, settings),
                    openActions = open?.let { it[forum.id] ?: 0 },
                )
            }
        return ForumTypeImpactView(listed, restricted, listed.count { !it.quorate })
    }

    /** The day [days] working days before each next meeting, the calendar read once for them all. */
    private fun deadlines(
        next: List<CommitteeNextMeeting>,
        days: Int,
    ): Map<UUID, LocalDate?> = next.map { it.forumId }.zip(workingDays.beforeEach(next.map { it.date to days })).toMap()

    /** Whether [settings]' quorum rule holds with every member of [forumId] in office today present. */
    private fun quorate(
        forumId: UUID,
        settings: ForumTypeSettings,
    ): Boolean {
        val seats = directory.membersOn(forumId).map { QuorumSeat(it.memberId, it.role, it.voting, it.attributes) }
        return Quorum.evaluate(settings.quorum, seats, seats.associate { it.memberId to QuorumPresence() }).quorate
    }

    private fun ForumRow.named() = TypeCommitteeRef(id, code, name)
}

/** The committees using a type, and who a type draft affects (redesign E11 T3; NOTES 15). */
@RestController
@Tag(name = "forum")
class ForumTypeImpactController(
    private val impact: ForumTypeImpact,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/admin/forum-types/{typeId}/committees")
    @RequiresPermission(Permission.FORUM_TYPES_MANAGE, orAnyOf = [Permission.FORUM_TYPES_APPROVE])
    @Operation(operationId = "listForumTypeCommittees", summary = "The active committees using a committee type, as far as you are cleared")
    fun committees(
        @PathVariable typeId: UUID,
    ): ResponseEntity<TypeCommitteesView> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(read { impact.committees(typeId) })

    @GetMapping("/api/v1/admin/forum-types/{typeId}/versions/{number}/impact")
    @RequiresPermission(Permission.FORUM_TYPES_MANAGE, orAnyOf = [Permission.FORUM_TYPES_APPROVE])
    @Operation(operationId = "getForumTypeVersionImpact", summary = "Who a draft or a version in review would affect, by committee")
    fun impact(
        @PathVariable typeId: UUID,
        @PathVariable number: String,
    ): ResponseEntity<ForumTypeImpactView> {
        val version = number.toIntOrNull() ?: throw ForumNotFoundException("forum type version")
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(read { impact.impact(typeId, version) })
    }

    private fun <T> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)
}
