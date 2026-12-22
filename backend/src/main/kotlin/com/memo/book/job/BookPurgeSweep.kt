package com.memo.book.job

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.CustomTask
import com.github.kagkarlsson.scheduler.task.helper.RecurringTask
import com.github.kagkarlsson.scheduler.task.schedule.Schedules
import com.memo.book.annotate.AnnotatedCopyPurpose
import com.memo.book.annotate.AnnotatedCopyRuns
import com.memo.book.copy.CopyFilePurpose
import com.memo.book.store.BookPurges
import com.memo.book.store.FileOwner
import com.memo.common.jobs.ActiveTenants
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FilePurges
import com.memo.files.Files
import com.memo.files.StoredVersion
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneOffset
import java.util.UUID

/** What one sweep of a tenant purged: copies with notes past their time, and versions nothing points to. */
data class BookPurgePass(
    val annotated: Int,
    val orphans: Int,
    val failed: Int,
)

/**
 * `book-purge-sweep` in one tenant (E10 C9 L8, N3, C13): deletes the stored **objects** that outlived their purpose; rows,
 * names and hashes stay (`AGENTS.md` §3.3), and each purge is audited `file.version.purged` with ids only.
 *  1. Copies with notes whose file is still stored though their hour is up, or that were deleted or failed: a crash before
 *     their own purge job ran (L8). Each goes through [AnnotatedCopyRuns.purge], as the purge job would.
 *  2. Versions of the book's generated purposes stored between [WINDOW] and [SETTLE] ago that no row points to: a crash
 *     between storing and recording (N3, C13), or a stale attempt's file. A version is an orphan when its owner row is gone
 *     or points elsewhere and is not at work (a compiling book, a pending or making copy, a preparing copy with notes wait
 *     for the next sweep: a revived run may still record the version it stored).
 *
 * **Why reading the owners first and purging later is safe** (the close review's N1): a row's idempotency key for its
 * stored file changes with every claim (`book:{id}:v{version}` in [BookStorage],
 * `book-copy:{id}:v{version}` in [com.memo.book.copy.CopyBuilder]; a claim bumps `version`), so no later run can replay
 * an old key and get back a version stored more than [SETTLE] ago, which is all the sweep purges. A copy with notes keeps
 * one key (`book-annotated:{id}`), but it is busy only while PREPARING and never returns to it; revived runs read their
 * rows again. **A change to either key scheme must keep it unique per claim**, or re-read the owner just before each purge.
 *
 * Runs in the tenant context the task binds; it fails closed without one. One failure is logged and counted
 * (`memo.book.purge_sweep.failed`) and the sweep goes on; the next run tries again.
 */
