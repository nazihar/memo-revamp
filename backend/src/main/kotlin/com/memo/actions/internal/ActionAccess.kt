package com.memo.actions.internal

import com.memo.common.authz.Clearances
import com.memo.common.tenant.TenantDsl
import com.memo.common.web.Cursors
import com.memo.files.Files
import com.memo.forum.ActionsPolicy
import com.memo.forum.DueChange
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.identity.UserSummaries
import com.memo.jooq.tables.references.ACTIONS_CONTRIBUTOR
import com.memo.jooq.tables.references.ACTIONS_ENTRY
import com.memo.jooq.tables.references.ACTIONS_ITEM
import com.memo.meeting.AgendaItemRef
import com.memo.meeting.ItemColumns
import com.memo.meeting.MeetingItems
import com.memo.meeting.MeetingViewers
import com.memo.meeting.Meetings
import com.memo.meeting.PaperAccess
import com.memo.meeting.PaperExclusions
import com.memo.meeting.Recusals
import com.memo.org.OrgDirectory
import com.memo.workflow.WorkingDays
import org.jooq.Condition
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Who sees which action (design E07 §1.14, ADR-0061, ADR-0062): the one rule, and the only reader of the action tables for
 * the people actions are shown to (`ActionAccessArchTest`). Written once as a jOOQ condition on the action's own row (its
 * copied item columns) with one `EXISTS` for the recusal, so lists and their counts are set-based and agree:
 *
 * ```
 * involved(v, a)  := v = a.holder ∨ v holds a.ownerPosition ∨ v = a.ownerUser ∨ v ∈ a.contributors ∨ v holds or may claim a's open task
 * seeAction(v, a) := a.status ≠ DRAFT ∧ involved(v, a)
 *                  ∨ cleared(v, a.classification) ∧ ¬recused(v, a.item) ∧
 *                    (a.status = DRAFT ⇒ secretaryOrManager(v, a.forum)) ∧
 *                    (a.item = null ⇒ officer(v, a.forum) ∨ reader(v) ∨ memberToday(v, a.forum)) ∧
 *                    (a.item ≠ null ⇒ PaperAccess.itemCondition(viewerToday(v, a.forum), a.itemColumns)
 *                                     ∨ reader(v) ∧ unrestricted ∧ ¬titleHidden ∧ ¬membersOnly ∧ cleared(v, item level))
 * ```
 * An action without a committee has a rule of its own ([ActionRuleConditions.withoutCommittee]): cleared, and its organiser or
 * involved in it.
 *
 * A person recused from the item neither sees nor counts its actions unless they are involved; then they see the action,
 * the source label with the item's number, and the item's title only as the title rule allows. Invisible actions are 404.
 */
