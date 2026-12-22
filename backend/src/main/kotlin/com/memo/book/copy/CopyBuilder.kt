package com.memo.book.copy

import com.memo.audit.AuditLog
import com.memo.book.BookCopyReady
import com.memo.book.compile.BookEntry
import com.memo.book.compile.BookLimitExceeded
import com.memo.book.job.BookBuilder
import com.memo.book.job.BookSpool
import com.memo.book.job.BuildOutcome
import com.memo.book.job.LeaseLost
import com.memo.book.job.PaperFetcher
import com.memo.book.job.RenditionFetcher
import com.memo.book.job.SpoolFull
import com.memo.book.plan.BookPlanner
import com.memo.book.store.BookReads
import com.memo.book.store.CopyBuildRow
import com.memo.book.store.CopyBuilds
import com.memo.book.store.CopyState
import com.memo.book.store.MadeCopy
import com.memo.common.context.ActorNames
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.Files
import com.memo.files.GeneratedFiles
import io.micrometer.core.instrument.DistributionSummary
import io.micrometer.core.instrument.MeterRegistry
import org.jooq.exception.IntegrityConstraintViolationException
import org.slf4j.LoggerFactory
import org.springframework.context.ApplicationEventPublisher
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.stereotype.Component
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.nio.file.Files as NioFiles

/**
 * One copy run of a meeting (E02 design §3.2): its lease's [holder], its spool directory [dir] and the books it has
 * fetched so far: each book is fetched once per run, however many copies are made of it, by one thread while the run's
 * other copies of it wait (a failed fetch is tried again by the next copy of the book).
 */
class CopyRun(
    val meetingId: UUID,
    val holder: String,
    val dir: Path,
    val spoolBytes: Long,
) {
    private val books = ConcurrentHashMap<UUID, Lazy<SpooledBook>>()

    /** Book [bookId] in the run's spool, [fetched] the first time a copy of it is made. */
    internal fun book(
        bookId: UUID,
        fetched: () -> SpooledBook,
    ): SpooledBook = books.computeIfAbsent(bookId) { lazy(fetched) }.value
}

/** A READY book in a run's spool: its file, its parts, and the label and zone of its cover. */
internal data class SpooledBook(
    val file: Path,
    val entries: List<BookEntry>,
    val label: String,
    val zone: ZoneId,
)

/**
 * Makes one PENDING copy of a run (E02 design §3.2, per copy): checks that its reader still wants it (they still read the
 * meeting and their key is still its book's, invariant 4; otherwise SKIPPED); MAKING for this run with its code drawn
 * (again on a clash); its book from the run's spool (fetched once); stamped for the reader's name ([CopyStamper]); stored
 * through [GeneratedFiles]; then, in one transaction, READY with its file, hash and size, [BookCopyReady] and
 * `book.copy.made`. A limit makes it FAILED at once (`TIME_LIMIT`, and `SPOOL_FULL` when its own file is over its share of
 * the spool); anything else, a spool the other worker filled included, is transient ([CopyOutcomes]). At most [PERMITS]
 * copies are made at once on a node. Nothing of a copy's content or its reader's name is logged (invariant 7).
 */
