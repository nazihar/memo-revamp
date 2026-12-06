package com.memo.memo.internal

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.github.kagkarlsson.scheduler.task.helper.RecurringTask
import com.github.kagkarlsson.scheduler.task.schedule.Schedules
import com.memo.audit.AuditLog
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.jobs.ActiveTenants
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.jooq.tables.references.MEMO_TYPE_VERSION
import com.memo.memo.MemoOrigin
import org.jooq.impl.DSL
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.Duration
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/** Closing approved memos (design E01 §1). Every method runs inside a tenant transaction. */
@Repository
class MemoClosingStore(
    private val tenantDsl: TenantDsl,
    private val changes: MemoChangeLog,
    private val news: MemoWatchNews,
    private val memoNews: MemoNews,
) {
    /**
     * APPROVED → CLOSED, guarded on the status and, when given, [expectedVersion]; false when the memo moved on. Who
     * closed it ([by], null for the system) and the [remark] are written in the same statement, and never again (E11 T1,
     * `memo_closing_guard`).
     */
    fun close(
        id: UUID,
        expectedVersion: Long?,
        now: OffsetDateTime,
        by: UUID? = null,
        remark: String? = null,
    ): Boolean =
        tenantDsl
            .current()
            .update(MEMO)
            .set(MEMO.STATUS, MemoStatus.CLOSED.name)
            .set(MEMO.CLOSED_AT, now)
            .set(MEMO.CLOSED_BY, by)
            .set(MEMO.CLOSING_REMARK, remark)
            .set(MEMO.VERSION, MEMO.VERSION.plus(1))
            .set(MEMO.UPDATED_AT, now)
            .where(
                MEMO.ID.eq(id),
                MEMO.STATUS.eq(MemoStatus.APPROVED.name),
                MEMO.ORIGIN.eq(MemoOrigin.NATIVE.name),
                expectedVersion?.let { MEMO.VERSION.eq(it) } ?: DSL.noCondition(),
            ).execute()
            .let { it == 1 }
            .also {
                if (it) {
                    changes.memo(id)
                    news.happened(id, WatchEventKind.CLOSED)
                    memoNews.touch(id)
                }
            }

    /** Approved memos whose pinned version closes them after its days, approved before then, at most [limit]. */
    fun due(
        now: OffsetDateTime,
        limit: Int,
    ): List<UUID> =
        tenantDsl
            .current()
            .select(MEMO.ID)
            .from(MEMO)
            .join(MEMO_TYPE_VERSION)
            .on(MEMO_TYPE_VERSION.TENANT_ID.eq(MEMO.TENANT_ID), MEMO_TYPE_VERSION.ID.eq(MEMO.MEMO_TYPE_VERSION_ID))
            .where(
                MEMO.STATUS.eq(MemoStatus.APPROVED.name),
                // Imported memos have no approval time and are never closed here (design E06 §11).
                MEMO.ORIGIN.eq(MemoOrigin.NATIVE.name),
                MEMO_TYPE_VERSION.AUTO_CLOSE_DAYS.isNotNull,
                MEMO.APPROVED_AT.lt(
                    DSL.field(
                        "{0} - make_interval(days => {1})",
                        OffsetDateTime::class.java,
                        DSL.value(now),
                        MEMO_TYPE_VERSION.AUTO_CLOSE_DAYS,
                    ),
                ),
            ).orderBy(MEMO.APPROVED_AT)
            .limit(limit)
            .fetch(MEMO.ID)
            .filterNotNull()
}

/**
 * Closes approved memos (design E01 §1): by their initiator, or by the system once the days their pinned type version sets
 * have passed since approval. A closed memo is read-only for good and is never reopened. Inside a tenant transaction.
 */
@Component
class MemoClosing(
    private val memos: Memos,
    private val store: MemoClosingStore,
    private val audit: AuditLog,
    private val clock: Clock,
    private val records: com.memo.memo.internal.rendition.RecordLifecycle,
) {
    fun close(
        id: UUID,
        remark: String?,
    ): Memo {
        val memo = memos.own(id)
        refuseIf(memo.imported, "IMPORTED") { "An imported memo keeps the state it was imported in." }
        refuseIf(memo.status != MemoStatus.APPROVED, "NOT_APPROVED") { "Only an approved memo can be closed." }
        val text = remarkOf(remark)
        // Only the initiator closes by hand (Memos.own above): they are the actor.
        if (!store.close(id, memo.version, now(), memo.initiatorId, text)) throw ConcurrentModificationException("memo $id", memo.version)
        audit.record(
            "memo.closed",
            Memos.OBJECT_TYPE,
            id.toString(),
            after =
                mapOf(
                    "by" to "initiator",
                    // Whether there was one: the words are business content, kept on the memo only (E11 decision 4).
                    "remark" to (text != null),
                ),
        )
        // A new record version holds the close (E11 decision 9), and the record is kept from closure when the type says so.
        records.closed(id, memo.initiatorId)
        return memos.get(id)
    }

    /** Closes the memos due now, each guarded on its status; returns how many closed. Safe to run again. */
    fun closeDue(): Int {
        val now = now()
        return store.due(now, BATCH).count { id ->
            store.close(id, null, now).also { closed ->
                if (closed) {
                    audit.record("memo.closed", Memos.OBJECT_TYPE, id.toString(), after = mapOf("by" to "auto"))
                    records.closed(id, null)
                }
            }
        }
    }

    private fun now() = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    /** The remark, trimmed: a blank one is none, and more than [MAX_REMARK] characters is refused (422 `remark: TOO_LONG`). */
    private fun remarkOf(remark: String?): String? {
        val text = remark?.trim()?.ifEmpty { null }
        if (text != null && text.length > MAX_REMARK) {
            throw MemoRejectedException(listOf(FieldProblem("remark", "TOO_LONG", "At most $MAX_REMARK characters.")))
        }
        return text
    }

    companion object {
        /** The longest closing remark kept, in characters after trimming (`memo_closing_remark_check`). */
        const val MAX_REMARK = 2000
        private const val BATCH = 500
    }
}

/** Task data of the per-tenant auto-close task. */
data class MemoCloseTenantTask(
    override val tenantId: UUID,
) : TenantScopedPayload

/** The auto-close tasks (ADR-0018): an hourly platform sweep fans out to one task per active tenant, run as the system. */
@Configuration(proxyBeanMethods = false)
class MemoClosingJobs {
    @Bean
    fun memoAutoCloseTask(
        jobs: Jobs,
        closing: MemoClosing,
        transactions: TenantTransactions,
    ): OneTimeTask<MemoCloseTenantTask> =
        jobs.tenantTask(AUTO_CLOSE, MemoCloseTenantTask::class.java) {
            transactions.inTenant(TenantContext.current()) { closing.closeDue() }
        }

    @Bean
    fun memoAutoCloseSweep(
        jobs: Jobs,
        tenants: ActiveTenants,
        scheduler: ObjectProvider<SchedulerClient>,
        task: ObjectProvider<OneTimeTask<MemoCloseTenantTask>>,
    ): RecurringTask<Void> =
        jobs.platformTask("memo-auto-close-sweep", Schedules.fixedDelay(EVERY)) {
            // Instance id = tenant id, so overlapping sweeps collapse.
            val client = scheduler.getObject()
            val close = task.getObject()
            tenants.ids().forEach { tenant ->
                client.scheduleIfNotExists(close.schedulableInstance(tenant.toString(), MemoCloseTenantTask(tenant.value)))
            }
        }

    private companion object {
        const val AUTO_CLOSE = "memo-auto-close"
        val EVERY: Duration = Duration.ofHours(1)
    }
}
