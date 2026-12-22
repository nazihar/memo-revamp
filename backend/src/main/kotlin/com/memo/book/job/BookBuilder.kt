package com.memo.book.job

import com.memo.book.BookReady
import com.memo.book.compile.AssembledBook
import com.memo.book.compile.BookAssembler
import com.memo.book.compile.BookInput
import com.memo.book.compile.BookLimitExceeded
import com.memo.book.compile.BookLimits
import com.memo.book.compile.BookPlan
import com.memo.book.compile.BookText
import com.memo.book.compile.Deadline
import com.memo.book.compile.PaperSanitiser
import com.memo.book.compile.PaperTexts
import com.memo.book.compile.PreparedPaper
import com.memo.book.compile.UnavailableReason
import com.memo.book.store.BookBuilds
import com.memo.book.store.BookLeases
import com.memo.book.store.BookState
import com.memo.book.store.BuildRow
import com.memo.book.store.BuiltBook
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import java.nio.file.Files as NioFiles

/**
 * One compile run of a meeting (design E01 §3.2): its lease's [holder], its spool directory [dir], the [limits] of its
 * books, and the papers it has prepared so far, by file version and planned pages: each paper is fetched, sanitised and
 * its text read once per run, however many books hold it, and by one thread while the run's other books wait for it.
 */
class CompileRun(
    val meetingId: UUID,
    val holder: String,
    val dir: Path,
    val limits: BookLimits,
    val spoolBytes: Long,
) {
    internal val papers = ConcurrentHashMap<Pair<UUID, Int>, Lazy<RunPaper>>()
    internal val spooled = AtomicInteger()
}

/** A paper as a run prepared it: sanitised (or why not), and its text read once for every book of the run ([PaperTexts]). */
internal data class RunPaper(
    val prepared: PreparedPaper,
    val text: Path?,
)

/** The run lost its lease (another run took it after it expired): it stops at once and writes nothing more. */
class LeaseLost : RuntimeException("book compile lease lost")

/** How one book's compile ended, for the run. */
sealed interface BuildOutcome {
    /** READY, FAILED, or taken by another run meanwhile: nothing more to do for it in this run. */
    data object Done : BuildOutcome

    /** A transient failure: the book is PENDING again; try it after [after]. */
    data class Retry(
        val after: Duration,
    ) : BuildOutcome

    /** This node compiles as many books as it may already: the run stops and comes back later. */
    data object Busy : BuildOutcome
}

/**
 * Compiles one PENDING book of a run (design E01 §3.2 steps 2–7): COMPILING for this run; its papers fetched and sanitised
 * through the run's cache; assembled and its text extracted in the run's spool, with `pages_done` written (and the lease
 * renewed) every 100 pages at most; stored through [GeneratedFiles]; then, in one transaction, READY with its entries,
 * [BookReady] and `book.compiled`. A limit makes it FAILED with its code at once (`TOO_MANY_PAGES`, `TIME_LIMIT`, and
 * `SPOOL_FULL` when its own files are over their share of the spool); anything else, a spool the run's other worker filled
 * included, is transient: PENDING again with backoff, FAILED `GAVE_UP` (or `SPOOL_FULL`) after [MAX_ATTEMPTS]. At most
 * [PERMITS] books compile at once on a node. Nothing of a book's content is logged (invariant 6).
 */
