package com.memo.meeting.internal

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.audit.AuditLog
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.id.IdGenerator
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.ForumStatus
import com.memo.forum.RoomPolicy
import com.memo.forum.SubmissionPlacements
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingMode
import com.memo.meeting.MeetingStatus
import com.memo.meeting.RoomClosed
import com.memo.org.OrgDirectory
import org.jooq.DSLContext
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.ApplicationEventPublisher
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.time.Duration
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/** What a secretary sends to create a review room (Phase 5 E09 design §3): its title, level, zone and closing time. */
data class RoomInput(
    val title: String?,
    /** Null: the committee's level. */
    val classificationId: UUID?,
    /** An IANA zone name; null: the organisation's. */
    val zone: String?,
    /** On the clock of [zone]; null: the type's longest stay from now (set again when it opens). */
    val closesAt: LocalDateTime?,
)

/**
 * Review rooms (Phase 5 E09, ADR-0083, design §1.3): a meeting of kind REVIEW where invited people read papers and sign off
 * within a time box. Created as a DRAFT by the committee's secretaries (or `forums.manage`); its agenda has one section of
 * matters. Opening publishes revision 1 to the invitees without the chair's agreement, numbers it in its own series
 * ("MCC R1/2026"), prompts the invitees to declare their interests and sets the `room-close` timer; extending moves the
 * closing time later (up to the type's `rooms.maxDays` from opening); closing (by hand or at the time) freezes sign-offs
 * and sends placed submissions back to the tray. Withdrawing is the meeting's cancel ([MeetingLifecycle.cancel]). Every
 * move is a guarded update on (id, status, version), audited as `room.*` in its transaction.
 */
