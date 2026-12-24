package com.memo.memo.internal

import com.memo.audit.AuditLog
import com.memo.common.tenant.TenantDsl
import com.memo.common.web.refuseIf
import com.memo.identity.UserSummaries
import com.memo.jooq.tables.references.MEMO_REMINDER
import com.memo.notification.NotificationKind
import com.memo.org.OrgDirectory
import com.memo.workflow.WorkflowQueries
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** When the initiator last reminded the people the memo waits for; whether they may now is `REMIND` in the actions. */
data class MemoReminderView(
    /** The latest reminder, if any. */
    val lastSentAt: Instant? = null,
    /** One was sent today, so the next can go tomorrow. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val sentToday: Boolean,
)

/** A reminder in the memo's history: who sent it, when, and to how many people. */
data class HistoryReminder(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val by: Named,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val recipients: Int,
)

/** One reminder: at most one per memo and [day] of the organisation's calendar. */
data class MemoReminderRow(
    val memoId: UUID,
    val day: LocalDate,
    val round: Int,
    val sentBy: UUID,
    val sentAt: Instant,
    val recipients: Int,
)

/** `memo_reminder`, append-only. Every method runs inside a tenant transaction. */
@Repository
class MemoReminderStore(
    private val tenantDsl: TenantDsl,
) {
    /** False when the memo already had its reminder that day: the key decides, also between two requests at once. */
    fun add(row: MemoReminderRow): Boolean =
        tenantDsl
            .current()
            .insertInto(MEMO_REMINDER)
            .set(MEMO_REMINDER.TENANT_ID, tenantDsl.tenant().value)
            .set(MEMO_REMINDER.MEMO_ID, row.memoId)
            .set(MEMO_REMINDER.DAY, row.day)
            .set(MEMO_REMINDER.ROUND, row.round)
            .set(MEMO_REMINDER.SENT_BY, row.sentBy)
            .set(MEMO_REMINDER.SENT_AT, row.sentAt.atOffset(ZoneOffset.UTC))
            .set(MEMO_REMINDER.RECIPIENTS, row.recipients)
            .onConflictDoNothing()
            .execute() == 1

    /** The memo's reminders, oldest first. */
    fun of(memoId: UUID): List<MemoReminderRow> =
        tenantDsl
            .current()
            .selectFrom(MEMO_REMINDER)
            .where(MEMO_REMINDER.MEMO_ID.eq(memoId))
            .orderBy(MEMO_REMINDER.SENT_AT)
            .fetch { MemoReminderRow(it.memoId, it.day, it.round, it.sentBy, it.sentAt.toInstant(), it.recipients) }
}

/**
 * The initiator's reminder to the people their memo waits for (owner's update 25): those who can act on it now, so nobody
 * blocked, waiting for an answer or replaced by whoever claimed the step, and nobody while a committee has it. At most
 * once a calendar day of the organisation, whoever holds it. Each one is in the memo's history and the audit log. The
 * notification is the workflow's own reminder ([NotificationKind.TASK_REMINDER]). Inside a tenant transaction.
 */
@Component
class MemoReminders(
    private val memos: Memos,
    private val memoStore: MemoStore,
    private val store: MemoReminderStore,
    private val workflows: WorkflowQueries,
    private val subject: MemoWorkflowSubject,
    private val directory: OrgDirectory,
    private val users: UserSummaries,
    private val notifier: MemoNotifier,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    fun remind(id: UUID): Memo {
        memos.own(id)
        val memo = memoStore.lock(id) ?: throw MemoNotFoundException()
        refuseIf(memo.status != MemoStatus.IN_REVIEW, "WRONG_STATE") { "Only a memo in review waits for someone." }
        val people = waitedFor(memo)
        refuseIf(people.isEmpty(), "NOBODY_TO_REMIND") { "Nobody can act on this memo now, so there is nobody to remind." }
        val sender = checkNotNull(memo.initiatorId)
        val now = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC).toInstant()
        val sent = store.add(MemoReminderRow(id, directory.today(), memo.currentRound, sender, now, people.size))
        refuseIf(!sent, "REMINDED_TODAY") { "You sent a reminder today. You can send the next one tomorrow." }
        audit.record(
            "memo.reminder.sent",
            Memos.OBJECT_TYPE,
            id.toString(),
            after = mapOf("to" to people.map(UUID::toString), "round" to memo.currentRound),
        )
        people.forEach { notifier.tell(it, NotificationKind.TASK_REMINDER, id) }
        return memos.get(id)
    }

    /** The initiator's own view of it while in review, and whether they may send one now; null for everyone else. */
    fun state(memo: Memo): Pair<MemoReminderView, Boolean>? {
        if (memo.status != MemoStatus.IN_REVIEW || memo.initiatorId == null || memo.initiatorId != actorOrNull()) return null
        val last = store.of(memo.id).lastOrNull()
        val today = last?.day == directory.today()
        return MemoReminderView(last?.sentAt, today) to (!today && waitedFor(memo).isNotEmpty())
    }

    /** The reminders of [memoId] by round, for its history (the reader's access is checked by the caller). */
    fun history(memoId: UUID): Map<Int, List<HistoryReminder>> {
        val rows = store.of(memoId)
        val names = users.of(rows.map { it.sentBy }.toSet()).mapValues { it.value.displayName }
        return rows.groupBy({ it.round }, { HistoryReminder(Named(it.sentBy, names[it.sentBy].orEmpty()), it.sentAt, it.recipients) })
    }

    private fun waitedFor(memo: Memo): List<UUID> {
        val holders =
            workflows
                .viewOf(MemoWorkflowSubject.TYPE, memo.id)
                ?.currentAssignees
                .orEmpty()
                .distinct()
        val blocked = subject.ineligible(memo.id, holders).keys
        return holders - blocked
    }
}