@Component
class CopyBuilder(
    private val transactions: TenantTransactions,
    private val builds: CopyBuilds,
    private val reads: BookReads,
    private val planner: BookPlanner,
    private val names: ActorNames,
    private val generated: GeneratedFiles,
    private val files: Files,
    private val events: ApplicationEventPublisher,
    private val outcomes: CopyOutcomes,
    private val spool: BookSpool,
    private val clock: Clock,
    meters: MeterRegistry,
    fetcher: RenditionFetcher,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val gate = Semaphore(PERMITS)
    private val fetched = meters.counter(FETCHED_METRIC)
    private val sizes: DistributionSummary = DistributionSummary.builder(BYTES_METRIC).baseUnit("bytes").register(meters)

    /** Where the books come from; tests put a counting or failing fetcher in front of the real one. */
    @Volatile var fetcher: PaperFetcher = fetcher

    /** The stamper; tests may put another in its place. */
    @Volatile var stamper: CopyStamper = CopyStamper()

    /** Makes [row] (PENDING) in [run], when this node may make one more copy. */
    fun build(
        run: CopyRun,
        row: CopyBuildRow,
    ): BuildOutcome {
        if (!gate.tryAcquire(GATE_WAIT.toMillis(), TimeUnit.MILLISECONDS)) return BuildOutcome.Busy
        try {
            val started = clock.instant()
            val making = if (stillWanted(row)) start(row, started) else null
            return making?.let { attempt(run, it, started) } ?: BuildOutcome.Done
        } finally {
            gate.release()
        }
    }

    /**
     * Whether [row]'s reader still reads the meeting and their key is still its book's (invariant 4); if not, the copy is
     * SKIPPED (before it is started: MAKING → SKIPPED is not a move of design §1.3).
     */
    private fun stillWanted(row: CopyBuildRow): Boolean =
        inTenant {
            val wanted = planner.readerOf(row.meetingId, row.userId)?.key == row.contentKey
            if (!wanted) builds.move(row.id, row.version, CopyState.PENDING, CopyState.SKIPPED)
            wanted
        }

    /**
     * PENDING → MAKING with a code, drawn again when another copy of the tenant holds it (the only unique value the move
     * writes); the MAKING row, or null when another run took it.
     */
    private fun start(
        row: CopyBuildRow,
        now: Instant,
    ): CopyBuildRow? {
        var clash: RuntimeException? = null
        repeat(CODE_DRAWS) {
            try {
                val code = inTenant { if (builds.start(row.id, row.version, CopyCode.random().value, now)) builds.code(row.id) else null }
                return code?.let { row.copy(state = CopyState.MAKING, code = it, version = row.version + 1) }
            } catch (e: DataIntegrityViolationException) {
                clash = e
            } catch (e: IntegrityConstraintViolationException) {
                clash = e
            }
        }
        throw checkNotNull(clash)
    }

    /** One attempt at a MAKING copy: READY, FAILED, or PENDING again for another try. */
    @Suppress("TooGenericExceptionCaught")
    private fun attempt(
        run: CopyRun,
        row: CopyBuildRow,
        started: Instant,
    ): BuildOutcome =
        try {
            make(run, row, started)
            BuildOutcome.Done
        } catch (e: BookLimitExceeded) {
            outcomes.fail(row, e.failure.name, row.attempts)
        } catch (e: SpoolFull) {
            // Over its own share: it would not fit alone. Else the other worker filled the spool: later (review B-S3).
            if (e.alone) outcomes.fail(row, BookBuilder.SPOOL_FULL, row.attempts) else outcomes.retry(row, BookBuilder.SPOOL_FULL)
        } catch (e: LeaseLost) {
            throw e
        } catch (e: Exception) {
            // Storage, the database, an unexpected parser failure: worth another try. Only the kind is logged.
            log.warn("Board book copy {} failed (attempt {}): {}", row.id, row.attempts + 1, e.javaClass.simpleName)
            outcomes.retry(row)
        }

    /** Stamps [row]'s copy from its spooled book, stores it and marks it READY. */
    private fun make(
        run: CopyRun,
        row: CopyBuildRow,
        started: Instant,
    ) {
        val book =
            run.book(row.bookId) {
                val file = run.dir.resolve("book-${row.bookId}.pdf")
                fetched.increment()
                check(fetcher.fetch(row.bookFileVersionId, file)) { "the book's file is gone" }
                spool.check(run.dir, run.spoolBytes, listOf(file))
                inTenant {
                    val cover = reads.plan(row.bookId).cover
                    SpooledBook(file, builds.entries(row.bookId), cover.label, ZoneId.of(cover.zone))
                }
            }
        val (name, signIn, summary) =
            inTenant {
                val name = checkNotNull(names.names(listOf(row.userId))[row.userId]) { "the reader is gone" }
                Triple(name, names.signInNames(listOf(row.userId))[row.userId], row.changeId?.let(builds::summary))
            }
        val issued = LocalDate.ofInstant(row.issuedAt, book.zone)
        val marks = CopyMarks(name, book.label, row.builtForRevision, issued, CopyCode.of(row.code!!), signIn)
        val changes = summary?.let { CopyChanges.of(BookChange.parse(it), book.entries) } ?: CopyChanges.NONE
        val out = run.dir.resolve("copy-${row.id}.pdf")
        try {
            val stamped = stamper.stamp(book.file, out, row.id, marks, changes)
            spool.check(run.dir, run.spoolBytes, listOf(out))
            // Unique per claim (a claim bumps `version`): the purge sweep relies on this key never repeating (BookPurgeSweep).
            val key = "book-copy:${row.id}:v${row.version}"
            val versionId = generated.store(CopyFilePurpose.KEY, row.id.toString(), COPY_NAME, out, stamped.pages, key)
            ready(row, versionId, stamped.pages, started)
        } finally {
            NioFiles.deleteIfExists(out)
        }
    }

    /** In one transaction: READY (guarded), [BookCopyReady] and `book.copy.made`. */
    private fun ready(
        row: CopyBuildRow,
        versionId: UUID,
        pages: Int,
        started: Instant,
    ) {
        val tenant = TenantContext.current()
        val made =
            transactions.inTenant(tenant) {
                val version = checkNotNull(files.version(versionId)) { "the stored copy is gone" }
                val made = MadeCopy(version.fileId, version.id, version.sha256, version.sizeBytes, clock.instant())
                if (!builds.ready(row.id, row.version, made)) throw LeaseLost()
                events.publishEvent(BookCopyReady(tenant.value, row.meetingId, row.id, row.userId, row.bookId))
                outcomes.audit(
                    "book.copy.made",
                    row,
                    mapOf(
                        "bookId" to row.bookId.toString(),
                        "userId" to row.userId.toString(),
                        "code" to row.code,
                        "pages" to pages,
                        "bytes" to made.bytes,
                        "sha256" to made.sha256,
                        "durationMs" to Duration.between(started, made.madeAt).toMillis(),
                        "attempts" to row.attempts,
                    ),
                )
                made
            }
        sizes.record(made.bytes.toDouble())
    }

    private fun <T> inTenant(block: () -> T): T = transactions.inTenant(TenantContext.current(), block)

    companion object {
        /** Copies made at once on a node (design §3.2): about 45 MiB of heap each (`log/T01.md`). */
        const val PERMITS = 2

        /** A run that waits longer for a permit comes back later. */
        val GATE_WAIT: Duration = Duration.ofSeconds(60)

        /** Codes drawn before a clash is an error (40 random bits: one clash is rare, five in a row are not expected). */
        const val CODE_DRAWS = 5

        /** Books fetched from storage by copy runs (once per book and run, however many copies are made of it). */
        const val FETCHED_METRIC = "memo.book.copies.fetched"

        /** The size of each copy made (design §5: storage per copy). */
        const val BYTES_METRIC = "memo.book.copy.bytes"

        /** No name or title in the stored name: it is the same for every copy. */
        const val COPY_NAME = "board-book-copy.pdf"
    }
}