@Component
class ActionAccess(
    private val tenantDsl: TenantDsl,
    private val viewers: ActionViewers,
    private val paperAccess: PaperAccess,
    private val exclusions: PaperExclusions,
    private val store: ActionStore,
    private val lines: ActionLines,
    private val directory: ForumDirectory,
    private val users: UserSummaries,
    private val org: OrgDirectory,
    private val meetings: Meetings,
    private val meetingViewers: MeetingViewers,
    private val items: MeetingItems,
    private val recusals: Recusals,
    private val clearances: Clearances,
    private val policies: ForumPolicies,
    private val requests: ActionDueRequests,
    private val abilityRules: ActionAbilityRules,
    private val files: Files,
    private val memoViews: ActionMemoViews,
    private val rule: ActionRuleConditions,
    private val workingDays: WorkingDays,
    private val sources: ActionSources,
) {
    /** The action [actionId] as the actor may see it; 404 when they may not (never 403: its existence is not revealed). */
    fun action(actionId: UUID): ActionResponse {
        val viewer = viewers.actor()
        val home =
            tenantDsl
                .current()
                .select(ACTIONS_ITEM.FORUM_ID)
                .from(ACTIONS_ITEM)
                .where(ACTIONS_ITEM.ID.eq(actionId))
                .fetchOne()
                ?: throw ActionNotFoundException("action")
        // Null: an action without a committee.
        val forumId = home.value1()
        val paper = viewer.paper(forumId)
        val a = ACTIONS_ITEM
        val record =
            tenantDsl
                .current()
                .select(
                    a.asterisk(),
                    DSL.field(paperAccess.itemCondition(paper, COLUMNS)).`as`("full"),
                    DSL.field(paperAccess.titleCondition(paper, COLUMNS)).`as`("titled"),
                    DSL.field(exclusions.excluded(viewer.userId, a.ITEM_ID, a.ITEM_PARENT_ID)).`as`("recused"),
                ).from(a)
                .where(a.ID.eq(actionId), seen(viewer, forumId))
                .fetchOne() ?: throw ActionNotFoundException("action")
        val row = record.into(a).actionRow()
        val full = record.get("full", Boolean::class.java) == true
        val titled = record.get("titled", Boolean::class.java) == true
        val recused = row.itemId != null && record.get("recused", Boolean::class.java) == true
        return response(viewer, row, full || titled, recused)
    }

    /**
     * [meetingId]'s actions as the actor may see them, oldest first: drafts for its secretaries and `forums.manage`, and an
     * owner outside the committee their own. 404 for a meeting the actor neither sees nor has an action of.
     */
    fun ofMeeting(meetingId: UUID): MeetingActionsResponse {
        val meeting = meetings.find(meetingId) ?: throw ActionNotFoundException("meeting")
        val viewer = viewers.actor()
        val a = ACTIONS_ITEM
        val rows =
            tenantDsl
                .current()
                .select(a.asterisk(), RagRule.field(org.today()).`as`(RAG))
                .from(a)
                .where(a.MEETING_ID.eq(meetingId).and(seen(viewer, meeting.forumId)))
                .orderBy(a.CREATED_AT, a.ID)
                .fetch { it.into(a).actionRow() to RagWord.valueOf(it.get(RAG, String::class.java)) }
        if (rows.isEmpty() && meetingViewers.find(meetingId) == null) throw ActionNotFoundException("meeting")
        val summaries = summaries(rows)
        return MeetingActionsResponse(meetingId, summaries, rows.count { it.first.status == ActionStatus.DRAFT })
    }

    /**
     * "My actions" (design E07 §3, flow AK), by due date; [forumId] narrows them to a committee:
     * - MINE: the issued actions the actor owns (as the person, or as the position's holder) or whose owner's task they
     *   hold (a substitute), open or done awaiting verification;
     * - TO_VERIFY: the actions done whose verification the actor holds or may claim (a pool);
     * - CONTRIBUTING: the open actions the actor is a contributor of.
     * Each tab's count comes from the same predicate as its rows. Every tab is involvement, so a person recused from an
     * item never finds another's action of it here. [parts] lists several tabs in one table (the Inbox, 2026-12-15), each
     * row with the reader's part in it; [sort] orders them by due date or by the latest update, newest first.
     */
    fun mine(
        tab: MyActionsTab,
        forumId: UUID?,
        cursor: String?,
        limit: Int,
        filter: MyActionsFilter = MyActionsFilter(),
    ): MyActionsResponse = mine(setOf(tab), forumId, cursor, limit, filter)

    /** [mine] of several tabs in one list (the Inbox's Committee actions), by [sort]. */
    fun mine(
        parts: Set<MyActionsTab>,
        forumId: UUID?,
        cursor: String?,
        limit: Int,
        filter: MyActionsFilter = MyActionsFilter(),
        sort: MyActionsSort = MyActionsSort.DUE,
    ): MyActionsResponse {
        require(parts.isNotEmpty()) { "no part" }
        val viewer = viewers.actor()
        val a = ACTIONS_ITEM
        val narrowed = narrowed(forumId, filter, org.today())
        val conditions = MyActionsTab.entries.associateWith { tabCondition(viewer, it).and(narrowed) }
        val condition = DSL.or(parts.map { conditions.getValue(it) })
        val size = limit.coerceIn(1, MAX_LIMIT)
        val found =
            tenantDsl
                .current()
                .select(a.asterisk(), RagRule.field(org.today()).`as`(RAG), partOf(viewer, parts).`as`(PART), CHANGED_AT.`as`(CHANGED))
                .from(a)
                .where(condition, after(sort, cursor))
                .orderBy(order(sort))
                .limit(size + 1)
                .fetch {
                    MineRow(
                        it.into(a).actionRow(),
                        RagWord.valueOf(it.get(RAG, String::class.java)),
                        MyActionsTab.valueOf(it.get(PART, String::class.java)),
                        it.get(CHANGED, OffsetDateTime::class.java),
                    )
                }
        val page = found.take(size)
        val counts = conditions.mapValues { (_, it) -> tenantDsl.current().fetchCount(a, it) }
        val keys =
            page.mapNotNull { it.row.forumId }.distinct().map { forum ->
                val policy = policies.current(forum)?.actions ?: ActionsPolicy()
                CommitteeRagKey(forum, policy.amberWorkingDays, policy.staleWorkingDays.takeIf { it != ActionsPolicy.OFF })
            }
        return MyActionsResponse(
            MyActionsTab.entries.first { it in parts },
            summaries(page.map { it.row to it.word }),
            if (found.size > size) cursorOf(sort, page.last()) else null,
            MyActionCounts(
                counts.getValue(MyActionsTab.MINE),
                counts.getValue(MyActionsTab.TO_VERIFY),
                counts.getValue(MyActionsTab.CONTRIBUTING),
            ),
            keys,
            page.associate { it.row.id to it.part },
            tenantDsl.current().fetchCount(a, condition),
            markedDone(tenantDsl, users, page.filter { it.row.status == ActionStatus.DONE_PENDING }.map { it.row.id }),
        )
    }

    /** Whether [viewer] sees the action [actionId] of [forumId] (the writing services' 404). */
    fun sees(
        viewer: ActionViewer,
        actionId: UUID,
        forumId: UUID?,
    ): Boolean = tenantDsl.current().fetchExists(ACTIONS_ITEM, ACTIONS_ITEM.ID.eq(actionId).and(seen(viewer, forumId)))

    /**
     * Of [actionIds] of [forumId], those [viewer] may verify now, by [ActionClosure.verify]'s rule (the report's "Close the
     * actions the committee agreed", design E07 §1.9): seen, done and awaiting verification, its verification theirs to
     * hold or claim, not its owner, holder or a contributor, and not recused from its item. One query.
     */
    fun verifiable(
        viewer: ActionViewer,
        forumId: UUID,
        actionIds: Collection<UUID>,
    ): Set<UUID> {
        val tasks = viewer.tasks().intersect(actionIds.toSet())
        if (tasks.isEmpty()) return emptySet()
        val a = ACTIONS_ITEM
        return tenantDsl
            .current()
            .select(a.ID)
            .from(a)
            .where(a.ID.`in`(tasks), seen(viewer, forumId), verifiableBy(viewer, exclusions))
            .fetchSet(a.ID)
            .filterNotNull()
            .toSet()
    }

    /** Whether [viewer] is recused from the source item of the action [actionId] (ADR-0062). */
    fun recused(
        viewer: ActionViewer,
        actionId: UUID,
    ): Boolean =
        tenantDsl.current().fetchExists(
            ACTIONS_ITEM,
            ACTIONS_ITEM.ID.eq(actionId).and(exclusions.excluded(viewer.userId, ACTIONS_ITEM.ITEM_ID, ACTIONS_ITEM.ITEM_PARENT_ID)),
        )

    /** The one rule for [viewer] on [forumId]'s actions (null: those without a committee), as a condition on `actions_item`. */
    fun seen(
        viewer: ActionViewer,
        forumId: UUID?,
    ): Condition {
        if (forumId == null) return rule.withoutCommittee(viewer)
        val a = ACTIONS_ITEM
        val drafts = if (viewer.manages(forumId)) DSL.trueCondition() else a.STATUS.ne(ActionStatus.DRAFT.name)
        val byRule = rule.byRule(viewer, forumId, a.CLASSIFICATION_ID, COLUMNS).and(drafts)
        return a.FORUM_ID.eq(forumId).and(DSL.or(a.STATUS.ne(ActionStatus.DRAFT.name).and(rule.involved(viewer)), byRule))
    }

    private fun response(
        viewer: ActionViewer,
        row: ActionRow,
        itemTitled: Boolean,
        recused: Boolean,
    ): ActionResponse {
        val contributors = lines.contributorsOf(row.id)
        val pending = requests.pending(row.id)
        val named = contributors + listOfNotNull(row.ragOverrideBy, pending?.requestedBy, row.organiserId)
        val people = People.of(listOf(row), named, users, org)
        val committee = row.forumId?.let(directory::forum)?.name
        val item = row.meetingId?.takeUnless { row.withoutCommittee }?.let { m -> row.itemId?.let { items.agenda(m).item(it) } }
        val manages = viewer.runs(row) && !recused
        val policy = policies.termsOf(row)
        val today = org.today()
        val word = RagRule.word(row.ragFacts, today)
        val override = if (word.name.startsWith(OVERRIDE)) people.overrideOf(row) else null
        return ActionResponse(
            id = row.id,
            version = row.version,
            forumId = row.forumId,
            committee = committee,
            reference = row.reference,
            status = row.status,
            priority = row.priority,
            title = row.title,
            description = row.description,
            context = row.context,
            classificationId = row.classificationId,
            organiser = row.organiserId?.let(people::person),
            source = sourceOf(row, item, itemTitled, sources.of(listOf(row), withItems = true)[row.id]),
            owner = people.owner(row),
            contributors = contributors.map(people::person),
            dueDate = row.dueDate,
            originalDueDate = row.originalDueDate,
            dueRevisions = row.dueRevisions,
            stepName = row.stepName,
            issuedAt = row.issuedAt,
            createdAt = row.createdAt,
            viewerRecused = recused,
            warnings = if (manages) warnings(row, contributors, org, recusals, clearances, users) else emptyList(),
            can =
                abilityRules.of(viewer, row, recused, contributors, policy.dueChange, pending, today).copy(
                    raiseMemo = memoViews.mayRaise(viewer, row, contributors),
                    linkMemo = memoViews.mayLink(viewer, row, contributors, manages),
                ),
            memos = memoViews.of(viewer, row, manages),
            rag = ActionRagResponse(word.colour, word, override),
            confidence = row.confidence,
            lastUpdateAt = row.lastUpdateAt,
            dueChange = policy.dueChange,
            pendingRequest = pending?.let { people.requestOf(it) },
            cancelKind = row.cancelKind,
            cancelReason = row.cancelReason,
            supersededBy = row.supersededBy,
            closedAt = row.closedAt,
            reopenCount = row.reopenCount,
            evidenceRequired = policy.evidenceRequired,
            overdueWorkingDays = overdueWorkingDays(row, today, workingDays, org.zone()),
        )
    }

    /** [actionId]'s timeline as the actor may see it, newest first; 404 when they may not see the action. */
    fun entries(actionId: UUID): ActionEntriesResponse {
        val viewer = viewers.actor()
        val row = store.find(actionId) ?: throw ActionNotFoundException("action")
        notFoundUnless(sees(viewer, actionId, row.forumId), "action")
        val entries = lines.entries(actionId)
        val names = users.names(entries.flatMap { listOfNotNull(it.actorId, it.more.onBehalfOf) }.toSet())
        val versions = files.currentVersions(entries.flatMap { it.more.fileIds }.toSet())
        val person = { id: UUID -> ActionPerson(id, names[id].orEmpty()) }
        return ActionEntriesResponse(
            actionId,
            entries.map { e ->
                ActionEntryResponse(
                    seq = e.seq,
                    kind = e.kind,
                    actor = e.actorId?.let(person),
                    onBehalfOf = e.more.onBehalfOf?.let(person),
                    how = e.more.how,
                    text = e.more.text,
                    confidence = e.more.confidence,
                    files = e.more.fileIds.mapNotNull { id -> versions[id]?.let { EvidenceFile(id, it.name, it.mediaType, it.sizeBytes) } },
                    corrects = e.more.corrects,
                    // What people wrote is never in the details, only its hash, which the timeline does not show.
                    details = e.details.filterKeys { !it.endsWith("Sha256") }.filterValues { it != null },
                    at = e.at,
                )
            },
        )
    }

    /** Lists' lines, each with its red, amber or green from the SQL reading of the rule (also the tracker's). */
    fun summaries(
        found: List<Pair<ActionRow, RagWord>>,
        /** With the agenda items of meetings without a committee: for one meeting's actions ([ActionSources.of]). */
        withItems: Boolean = false,
    ): List<ActionSummary> {
        if (found.isEmpty()) return emptyList()
        val rows = found.map { it.first }
        val people = People.of(rows, emptyList(), users, org)
        val forums = directory.forums(rows.mapNotNull { it.forumId }.toSet())
        val opened = sources.of(rows, withItems)
        return found.map { (row, word) ->
            ActionSummary(
                id = row.id,
                version = row.version,
                forumId = row.forumId,
                committee = row.forumId?.let { forums[it]?.name.orEmpty() },
                reference = row.reference,
                status = row.status,
                priority = row.priority,
                title = row.title,
                sourceKind = row.source,
                sourceLabel = opened[row.id]?.label ?: row.sourceLabel,
                sourceTitle = opened[row.id]?.title,
                memoId = opened[row.id]?.memoId,
                meetingId = if (row.withoutCommittee) opened[row.id]?.meetingId else row.meetingId,
                itemId = if (row.withoutCommittee) opened[row.id]?.item?.id else row.itemId,
                decisionId = row.decisionId,
                conditionIndex = row.conditionIndex,
                owner = people.owner(row),
                dueDate = row.dueDate,
                originalDueDate = row.originalDueDate,
                dueRevisions = row.dueRevisions,
                stepName = row.stepName,
                rag = ActionRagResponse(word.colour, word),
                confidence = row.confidence,
                lastUpdateAt = row.lastUpdateAt,
            )
        }
    }

    /** The names of the people and positions a set of actions names, read in one query each. */
    private class People(
        private val names: Map<UUID, String>,
        private val positions: Map<UUID, String>,
    ) {
        /** The colour set by hand on [row], by whom and until when; null when none is. */
        fun overrideOf(row: ActionRow): ActionRagOverride? =
            row.ragOverride?.let {
                ActionRagOverride(it, row.ragOverrideReason.orEmpty(), row.ragOverrideBy?.let(::person), row.ragOverrideUntil)
            }

        fun requestOf(pending: DueRequestRow) =
            DueRequestResponse(pending.id, pending.newDate, pending.reason, person(pending.requestedBy), pending.requestedAt)

        fun person(id: UUID) = ActionPerson(id, names[id].orEmpty())

        fun owner(row: ActionRow): ActionOwnerResponse? =
            row.owner?.let { owner ->
                ActionOwnerResponse(
                    kind = owner.kind,
                    person = owner.userId?.let(::person),
                    position = owner.positionId?.let { ActionPosition(it, positions[it].orEmpty()) },
                    holder = row.holderUserId?.let(::person),
                )
            }

        companion object {
            fun of(
                rows: List<ActionRow>,
                more: List<UUID>,
                users: UserSummaries,
                org: OrgDirectory,
            ): People {
                val ids = rows.flatMap { listOfNotNull(it.owner?.userId, it.holderUserId) } + more
                val positionIds = rows.mapNotNull { it.owner?.positionId }.toSet()
                return People(
                    users.names(ids.toSet()),
                    if (positionIds.isEmpty()) emptyMap() else org.positions(positionIds).mapValues { it.value.title },
                )
            }
        }
    }

    companion object {
        const val OWNER_RECUSED = "OWNER_RECUSED"
        const val NOT_CLEARED = "NOT_CLEARED"
        private const val MAX_LIMIT = 100
        private const val RAG = "rag"
        private const val PART = "part"
        private const val CHANGED = "changed"

        /** When an action last changed: its latest update, else when it was issued, else made (My actions' other order). */
        private val CHANGED_AT = DSL.coalesce(ACTIONS_ITEM.LAST_UPDATE_AT, ACTIONS_ITEM.ISSUED_AT, ACTIONS_ITEM.CREATED_AT)
        private const val OVERRIDE = "OVERRIDE_"
        private val OPEN = listOf(ActionStatus.OPEN, ActionStatus.IN_PROGRESS, ActionStatus.DONE_PENDING)

        /** The rows of [tab] for [viewer]. */
        private fun tabCondition(
            viewer: ActionViewer,
            tab: MyActionsTab,
        ): Condition {
            val a = ACTIONS_ITEM
            val c = ACTIONS_CONTRIBUTOR
            val open = a.STATUS.`in`(OPEN.map { it.name })
            return when (tab) {
                MyActionsTab.MINE -> {
                    open.and(
                        DSL.or(
                            listOfNotNull(
                                a.HOLDER_USER_ID.eq(viewer.userId),
                                a.OWNER_USER_ID.eq(viewer.userId),
                                viewer.positions.takeIf { it.isNotEmpty() }?.let { a.OWNER_POSITION_ID.`in`(it) },
                            ),
                        ),
                    )
                }

                MyActionsTab.TO_VERIFY -> {
                    viewer.tasks().takeIf { it.isNotEmpty() }?.let { a.STATUS.eq(ActionStatus.DONE_PENDING.name).and(a.ID.`in`(it)) }
                        ?: DSL.falseCondition()
                }

                MyActionsTab.CONTRIBUTING -> {
                    open.and(
                        DSL.exists(
                            DSL
                                .selectOne()
                                .from(c)
                                .where(c.TENANT_ID.eq(a.TENANT_ID), c.ACTION_ID.eq(a.ID), c.USER_ID.eq(viewer.userId), c.REMOVED_AT.isNull),
                        ),
                    )
                }
            }
        }

        /** The search and filters: the words in the reference (from its start) or the title; the word each shows today. */
        private fun narrowed(
            forumId: UUID?,
            filter: MyActionsFilter,
            today: LocalDate,
        ): Condition {
            val a = ACTIONS_ITEM
            val forum = forumId?.let { a.FORUM_ID.eq(it) }
            val words =
                filter.words
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() }
                    ?.let { a.REFERENCE.startsWithIgnoreCase(it).or(a.TITLE.containsIgnoreCase(it)) }
            val rags = filter.rags.takeIf { it.isNotEmpty() }?.let { r -> RagRule.field(today).`in`(r.map { it.name }) }
            val origin =
                when (filter.origin) {
                    ActionOrigin.MEETING -> a.FORUM_ID.isNull.and(a.SOURCE.ne(ActionSource.MEMO.name))
                    ActionOrigin.MEMO -> a.FORUM_ID.isNull.and(a.SOURCE.eq(ActionSource.MEMO.name))
                    null -> null
                }
            return DSL.and(listOfNotNull(forum, origin, words, rags))
        }

        /** The reader's part in a row: the first of [parts] that holds it, in the tabs' order. */
        private fun partOf(
            viewer: ActionViewer,
            parts: Set<MyActionsTab>,
        ): Field<String> {
            val listed = MyActionsTab.entries.filter { it in parts }
            val first = DSL.`when`(tabCondition(viewer, listed.first()), DSL.inline(listed.first().name))
            return listed
                .drop(1)
                .fold(first) { c, p -> c.`when`(tabCondition(viewer, p), DSL.inline(p.name)) }
                .otherwise(DSL.inline(listed.last().name))
        }

        /** The rows after [cursor] in [sort]'s order. */
        private fun after(
            sort: MyActionsSort,
            cursor: String?,
        ): Condition {
            val a = ACTIONS_ITEM
            val (at, id) = cursor?.let(Cursors::decode) ?: return DSL.noCondition()
            return when (sort) {
                MyActionsSort.DUE -> {
                    DSL
                        .row(
                            a.DUE_DATE,
                            a.ID,
                        ).gt(DSL.row(DSL.inline(at.atOffset(ZoneOffset.UTC).toLocalDate()), DSL.inline(id)))
                }

                MyActionsSort.CHANGED -> {
                    DSL.row(CHANGED_AT, a.ID).lt(DSL.row(DSL.inline(at.atOffset(ZoneOffset.UTC)), DSL.inline(id)))
                }
            }
        }

        /** Due first, or the latest change first. */
        private fun order(sort: MyActionsSort) =
            when (sort) {
                MyActionsSort.DUE -> listOf(ACTIONS_ITEM.DUE_DATE.asc(), ACTIONS_ITEM.ID.asc())
                MyActionsSort.CHANGED -> listOf(CHANGED_AT.desc(), ACTIONS_ITEM.ID.desc())
            }

        /** The cursor of the page after [last]. */
        private fun cursorOf(
            sort: MyActionsSort,
            last: MineRow,
        ): String =
            when (sort) {
                MyActionsSort.DUE -> Cursors.encode(day(checkNotNull(last.row.dueDate)), last.row.id)
                MyActionsSort.CHANGED -> Cursors.encode(last.changed.toInstant(), last.row.id)
            }

        /** Who marked each of [ids] as done, and when: the latest DONE entry of each (one query, then the names). */
        private fun markedDone(
            tenantDsl: TenantDsl,
            users: UserSummaries,
            ids: List<UUID>,
        ): Map<UUID, ActionMark> {
            if (ids.isEmpty()) return emptyMap()
            val e = ACTIONS_ENTRY
            val marks =
                tenantDsl
                    .current()
                    .select(e.ACTION_ID, e.ACTOR_ID, e.AT)
                    .distinctOn(e.ACTION_ID)
                    .from(e)
                    .where(e.ACTION_ID.`in`(ids), e.KIND.eq(ActionClosure.DONE))
                    .orderBy(e.ACTION_ID, e.SEQ.desc())
                    .fetch {
                        Triple(
                            checkNotNull(it.get(e.ACTION_ID)),
                            checkNotNull(it.get(e.ACTOR_ID)),
                            checkNotNull(it.get(e.AT)).toInstant(),
                        )
                    }
            val names = users.names(marks.map { it.second }.toSet())
            return marks.associate { (id, actor, at) -> id to ActionMark(ActionPerson(actor, names[actor].orEmpty()), at) }
        }

        /** The action's copied item columns, as the paper rule reads an item's (no attendee reads an action). */
        val COLUMNS =
            ItemColumns(
                item = ACTIONS_ITEM.ITEM_ID,
                parent = ACTIONS_ITEM.ITEM_PARENT_ID,
                classification = ACTIONS_ITEM.ITEM_CLASSIFICATION_ID,
                restrictedTo = ACTIONS_ITEM.ITEM_RESTRICTED_TO,
                titleHidden = ACTIONS_ITEM.ITEM_TITLE_HIDDEN,
                membersOnly = ACTIONS_ITEM.ITEM_MEMBERS_ONLY,
                attendee = { DSL.falseCondition() },
            )

        private fun day(date: LocalDate) = date.atStartOfDay().toInstant(ZoneOffset.UTC)
    }
}