@Component
class BookPurgeSweep(
    private val reads: BookPurges,
    private val annotated: AnnotatedCopyRuns,
    private val files: Files,
    private val purges: FilePurges,
    private val transactions: TenantTransactions,
    private val meters: MeterRegistry,
    private val clock: Clock,
) {
    fun sweep(now: Instant = clock.instant()): BookPurgePass {
        val tenant = TenantContext.current()
        var failed = 0
        val due = transactions.readInTenant(tenant) { reads.annotatedDue(now, BATCH) }
        val expired =
            due.count { id ->
                attempt("copy with notes $id") { annotated.purge(id) }.also { if (!it) failed++ }
            }
        var orphans = 0
        var after: UUID? = null
        do {
            val page = transactions.readInTenant(tenant) { files.storedBetween(PURPOSES, now - WINDOW, now - SETTLE, BATCH, after) }
            val owners = transactions.readInTenant(tenant) { owners(page) }
            page.filter { orphan(it, owners) }.forEach { version ->
                if (attempt("version ${version.versionId}") { purges.purge(version.versionId) }) orphans++ else failed++
            }
            after = page.lastOrNull()?.versionId
        } while (page.size == BATCH)
        return BookPurgePass(expired, orphans, failed)
    }

    /** The rows that own [page]'s versions, by purpose and id. */
    private fun owners(page: List<StoredVersion>): Map<String, Map<UUID, FileOwner>> {
        val ids = page.groupBy({ it.purpose }, { it.ownerId?.let(::uuidOrNull) }).mapValues { (_, ids) -> ids.filterNotNull().toSet() }
        return mapOf(
            BOOK to reads.books(ids[BookFilePurpose.KEY].orEmpty() + ids[BookTextPurpose.KEY].orEmpty()),
            CopyFilePurpose.KEY to reads.copies(ids[CopyFilePurpose.KEY].orEmpty()),
            AnnotatedCopyPurpose.KEY to reads.annotated(ids[AnnotatedCopyPurpose.KEY].orEmpty()),
        )
    }

    private fun orphan(
        version: StoredVersion,
        owners: Map<String, Map<UUID, FileOwner>>,
    ): Boolean {
        val table = if (version.purpose == BookFilePurpose.KEY || version.purpose == BookTextPurpose.KEY) BOOK else version.purpose
        val owner = version.ownerId?.let(::uuidOrNull)?.let { owners[table]?.get(it) }
        return owner == null || (!owner.busy && version.versionId !in owner.versions)
    }

    @Suppress("TooGenericExceptionCaught")
    private fun attempt(
        what: String,
        work: () -> Unit,
    ): Boolean =
        try {
            work()
            true
        } catch (failure: RuntimeException) {
            log.error("The book purge sweep could not purge {}; it tries again next run", what, failure)
            meters.counter(FAILED_METRIC).increment()
            false
        }

    companion object {
        /** False only while a test runs the sweep itself (test contexts share the scheduler table; JVM-wide). */
        @Volatile var jobs: Boolean = true

        const val FAILED_METRIC = "memo.book.purge_sweep.failed"

        /** How far back the sweep looks for orphans: a row stays at work for hours at most, the sweep runs daily. */
        val WINDOW: Duration = Duration.ofDays(30)

        /** How long a stored version is left to its run before the sweep may call it an orphan. */
        val SETTLE: Duration = Duration.ofHours(6)

        const val BATCH = 500
        private const val BOOK = "book"
        private val PURPOSES = listOf(BookFilePurpose.KEY, BookTextPurpose.KEY, CopyFilePurpose.KEY, AnnotatedCopyPurpose.KEY)
        private val log = LoggerFactory.getLogger(BookPurgeSweep::class.java)

        private fun uuidOrNull(text: String): UUID? = runCatching { UUID.fromString(text) }.getOrNull()
    }
}

/** Task data of the per-tenant book purge sweep. */
data class BookPurgeTenantTask(
    override val tenantId: UUID,
) : TenantScopedPayload

/** The sweep's tasks (ADR-0018): a platform task daily at 03:40 UTC fans out to one `book-purge-sweep` per active tenant. */
@Configuration(proxyBeanMethods = false)
class BookPurgeJobs {
    @Bean
    fun bookPurgeTask(
        jobs: Jobs,
        sweep: BookPurgeSweep,
    ): CustomTask<BookPurgeTenantTask> =
        jobs.tenantStepTask(SWEEP, BookPurgeTenantTask::class.java) { _, _ ->
            // A node with the sweep off (a test context; test contexts share the scheduler table) puts the run back for a node
            // that has it on, instead of completing it unswept (the close review's N4, as E10 C29 for copies).
            if (BookPurgeSweep.jobs) {
                sweep.sweep()
                null
            } else {
                NOT_HERE
            }
        }

    @Bean
    fun bookPurgeTenants(
        jobs: Jobs,
        tenants: ActiveTenants,
        scheduler: ObjectProvider<SchedulerClient>,
        task: ObjectProvider<CustomTask<BookPurgeTenantTask>>,
    ): RecurringTask<Void> =
        jobs.platformTask("$SWEEP-tenants", Schedules.daily(ZoneOffset.UTC, LocalTime.parse("03:40"))) {
            if (!BookPurgeSweep.jobs) return@platformTask
            // Instance id = tenant id, so overlapping sweeps collapse.
            val client = scheduler.getObject()
            val sweep = task.getObject()
            tenants.ids().forEach { tenant ->
                client.scheduleIfNotExists(sweep.schedulableInstance(tenant.toString(), BookPurgeTenantTask(tenant.value)))
            }
        }

    private companion object {
        const val SWEEP = "book-purge-sweep"

        /** When a node with the sweep off puts a run back. */
        val NOT_HERE: Duration = Duration.ofSeconds(2)
    }
}