@Service
class RoomLifecycle(
    private val store: MeetingStore,
    private val rooms: RoomStore,
    private val guard: MeetingGuard,
    private val audience: MeetingAudience,
    private val agendas: AgendaStore,
    private val items: ItemStore,
    private val papers: PaperStore,
    private val invitees: RoomInviteeStore,
    private val publisher: AgendaPublisher,
    private val placing: AgendaPlacing,
    private val placements: SubmissionPlacements,
    private val declarations: DeclarationAccess,
    private val reminders: DeclarationReminders,
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val org: OrgDirectory,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
    @param:Lazy private val timer: RoomCloseTimer,
    private val tenantDsl: TenantDsl,
) {
    /** A draft room of [forumId]: 422 for a missing title, an unknown zone or a closing time out of range. */
    fun create(
        forumId: UUID,
        input: RoomInput,
    ): MeetingRow {
        val forum = guard.requireManagedForum(forumId)
        refuseIf(forum.status == ForumStatus.DISSOLVED, "FORUM_DISSOLVED") { "This committee is dissolved and reviews nothing more." }
        val typeVersion = policies.published(forum.typeId)?.version
        refuseIf(typeVersion == null, "TYPE_NOT_PUBLISHED") { "The committee's type has no published version." }
        val version = checkNotNull(typeVersion)
        val policy = policies.rooms(forum.typeId, version)
        val zone = input.zone?.let(MeetingTimes::zone) ?: org.zone().takeIf { input.zone == null }
        val now = now()
        // Read once: a smart cast on the property calls its getter twice, which SpotBugs reads as a null path.
        val requested = input.closesAt
        val closes =
            when {
                zone == null -> null
                requested == null -> now.plus(Duration.ofDays(policy.maxDays.toLong())).truncatedTo(ChronoUnit.MINUTES)
                else -> closingAt(requested, zone)
            }
        val title = with(MeetingFields) { input.title.clean() }
        val level = input.classificationId ?: guard.forumLevel(forum, version)
        requireNoProblems(
            listOfNotNull(
                FieldProblem("title", "REQUIRED", "Give the review room a title.").takeIf { title == null },
                MeetingFields.tooLong("title", title, MeetingFields.MAX_TITLE),
                FieldProblem("timeZone", "UNKNOWN_ZONE", "Not a known time zone.").takeIf { zone == null },
                closesProblem(closes, now, now, policy).takeIf { zone != null },
                guard.classification(level, forum, version),
            ),
        )
        val row =
            MeetingRow(
                id = ids.next(),
                forumId = forum.id,
                typeVersion = version,
                kind = MeetingKind.REVIEW,
                title = title,
                startsAt = now,
                endsAt = checkNotNull(closes),
                zone = checkNotNull(zone),
                mode = MeetingMode.ONLINE,
                location = null,
                joinUrl = null,
                joinDetails = null,
                classificationId = level,
                number = null,
                numberYear = null,
                label = null,
                status = MeetingStatus.DRAFT,
                statusReason = null,
                createdBy = actorOrNull(),
                createdAt = now,
                version = 0,
            )
        store.insert(row)
        val created = checkNotNull(store.find(row.id))
        audit.record("room.created", MeetingLifecycle.OBJECT_TYPE, row.id.toString(), after = MeetingLifecycle.audited(created))
        changed(created.id, MeetingChange.CREATED)
        audience.recompute(created)
        return created
    }

    /**
     * Opens [id] at [version] from now until [closesAt] (on its clock; null keeps the one it was created with): 409
     * `NO_PAPERS` without a matter that has a paper, `NO_INVITEES` without an invitee; 422 `closesAt` `RANGE` unless it is
     * an hour to the type's `maxDays` away. Revision 1 is published (quietly: the room module tells the invitees) and
     * numbered, the invitees with matters to review are prompted to declare their interests, and the close timer is set.
     */
    fun open(
        id: UUID,
        version: Long,
        closesAt: LocalDateTime?,
    ): MeetingRow {
        val before = locked(id, version, MeetingAction.OPEN_ROOM)
        val forum = checkNotNull(directory.forum(before.committee.forumId)) { "forum ${before.forumId}" }
        refuseIf(forum.status == ForumStatus.DISSOLVED, "FORUM_DISSOLVED") { "This committee is dissolved." }
        val policy = policies.rooms(forum.typeId, before.committee.typeVersion)
        val now = now()
        val until = if (closesAt == null) before.endsAt else closingAt(closesAt, before.zone)
        requireNoProblems(listOfNotNull(closesProblem(until, now, now, policy)))
        val matters =
            items
                .live(id)
                .filter { it.kind == ItemKind.ITEM || it.kind == ItemKind.SUBMISSION }
                .map { it.id }
                .toSet()
        val withPapers = papers.live(id).map { it.itemId }.toSet()
        refuseIf(matters.none { it in withPapers }, "NO_PAPERS") { "Put at least one matter with a paper in the room before opening it." }
        val people = invitees.current(id)
        refuseIf(people.isEmpty(), "NO_INVITEES") { "Invite at least one person before opening the room." }
        val agenda = checkNotNull(agendas.find(id)) { "agenda of $id" }
        // From now to its closing time: the number's year is the year it opens.
        check(store.update(before.copy(startsAt = now, endsAt = checkNotNull(until)), MeetingStatus.DRAFT, version)) {
            "meeting $id changed under its lock"
        }
        val revision = publisher.publish(id, agenda.version, note = null, notify = false, circulating = true)
        val numbered = checkNotNull(store.find(id))
        val after = numbered.copy(status = MeetingAction.OPEN_ROOM.next(numbered))
        val extra = mapOf("closesAt" to until.toString(), "invitees" to people.size, "revision" to revision)
        val saved = save("room.opened", before, after, numbered.version, MeetingChange.ROOM_OPENED, extra)
        reminders.remind(saved, declarations.agenda(saved), now, manual = false)
        timer.set(saved)
        return saved
    }

    /** Moves [id]'s closing time later, to [closesAt] on its clock: 422 `closesAt` `RANGE` unless later and within `maxDays`. */
    fun extend(
        id: UUID,
        version: Long,
        closesAt: LocalDateTime?,
    ): MeetingRow {
        val before = locked(id, version, MeetingAction.EXTEND_ROOM)
        val forum = checkNotNull(directory.forum(before.committee.forumId)) { "forum ${before.forumId}" }
        val policy = policies.rooms(forum.typeId, before.committee.typeVersion)
        val until = closesAt?.let { closingAt(it, before.zone) }
        // A room whose closing time has passed is closed, whether or not the close has run (review N6): it is not revived.
        refuseIf(!before.endsAt.isAfter(now()), "ROOM_NOT_OPEN") { "This review room's closing time has passed." }
        val problem =
            when {
                closesAt == null -> FieldProblem("closesAt", "REQUIRED", "Say when the room closes.")
                until != null && !until.isAfter(before.endsAt) -> FieldProblem("closesAt", "RANGE", "Later than it closes now.")
                else -> closesProblem(until, now(), before.startsAt, policy)
            }
        requireNoProblems(listOfNotNull(problem))
        val after = before.copy(endsAt = checkNotNull(until))
        val extra = mapOf("from" to before.endsAt.toString(), "to" to until.toString())
        val saved = save("room.extended", before, after, version, MeetingChange.ROOM_EXTENDED, extra)
        timer.set(saved)
        return saved
    }

    /** Closes [id] now, by hand: sign-offs freeze, invitees no longer read it, placed submissions go back to the tray. */
    fun close(
        id: UUID,
        version: Long,
    ): MeetingRow = closed(locked(id, version, MeetingAction.CLOSE_ROOM, submissions = true), version, byDeadline = false)

    /**
     * The `room-close` timer (or the sweep) for [id] at [endsAt]: closes the room if it is still open, its closing time is
     * still [endsAt] (an extended room's old timer does nothing) and that time has come. No access check (the system).
     * Whether it closed it.
     */
    fun closeAtDeadline(
        id: UUID,
        endsAt: Instant,
    ): Boolean {
        // The submissions first, then the meeting (review S8).
        placements.lockOn(id)
        val before = store.lock(id)
        // Compared to the second, as the timer keys it (review S3: a closing time written before minutes were enforced may
        // carry a fraction).
        val due =
            before != null &&
                before.kind == MeetingKind.REVIEW &&
                before.status == MeetingStatus.SCHEDULED &&
                before.endsAt.epochSecond == endsAt.epochSecond &&
                !now().isBefore(endsAt)
        if (due) closed(checkNotNull(before), before.version, byDeadline = true)
        return due
    }

    /**
     * Closes the open rooms whose closing time has passed (a missed timer); how many it closed. Each closes to a savepoint of
     * the sweep's transaction (review N5): one that fails is rolled back alone, logged, and tried again by the next sweep,
     * while the others close and the tenant's other reminders go out.
     */
    fun closeOverdue(): Int {
        val dsl = tenantDsl.current()
        return rooms.closingBy(now(), MeetingSweep.BATCH).count { dsl.isolated(it.id) { closeAtDeadline(it.id, it.endsAt) } }
    }

    private fun closed(
        before: MeetingRow,
        version: Long,
        byDeadline: Boolean,
    ): MeetingRow {
        // Its submissions go back to the tray (their rows locked by the caller before the meeting's).
        val now = now()
        val ends = if (byDeadline || !now.isAfter(before.startsAt) || now.isAfter(before.endsAt)) before.endsAt else now
        val after = before.copy(status = MeetingAction.CLOSE_ROOM.next(before), endsAt = ends)
        val extra = mapOf("by" to if (byDeadline) "DEADLINE" else "HAND")
        val saved = save("room.closed", before, after, version, MeetingChange.ROOM_CLOSED, extra)
        placing.released(saved)
        events.publishEvent(RoomClosed(TenantContext.current().value, saved.id, byDeadline))
        return saved
    }

    /**
     * [id] for [action], managed by the caller, locked at [version]. With [submissions] (closing it), the rows of the
     * submissions placed on it are locked first, then the meeting's (design E03 §1.8's lock order, as the meeting's cancel
     * takes them; review S8).
     */
    private fun locked(
        id: UUID,
        version: Long,
        action: MeetingAction,
        submissions: Boolean = false,
    ): MeetingRow {
        action.next(guard.requireManaged(id))
        if (submissions) placements.lockOn(id)
        val before = store.lock(id) ?: throw MeetingNotFoundException()
        if (before.version != version) throw ConcurrentModificationException("meeting $id", version)
        action.next(before)
        return before
    }

    private fun save(
        action: String,
        before: MeetingRow,
        after: MeetingRow,
        version: Long,
        change: MeetingChange,
        extra: Map<String, Any?>,
    ): MeetingRow {
        if (!store.update(after, before.status, version)) throw ConcurrentModificationException("meeting ${before.id}", version)
        val saved = checkNotNull(store.find(before.id))
        audit.record(
            action,
            MeetingLifecycle.OBJECT_TYPE,
            before.id.toString(),
            before = MeetingLifecycle.audited(before),
            after = MeetingLifecycle.audited(saved) + mapOf("label" to saved.label) + extra,
        )
        changed(saved.id, change)
        return saved
    }

    private fun changed(
        id: UUID,
        change: MeetingChange,
    ) = events.publishEvent(MeetingChanged(TenantContext.current().value, id, change))

    private fun now(): Instant = store.now().toInstant().truncatedTo(ChronoUnit.SECONDS)
}

