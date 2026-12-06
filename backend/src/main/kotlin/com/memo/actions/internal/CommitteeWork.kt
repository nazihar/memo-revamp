package com.memo.actions.internal

import com.memo.common.authz.Clearances
import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.ForumDirectory
import com.memo.forum.SecretaryCommittee
import com.memo.forum.SecretaryCommittees
import com.memo.meeting.CommitteeMeetingWork
import com.memo.minutes.CommitteeMinutesWork
import com.memo.org.OrgDirectory
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

data class CommitteeWorkForum(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val code: String,
)

/** The committee's next meeting: the first still to come, drafted or scheduled. */
data class CommitteeWorkMeeting(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: Instant,
    /** The meeting's IANA zone: its times are shown in it. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
)

/** What waits for the committee's secretary, each as the committee's own page shows it (design E11 §3.2). */
data class CommitteeWorkCounts(
    /** Papers waiting for triage (QUEUED), leaving out a memo above the caller's clearance. The Submissions tab. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val triage: Int,
    /** 1 when the next meeting's agenda is not out as it stands (none yet, a draft, or changed since publishing); else 0. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val unpublishedAgenda: Int,
    /** Readers' suggestions on circulated minutes with no answer yet. The minutes page. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val suggestionsToAnswer: Int,
    /** People whose invitation to the next meeting failed to deliver. The meeting's invitations. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val invitationsUndelivered: Int,
    /** Done actions awaiting a verification the caller may give. The actions tracker. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val actionsToVerify: Int,
    /** Late items and papers on the next meeting waiting for the chair's agreement. The agenda. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val lateAwaitingChair: Int,
    /** Actions raised and not yet issued. The actions tracker. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val draftActions: Int,
    /** Draft minutes the reviewer agreed to, ready to circulate. The minutes page. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val minutesToCirculate: Int,
)

data class CommitteeWorkItem(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val forum: CommitteeWorkForum,
    val nextMeeting: CommitteeWorkMeeting?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val counts: CommitteeWorkCounts,
)

data class CommitteeWorkResponse(
    /** The committees the caller runs as a secretary today, by name; empty for everyone else. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val committees: List<CommitteeWorkItem>,
)

/**
 * My committee work (redesign E11 T2, NOTES 14, decision 6): for each committee where the caller holds a SECRETARY seat
 * today (their own or a position's), the next meeting and eight counts, each by the rule of the page it links to and each
 * one set-based query over all the committees. `forums.manage` alone gives nothing. Counts and ids only: no subjects or
 * names beyond the committee's. The person's positions, seats and the levels are read once and shared with the actions
 * viewer, so the whole answer takes at most ten statements. Inside a tenant transaction.
 */
@Service
class CommitteeWork(
    private val committees: SecretaryCommittees,
    private val meetings: CommitteeMeetingWork,
    private val minutes: CommitteeMinutesWork,
    private val actions: CommitteeWorkActions,
    private val viewers: ActionViewers,
    private val org: OrgDirectory,
    private val directory: ForumDirectory,
    private val clearances: Clearances,
) {
    fun mine(): CommitteeWorkResponse = CommitteeWorkResponse(actorOrNull()?.let(::committeesOf).orEmpty())

    private fun committeesOf(user: UUID): List<CommitteeWorkItem> {
        val positions = org.positionsOf(listOf(user))[user]?.let { setOf(it.id) }.orEmpty()
        val roles = directory.rolesHolding(user, positions)
        if (roles.isEmpty()) return emptyList()
        val levels = clearances.levels()
        val forums = committees.of(roles, levels)
        return if (forums.isEmpty()) emptyList() else items(forums, viewers.actor(positions, roles, levels))
    }

    private fun items(
        forums: List<SecretaryCommittee>,
        viewer: ActionViewer,
    ): List<CommitteeWorkItem> {
        val ids = forums.map { it.id }
        val next = meetings.next(ids)
        val minutesWork = minutes.of(ids)
        val actionsWork = actions.of(viewer, ids)
        return forums.map { forum ->
            val meeting = next[forum.id]
            CommitteeWorkItem(
                forum = CommitteeWorkForum(forum.id, forum.name, forum.code),
                nextMeeting = meeting?.let { CommitteeWorkMeeting(it.meetingId, it.startsAt, it.timeZone) },
                counts =
                    CommitteeWorkCounts(
                        triage = forum.triage,
                        unpublishedAgenda = if (meeting?.agendaUnpublished == true) 1 else 0,
                        suggestionsToAnswer = minutesWork[forum.id]?.suggestionsToAnswer ?: 0,
                        invitationsUndelivered = meeting?.invitationsUndelivered ?: 0,
                        actionsToVerify = actionsWork[forum.id]?.toVerify ?: 0,
                        lateAwaitingChair = meeting?.lateAwaitingChair ?: 0,
                        draftActions = actionsWork[forum.id]?.drafts ?: 0,
                        minutesToCirculate = minutesWork[forum.id]?.minutesToCirculate ?: 0,
                    ),
            )
        }
    }
}

@RestController
@Tag(name = "actions")
class CommitteeWorkController(
    private val work: CommitteeWork,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/me/committee-work")
    @SignedIn
    @Operation(
        operationId = "getMyCommitteeWork",
        summary = "My committee work: for each committee I run as secretary, the next meeting and what waits for me",
    )
    fun mine(): ResponseEntity<CommitteeWorkResponse> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { work.mine() })
}
