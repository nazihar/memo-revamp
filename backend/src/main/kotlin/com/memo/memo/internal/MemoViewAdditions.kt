package com.memo.memo.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.identity.UserSummaries
import com.memo.org.OrgDirectory
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/** How a closed memo was closed (redesign E11 T1, decision 4): by its initiator with what they said, or by the system. */
data class MemoClosingView(
    /** Who closed it; absent when the system closed it. */
    val by: Named? = null,
    /** Closed by the system after the days its type sets. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val automatic: Boolean,
    /** What the initiator said when closing it, if anything. */
    val remark: String? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
)

/** A declared interest (redesign E11 T1, decision 5): who, since when, and whether they stood aside from their own step. */
data class MemoInterestView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val person: Named,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
    /** They declared it themselves on their task and stood aside (`RECUSE`); false when the initiator listed them. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val stoodAside: Boolean,
    /** Why; only for readers who see the memo in full, never for a committee officer reading it in the queue. */
    val reason: String? = null,
)

/** A co-author (ADR-0047) with the title of the position they hold today (redesign E11 T1); absent when they hold none. */
data class CoauthorView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    val position: String? = null,
)

/**
 * The parts of the memo view that redesign E11 T1 added: how it was closed, the declared interests in full, and the
 * co-authors' positions; and those of the owner's updates of 2026-12-24: the attachments its type asks for, whether it can
 * be a starting point, and its reminders. Names already in [view] are reused. Inside a tenant transaction.
 */
@Component
class MemoViewAdditions(
    private val interests: MemoInterestStore,
    private val users: UserSummaries,
    private val directory: OrgDirectory,
    private val types: MemoTypes,
    private val policy: Policy,
    private val reminders: MemoReminders,
) {
    fun fill(
        view: MemoView,
        memo: Memo,
    ): MemoView {
        val names = view.interests.associate { it.id to it.name }
        // A committee officer reads a queued memo for triage only: the names, not why (decision 5).
        val inFull = view.readingAs != ParticipantKind.FORUM
        val declared =
            if (names.isEmpty()) {
                emptyList()
            } else {
                interests.details(memo.id).map { d ->
                    MemoInterestView(
                        person = Named(d.userId, names[d.userId].orEmpty()),
                        at = d.at,
                        // Declared on their own task; an initiator who lists themselves did not stand aside from a step.
                        stoodAside = d.declaredBy == d.userId && d.userId != memo.initiatorId,
                        reason = d.reason.takeIf { inFull },
                    )
                }
            }
        val titles =
            if (view.coauthors.isEmpty()) emptyMap() else directory.positionsOf(view.coauthors.map { it.id }).mapValues { it.value.title }
        val reminder = reminders.state(memo)
        return view.copy(
            allowedActions =
                view.allowedActions +
                    listOfNotNull(
                        MemoAction.REMIND.takeIf { reminder?.second == true },
                        MemoAction.SEND_TO_COMMITTEE.takeIf { view.readingAs?.shares == true && memo.forCommittees },
                    ),
            reminder = reminder?.first,
            attachmentRules = if (memo.status.editable) types.versionFor(memo)?.settings?.attachmentRules else null,
            canCopy = memo.startingPoint && policy.allows(Permission.MEMO_CREATE),
            closing = closing(memo, view),
            interestDetails = declared,
            coauthors = view.coauthors.map { it.copy(position = titles[it.id]) },
        )
    }

    /** How the memo was closed; null unless it is a closed memo raised here (an imported one says so in its legacy facts). */
    private fun closing(
        memo: Memo,
        view: MemoView,
    ): MemoClosingView? {
        val at = memo.closedAt
        if (memo.status != MemoStatus.CLOSED || memo.imported || at == null) return null
        val by =
            memo.closedBy?.let { id ->
                view.initiator?.takeIf { it.id == id } ?: Named(id, users.of(setOf(id))[id]?.displayName.orEmpty())
            }
        return MemoClosingView(by = by, automatic = memo.closedBy == null, remark = memo.closingRemark, at = at)
    }
}

/** This view with E11 T1's parts, for [MemoViews.of]. */
internal fun MemoView.filledBy(
    additions: MemoViewAdditions,
    memo: Memo,
): MemoView = additions.fill(this, memo)