/** A row of My actions: the action, its colour today, the reader's part in it and when it last changed. */
private data class MineRow(
    val row: ActionRow,
    val word: RagWord,
    val part: MyActionsTab,
    val changed: OffsetDateTime,
)

/**
 * The secretary's warnings in words (flow AJ2): an owner recused from the item will see the action but not the item; a
 * person named who is not active or not cleared for the action's level cannot take it.
 */
private fun warnings(
    row: ActionRow,
    contributors: List<UUID>,
    org: OrgDirectory,
    recusals: Recusals,
    clearances: Clearances,
    users: UserSummaries,
): List<ActionWarning> {
    val named =
        listOfNotNull(row.owner?.userId, row.owner?.positionId?.let { org.holders(listOf(it))[it] }) + contributors
    if (named.isEmpty()) return emptyList()
    val recused = row.itemId?.let { recusals.recusedFrom(it) }.orEmpty()
    val rank = clearances.level(row.classificationId)?.rank ?: Int.MAX_VALUE
    val ranks = clearances.rankOf(named)
    val active = users.of(named).filterValues { it.status == com.memo.identity.UserStatus.ACTIVE }.keys
    return named.distinct().flatMap { user ->
        listOfNotNull(
            ActionWarning(ActionAccess.OWNER_RECUSED, user).takeIf { user in recused },
            ActionWarning(ActionAccess.NOT_CLEARED, user).takeIf { user !in active || (ranks[user] ?: 0) < rank },
        )
    }
}