/**
 * How a copy's attempt ends when it does not end READY (E02 design §1.3, E01's policy): a limit FAILED at once; a
 * transient failure PENDING again with backoff (1 to 16 minutes), FAILED `GAVE_UP` after [BookBuilder.MAX_ATTEMPTS]; a
 * copy a dead run left MAKING PENDING again with one more attempt. Each failure is audited (`book.copy.failed`).
 */
@Component
class CopyOutcomes(
    private val transactions: TenantTransactions,
    private val builds: CopyBuilds,
    private val audit: AuditLog,
) {
    /**
     * A copy a dead run left MAKING (the caller holds the meeting's copy lease, so no live run has it): PENDING with one
     * more attempt, due at once, or FAILED `GAVE_UP` past the last one, audited. In a tenant transaction.
     */
    fun recover(row: CopyBuildRow) {
        val attempts = row.attempts + 1
        if (attempts <= BookBuilder.MAX_ATTEMPTS) {
            builds.requeue(row.id, row.version, attempts)
        } else if (builds.move(row.id, row.version, CopyState.MAKING, CopyState.FAILED, attempts, BookBuilder.GAVE_UP)) {
            audit("book.copy.failed", row, mapOf("code" to BookBuilder.GAVE_UP, "attempts" to attempts))
        }
    }

    /** FAILED with [code] at once, audited. */
    fun fail(
        row: CopyBuildRow,
        code: String,
        attempts: Int,
    ): BuildOutcome {
        transactions.inTenant(TenantContext.current()) {
            if (builds.move(row.id, row.version, CopyState.MAKING, CopyState.FAILED, attempts, code)) {
                audit("book.copy.failed", row, mapOf("code" to code, "attempts" to attempts))
            }
        }
        return BuildOutcome.Done
    }

    /** PENDING again with one more attempt and its backoff, or FAILED `GAVE_UP` past the last one. */
    fun retry(
        row: CopyBuildRow,
        giveUp: String = BookBuilder.GAVE_UP,
    ): BuildOutcome {
        val attempts = row.attempts + 1
        if (attempts > BookBuilder.MAX_ATTEMPTS) return fail(row, giveUp, attempts)
        transactions.inTenant(TenantContext.current()) { builds.move(row.id, row.version, CopyState.MAKING, CopyState.PENDING, attempts) }
        return BuildOutcome.Retry(BookBuilder.backoff(attempts))
    }

    /** Audits [action] on [row]'s copy with [details] (ids, counts, codes and hashes only). In a tenant transaction. */
    fun audit(
        action: String,
        row: CopyBuildRow,
        details: Map<String, Any?>,
    ) = audit.record(
        action,
        "book_copy",
        row.id.toString(),
        after = mapOf("copyId" to row.id.toString(), "meetingId" to row.meetingId.toString()) + details,
    )
}