private val log = LoggerFactory.getLogger(RoomLifecycle::class.java)

/** Runs [block] (closing room [id]) under a savepoint: a failure rolls back that room alone, is logged, and answers false. */
@Suppress("TooGenericExceptionCaught")
private fun DSLContext.isolated(
    id: UUID,
    block: () -> Boolean,
): Boolean {
    val savepoint = connectionResult { it.setSavepoint() }
    return try {
        block().also { connection { it.releaseSavepoint(savepoint) } }
    } catch (failure: RuntimeException) {
        connection { it.rollback(savepoint) }
        log.error("Review room {} did not close at its deadline; the next sweep tries again", id, failure)
        false
    }
}

/** A closing time on [zone]'s clock, to the whole minute (review S3: the close timer is keyed and compared to the second). */
private fun closingAt(
    at: LocalDateTime,
    zone: ZoneId,
): Instant? = MeetingTimes.instant(at.truncatedTo(ChronoUnit.MINUTES), zone)

/** The type version's room policy (the defaults for a version written before rooms). */
private fun ForumPolicies.rooms(
    typeId: UUID,
    typeVersion: Int,
): RoomPolicy = version(typeId, typeVersion)?.rooms ?: RoomPolicy()

/** A room stays open at least an hour. */
private val MIN_OPEN: Duration = Duration.ofHours(1)