/**
 * Where [row] comes from, with [item]'s number, and its title only when [titled] (the item rule). Without a committee, the
 * source by its name and id only when the reader may open it ([opened]).
 */
private fun sourceOf(
    row: ActionRow,
    item: AgendaItemRef?,
    titled: Boolean,
    opened: OpenedSource?,
) = ActionSourceResponse(
    kind = row.source,
    label = opened?.label ?: row.sourceLabel,
    note = row.sourceNote,
    memoId = opened?.memoId,
    meetingId = if (row.withoutCommittee) opened?.meetingId else row.meetingId,
    itemId = if (row.withoutCommittee) opened?.item?.id else row.itemId,
    itemNumber = if (row.withoutCommittee) opened?.item?.number else item?.number,
    itemTitle = if (row.withoutCommittee) opened?.detail else item?.title?.takeIf { titled },
    decisionId = row.decisionId,
    conditionIndex = row.conditionIndex,
)

/**
 * The working days [row] is overdue by on the tenant's business calendar (the colours' calendar, [workingDays]), counted
 * from the day after its due date to [today]; null when it is not overdue (design E07 §1.4: open or in progress, past its
 * date, whatever colour was set by hand).
 */
private fun overdueWorkingDays(
    row: ActionRow,
    today: LocalDate,
    workingDays: WorkingDays,
    zone: java.time.ZoneId,
): Int? =
    row.dueDate
        ?.takeIf { row.status in ActionChecks.UNDERWAY && RagTest.PastDue.holds(row.ragFacts, today) }
        ?.let { workingDays.since(it.atStartOfDay(zone).toInstant()) }
