package com.memo.book.annotate

import com.memo.book.api.BookNotFoundException
import com.memo.book.api.BookPolicies
import com.memo.book.api.MyBookReads
import com.memo.book.compile.BookLimitExceeded
import com.memo.book.job.BookSpool
import com.memo.book.job.PaperFetcher
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FilePurges
import com.memo.files.Files
import com.memo.files.GeneratedFiles
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.util.UUID
import java.util.concurrent.Semaphore

/** What the job writes for one preparation, read in one transaction, or why it cannot. */
private sealed interface ExportPlan {
    data class Refused(
        val code: String,
    ) : ExportPlan

    data class Planned(
        val copyVersionId: UUID,
        val name: String,
        val pages: Int,
        val marks: List<ExportMark>,
    ) : ExportPlan
}

/**
 * The work of the copy-with-notes jobs (E04 T4, lead's Q1), with the tenant bound and as the system:
 *  - **prepare:** a PREPARING row is checked again for its owner (their copy still served and current, the policy still
 *    PRINT_AND_DOWNLOAD; else FAILED with `COPY_NOT_SERVED`, `NOT_CURRENT` or `DOWNLOAD_NOT_ALLOWED`); their marks placed in
 *    it are read (their own, within their view now); the copy is fetched into a run's spool, the marks written in
 *    ([AnnotationExport]), the file stored as [AnnotatedCopyPurpose] and the row made READY for [LIFETIME], with its purge
 *    asked for then; the spool is deleted whatever happens. At most [PERMITS] at once on a node; another waits [BUSY].
 *    The time limit is `TIME_LIMIT`; anything else is `EXPORT_FAILED` (the member tries again). Nothing of the notes or the
 *    owner's name is logged.
 *  - **purge:** a READY row whose hour is up is DELETED (`EXPIRED`), and the stored file of any row is purged (again
 *    harmlessly after a download, so a crash between the two leaves nothing).
 */
@Component
class AnnotatedCopyRuns(
    private val transactions: TenantTransactions,
    private val store: AnnotatedCopyStore,
    private val reads: AnnotationReads,
    private val copies: MyBookReads,
    private val policies: BookPolicies,
    private val fetcher: PaperFetcher,
    private val spool: BookSpool,
    private val generated: GeneratedFiles,
    private val files: Files,
    private val purges: FilePurges,
    private val scheduler: AnnotatedCopyScheduler,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val gate = Semaphore(PERMITS)

    /** The writer; tests put a slow one in. */
    @Volatile var export: AnnotationExport = AnnotationExport()

    /** Prepares [exportId] if it is still PREPARING; the delay before trying again when the node is busy, else null. */
    fun prepare(exportId: UUID): Duration? {
        val row = inTenant { store.one(exportId) }?.takeIf { it.state == AnnotatedCopyState.PREPARING }
        val busy = row != null && !gate.tryAcquire()
        if (row != null && !busy) {
            try {
                when (val plan = inTenant { plan(row) }) {
                    is ExportPlan.Refused -> inTenant { store.fail(row.id, plan.code) }
                    is ExportPlan.Planned -> attempt(row, plan)
                }
            } finally {
                gate.release()
            }
        }
        return if (busy) BUSY else null
    }

    /** Ends [exportId]'s hour: DELETED (`EXPIRED`) when still READY, and its stored file purged. */
    fun purge(exportId: UUID) {
        val row = inTenant { store.one(exportId) } ?: return
        if (row.state == AnnotatedCopyState.READY) inTenant<Unit> { store.delete(row.id, AnnotatedCopyDeleted.EXPIRED, clock.instant()) }
        row.fileVersionId?.let { version ->
            purges.purge(version)
            inTenant<Unit> { store.purged(row.id, clock.instant()) }
        }
    }

    /** [row] checked again for its owner, and what to write. */
    private fun plan(row: AnnotatedCopyRow): ExportPlan {
        val own =
            try {
                copies.own(row.meetingId, row.userId, row.copyId)
            } catch (_: BookNotFoundException) {
                return ExportPlan.Refused(COPY_NOT_SERVED)
            }
        return when {
            !own.current -> {
                ExportPlan.Refused(NOT_CURRENT)
            }

            !policies.of(row.meetingId).members.mayDownload -> {
                ExportPlan.Refused(DOWNLOAD_NOT_ALLOWED)
            }

            else -> {
                ExportPlan.Planned(
                    copyVersionId = checkNotNull(own.copy.fileVersionId),
                    name = name(own.copy.builtForRevision),
                    pages = own.book.pagesTotal,
                    marks = reads.marks(row.meetingId, row.userId, row.copyId),
                )
            }
        }
    }

    /** Writes, stores and makes [row] READY; FAILED when it cannot. */
    @Suppress("TooGenericExceptionCaught")
    private fun attempt(
        row: AnnotatedCopyRow,
        plan: ExportPlan.Planned,
    ) {
        val run = spool.open()
        try {
            val copy = run.resolve("copy.pdf")
            check(fetcher.fetch(plan.copyVersionId, copy)) { "the copy's file is gone" }
            val out = run.resolve("annotated.pdf")
            val written = export.export(copy, plan.marks, out)
            // The same marks write the same bytes, so a run revived after a crash stores the same version again (its key).
            val key = "book-annotated:${row.id}"
            val versionId = generated.store(AnnotatedCopyPurpose.KEY, row.id.toString(), plan.name, out, plan.pages, key)
            val made =
                try {
                    ready(row, versionId, written)
                } catch (e: Exception) {
                    purges.purge(versionId)
                    throw e
                }
            if (!made) purges.purge(versionId)
        } catch (e: BookLimitExceeded) {
            inTenant { store.fail(row.id, e.failure.name) }
        } catch (e: Exception) {
            // Storage, the database, a parser: the member prepares it again. Only the kind is logged.
            log.warn("A board book copy with notes {} could not be prepared: {}", row.id, e.javaClass.simpleName)
            inTenant { store.fail(row.id, EXPORT_FAILED) }
        } finally {
            spool.close(run)
        }
    }

    /** In one transaction: READY with its file until an hour from now, and the purge asked for then; false when the row moved. */
    private fun ready(
        row: AnnotatedCopyRow,
        versionId: UUID,
        written: ExportedCopy,
    ): Boolean =
        inTenant {
            val now = clock.instant()
            val expires = now.plus(LIFETIME)
            val bytes = files.version(versionId)?.sizeBytes ?: written.bytes
            store.ready(row.id, versionId, written.annotations, bytes, now, expires).also { if (it) scheduler.purge(row.id, expires) }
        }

    private fun <T> inTenant(block: () -> T): T = transactions.inTenant(TenantContext.current(), block)

    companion object {
        /** How long a prepared copy with notes is kept for its owner, at most (lead's Q1). */
        val LIFETIME: Duration = Duration.ofHours(1)

        /** Copies with notes made at once on a node (threat model D2). */
        const val PERMITS = 2

        /** A preparation comes back this much later when the node makes as many as it may. */
        val BUSY: Duration = Duration.ofSeconds(10)

        const val COPY_NOT_SERVED = "COPY_NOT_SERVED"
        const val NOT_CURRENT = "NOT_CURRENT"
        const val DOWNLOAD_NOT_ALLOWED = "DOWNLOAD_NOT_ALLOWED"
        const val EXPORT_FAILED = "EXPORT_FAILED"

        /** The fixed name of a copy with notes: no title or person (threat model I6). */
        fun name(revision: Int): String = "board-book-revision-$revision-notes.pdf"
    }
}