@Component
class BookBuilder(
    private val transactions: TenantTransactions,
    private val builds: BookBuilds,
    private val leases: BookLeases,
    private val assembler: BookAssembler,
    private val stored: BookStorage,
    private val spool: BookSpool,
    private val clock: Clock,
    meters: MeterRegistry,
    fetcher: RenditionFetcher,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val gate = Semaphore(PERMITS)
    private val fetched = meters.counter(FETCHED_METRIC)

    /** Where papers come from; tests put a counting or failing fetcher in front of the real one. */
    @Volatile var fetcher: PaperFetcher = fetcher

    /** Compiles [row] (PENDING) from [plan] in [run], when this node may compile one more book. */
    fun build(
        run: CompileRun,
        row: BuildRow,
        plan: BookPlan,
    ): BuildOutcome {
        if (!gate.tryAcquire(GATE_WAIT.toMillis(), TimeUnit.MILLISECONDS)) return BuildOutcome.Busy
        try {
            val started = clock.instant()
            val taken = transactions.inTenant(TenantContext.current()) { builds.start(row.id, row.version, started) }
            return if (taken) attempt(run, row, plan, started) else BuildOutcome.Done
        } finally {
            gate.release()
        }
    }

    /** One attempt at a COMPILING book: READY, FAILED, or PENDING again for another try. */
    @Suppress("TooGenericExceptionCaught")
    private fun attempt(
        run: CompileRun,
        row: BuildRow,
        plan: BookPlan,
        started: Instant,
    ): BuildOutcome {
        val progress = Progress(run, row.id, row.version + 1)
        return try {
            compile(run, row, plan, progress, started)
        } catch (e: BookLimitExceeded) {
            fail(row, progress.version, e.failure.name, row.attempts)
        } catch (e: SpoolFull) {
            // Over its own share: it would not fit alone. Else the other worker filled the spool: later (review B-S3).
            if (e.alone) fail(row, progress.version, SPOOL_FULL, row.attempts) else retry(row, progress.version, SPOOL_FULL)
        } catch (e: LeaseLost) {
            throw e
        } catch (e: Exception) {
            // Storage, the database, an unexpected parser failure: worth another try. Only the kind is logged.
            log.warn("Board book {} failed (attempt {}): {}", row.id, row.attempts + 1, e.javaClass.simpleName)
            retry(row, progress.version)
        }
    }

    private fun compile(
        run: CompileRun,
        row: BuildRow,
        plan: BookPlan,
        progress: Progress,
        started: Instant,
    ): BuildOutcome {
        val deadline = Deadline(run.limits.bookTime)
        val out = run.dir.resolve("book-${row.id}.pdf")
        val text = run.dir.resolve("text-${row.id}.txt")
        try {
            val papers = prepare(run, plan, progress, deadline)
            val prepared = papers.mapValues { it.value.prepared }
            val book =
                assembler.assemble(BookInput(plan, row.builtForRevision, prepared, run.limits, progress::bound, spool = run.dir), out)
            spool.check(run.dir, run.spoolBytes, listOf(out))
            val texts = papers.mapNotNull { (id, paper) -> paper.text?.let { id to it } }.toMap()
            PaperTexts(book.entries, texts).use { reuse ->
                NioFiles.newOutputStream(text).use { BookText.write(out, it, deadline, progress::texted, reuse) }
            }
            spool.check(run.dir, run.spoolBytes, listOf(out, text))
            deadline.check()
            val files = stored.store(row, out, text, book.pages)
            ready(row, progress, book, files, started)
            return BuildOutcome.Done
        } finally {
            NioFiles.deleteIfExists(out)
            NioFiles.deleteIfExists(text)
        }
    }

    /**
     * The plan's papers, by file version: each fetched, sanitised and its text read once per run, then taken from the run's
     * cache.
     */
    private fun prepare(
        run: CompileRun,
        plan: BookPlan,
        progress: Progress,
        deadline: Deadline,
    ): Map<UUID, RunPaper> =
        plan.papers.associate { paper ->
            paper.fileVersionId to
                run.papers
                    .computeIfAbsent(
                        paper.fileVersionId to paper.pages,
                    ) { lazy { prepare(run, paper.fileVersionId, paper.pages, progress, deadline) } }
                    .value
        }

    /**
     * Fetches and sanitises one paper into the run's spool, and reads its text there for every book of the run (a failed
     * fetch is tried again by the next book that needs it).
     */
    private fun prepare(
        run: CompileRun,
        fileVersionId: UUID,
        pages: Int,
        progress: Progress,
        deadline: Deadline,
    ): RunPaper {
        val n = run.spooled.incrementAndGet()
        val source = run.dir.resolve("source-$n.pdf")
        val target = run.dir.resolve("paper-$n.pdf")
        try {
            fetched.increment()
            val prepared =
                if (fetcher.fetch(fileVersionId, source)) {
                    PaperSanitiser(run.limits).prepare(source, target, pages)
                } else {
                    PreparedPaper.Unavailable(UnavailableReason.MISSING)
                }
            val text =
                (prepared as? PreparedPaper.Ready)?.let { ready ->
                    run.dir.resolve("paper-$n.jsonl").also { file ->
                        NioFiles.newOutputStream(file).use { BookText.paper(ready.file, it, deadline) }
                    }
                }
            spool.check(run.dir, run.spoolBytes, listOfNotNull(target, text))
            progress.renew()
            return RunPaper(prepared, text)
        } finally {
            NioFiles.deleteIfExists(source)
        }
    }

    /** In one transaction: READY (guarded), the entries, [BookReady] and `book.compiled`. */
    private fun ready(
        row: BuildRow,
        progress: Progress,
        book: AssembledBook,
        files: StoredBook,
        started: Instant,
    ) {
        val tenant = TenantContext.current()
        transactions.inTenant(tenant) {
            val version = checkNotNull(stored.version(files.fileVersionId)) { "the stored book is gone" }
            val built =
                BuiltBook(
                    pages = book.pages,
                    unavailablePapers = book.unavailablePapers,
                    fileId = version.fileId,
                    fileVersionId = version.id,
                    sha256 = version.sha256,
                    bytes = version.sizeBytes,
                    textFileVersionId = files.textVersionId,
                    builtAt = clock.instant(),
                )
            if (!builds.ready(row.id, progress.version, built)) throw LeaseLost()
            builds.entries(row.id, book.entries)
            stored.ready(BookReady(tenant.value, row.meetingId, row.id, row.contentKey))
            stored.audit(
                "book.compiled",
                row,
                mapOf(
                    "contentKey" to row.contentKey,
                    "builtForRevision" to row.builtForRevision,
                    "pages" to built.pages,
                    "bytes" to built.bytes,
                    "sha256" to built.sha256,
                    "unavailablePapers" to built.unavailablePapers,
                    "durationMs" to Duration.between(started, built.builtAt).toMillis(),
                    "attempts" to row.attempts,
                ),
            )
        }
    }

    /**
     * A book a dead run left COMPILING (the caller holds the meeting's lease, so no live run has it): PENDING with one more
     * attempt, due at once, or FAILED `GAVE_UP` past the last one, audited. In a tenant transaction.
     */
    fun recover(row: BuildRow) {
        val attempts = row.attempts + 1
        if (attempts <= MAX_ATTEMPTS) {
            builds.requeue(row.id, row.version, attempts)
        } else if (builds.move(row.id, row.version, BookState.COMPILING, BookState.FAILED, attempts, GAVE_UP)) {
            stored.audit("book.compile.failed", row, mapOf("code" to GAVE_UP, "attempts" to attempts))
        }
    }

    /** FAILED with [code] at once, audited. */
    private fun fail(
        row: BuildRow,
        version: Long,
        code: String,
        attempts: Int,
    ): BuildOutcome {
        transactions.inTenant(TenantContext.current()) {
            if (builds.move(row.id, version, BookState.COMPILING, BookState.FAILED, attempts, code)) {
                stored.audit("book.compile.failed", row, mapOf("code" to code, "attempts" to attempts))
            }
        }
        return BuildOutcome.Done
    }

    /** PENDING again with one more attempt and its backoff, or FAILED with [giveUp] (`GAVE_UP`) past the last one. */
    private fun retry(
        row: BuildRow,
        version: Long,
        giveUp: String = GAVE_UP,
    ): BuildOutcome {
        val attempts = row.attempts + 1
        if (attempts > MAX_ATTEMPTS) return fail(row, version, giveUp, attempts)
        transactions.inTenant(TenantContext.current()) { builds.move(row.id, version, BookState.COMPILING, BookState.PENDING, attempts) }
        return BuildOutcome.Retry(backoff(attempts))
    }

    /**
     * A COMPILING book's progress: half the pages bound plus half the pages whose text is extracted (binding and text take
     * about as long), written in its own transaction at each step the assembler and the text report (100 pages at most),
     * with the run's lease renewed. A write that loses (the book was taken back after the lease expired) stops the run.
     */
    private inner class Progress(
        private val run: CompileRun,
        private val bookId: UUID,
        start: Long,
    ) {
        private val counter = AtomicLong(start)

        /** The version the next write expects (the row moves on by one at each). */
        val version: Long get() = counter.get()

        private var bound = 0
        private var texted = 0

        fun bound(pages: Int) {
            bound = pages
            write()
        }

        fun texted(pages: Int) {
            texted = pages
            write()
        }

        /** Renews the lease alone (between papers). */
        fun renew() {
            val renewed = transactions.inTenant(TenantContext.current()) { leases.renew(run.meetingId, run.holder, leaseUntil()) }
            if (!renewed) throw LeaseLost()
        }

        private fun write() {
            val written =
                transactions.inTenant(TenantContext.current()) {
                    leases.renew(run.meetingId, run.holder, leaseUntil()) && builds.progress(bookId, version, (bound + texted) / 2)
                }
            if (!written) throw LeaseLost()
            counter.incrementAndGet()
        }

        private fun leaseUntil(): Instant = clock.instant().plus(LEASE)
    }

    companion object {
        /** Books compiled at once on a node (design E01 §3.2). */
        const val PERMITS = 2

        /** A run that waits longer for a permit comes back later. */
        val GATE_WAIT: Duration = Duration.ofSeconds(60)

        /** How long a lease lasts without being renewed. */
        val LEASE: Duration = Duration.ofMinutes(5)

        /** Transient failures retried before the book is FAILED `GAVE_UP`. */
        const val MAX_ATTEMPTS = 5

        const val GAVE_UP = "GAVE_UP"
        const val SPOOL_FULL = "SPOOL_FULL"

        /** Papers fetched from storage by compile runs (a paper is fetched once per run, whatever the books holding it). */
        const val FETCHED_METRIC = "memo.book.papers.fetched"

        private val FIRST_BACKOFF: Duration = Duration.ofMinutes(1)

        /** The wait after the [attempts]-th transient failure: 1, 2, 4, 8 and 16 minutes. */
        fun backoff(attempts: Int): Duration = FIRST_BACKOFF.multipliedBy(1L shl (attempts - 1).coerceIn(0, MAX_ATTEMPTS - 1))
    }
}