/**
 * A closing time at least [MIN_OPEN] after [now] and at most the type's `maxDays` after [from] (the opening): 422
 * `closesAt` `UNKNOWN_LOCAL_TIME` (in a clock change) or `RANGE`.
 */
private fun closesProblem(
    at: Instant?,
    now: Instant,
    from: Instant,
    policy: RoomPolicy,
): FieldProblem? {
    val latest = from.plus(Duration.ofDays(policy.maxDays.toLong()))
    return when {
        at == null -> {
            FieldProblem("closesAt", "UNKNOWN_LOCAL_TIME", "This time does not exist on that day (the clocks change).")
        }

        at.isBefore(now.plus(MIN_OPEN)) || at.isAfter(latest) -> {
            FieldProblem("closesAt", "RANGE", "At least an hour from now and at most ${policy.maxDays} days from opening.")
        }

        else -> {
            null
        }
    }
}

/** Task data of a room's close timer: the room and the closing time it was set for (a stale one does nothing). */
data class RoomCloseTask(
    override val tenantId: UUID,
    val meetingId: UUID,
    val endsAtEpoch: Long,
) : TenantScopedPayload

/**
 * Sets a room's `room-close` timer in the opening or extending transaction (db-scheduler joins Spring transactions,
 * ADR-0018): one instance per closing time (`{meetingId}:{endsAt epoch}`), so a rolled-back change sets nothing and an
 * extension leaves the old one to find the time moved.
 */
@Component
class RoomCloseTimer(
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Qualifier("roomCloseTask") private val task: OneTimeTask<RoomCloseTask>,
) {
    /** False only while a test runs the close itself (test contexts share the scheduler table). */
    @Volatile var jobs: Boolean = true

    fun set(room: MeetingRow) {
        if (!jobs) return
        val epoch = room.endsAt.epochSecond
        val data = RoomCloseTask(TenantContext.current().value, room.id, epoch)
        scheduler.ifAvailable?.scheduleIfNotExists(task.instance("${room.id}:$epoch", data), room.endsAt)
    }
}

/** The `room-close` task (ADR-0018): retried with backoff, tenant bound from its data, system actor `room-close`. */
@Configuration(proxyBeanMethods = false)
class RoomCloseJobs {
    @Bean
    fun roomCloseTask(
        jobs: Jobs,
        rooms: ObjectProvider<RoomLifecycle>,
        transactions: TenantTransactions,
    ): OneTimeTask<RoomCloseTask> =
        jobs.tenantTask(TASK, RoomCloseTask::class.java) {
            transactions.inTenant(TenantContext.current()) {
                rooms.getObject().closeAtDeadline(it.meetingId, Instant.ofEpochSecond(it.endsAtEpoch))
            }
        }

    companion object {
        const val TASK = "room-close"
    }
}
