package com.memo.book.annotate

import com.memo.book.api.BookAccess
import com.memo.book.api.BookStreams
import com.memo.book.api.CopyPrints
import com.memo.book.api.MyBookReads
import com.memo.book.api.OwnCopy
import com.memo.common.id.IdGenerator
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.RefusedException
import com.memo.files.FilePurges
import com.memo.files.OpenAudit
import org.jooq.exception.IntegrityConstraintViolationException
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** A prepared copy with notes claimed for its owner's download: the file to stream, its name and its open's audit. */
data class AnnotatedDownload(
    val exportId: UUID,
    val fileVersionId: UUID,
    val name: String,
    val audit: OpenAudit,
)

/**
 * One's own current copy with one's notes (E04 design §3, T4; lead's Q1): prepared by a background job, kept only for its
 * owner until they download it or for an hour, whichever comes first, never kept beyond. The rule is the download's (E03,
 * [CopyPrints.downloadable]): the owner's current copy under PRINT_AND_DOWNLOAD, else 404 or 403 `DOWNLOAD_NOT_ALLOWED`;
 * officers' previews, administrators and operators never reach anyone's.
 *  - **prepare** (202): the one already PREPARING or READY is answered as it is; otherwise a new one, at
 *    [RateLimit.ANNOTATION_EXPORT_PER_USER] (10 an hour), counted after the checks.
 *  - **status:** the latest of the caller's copy (NONE before any); one PREPARING past [PREPARE_LIMIT] is FAILED, one READY
 *    past its hour DELETED.
 *  - **download:** a READY one is claimed (DELETED, `DOWNLOADED`) in one transaction, so it streams once; it streams whole
 *    with `book.annotations.exported` audited at its open, and its stored file is purged right after ([finish]); 409
 *    `NOT_READY` otherwise.
 */
@Component
class AnnotatedCopies(
    private val access: BookAccess,
    private val prints: CopyPrints,
    private val copies: MyBookReads,
    private val store: AnnotatedCopyStore,
    private val scheduler: AnnotatedCopyScheduler,
    private val purges: FilePurges,
    private val limiter: RateLimiter,
    private val transactions: TenantTransactions,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    /** Starts preparing the caller's copy [copyId] of [meetingId] with their notes, or answers the one under way or ready. */
    fun prepare(
        meetingId: UUID,
        copyId: UUID,
    ): AnnotatedCopyResponse {
        val tenant = TenantContext.current()
        // Refused before the rate counts: not theirs (404), not allowed (403); one under way or ready costs nothing.
        val (userId, under) =
            transactions.readInTenant(tenant) {
                val own = prints.downloadable(meetingId, copyId)
                own.copy.userId to live(store.latest(copyId, own.copy.userId))?.let { view(it, own) }
            }
        if (under != null) return under
        limiter.consume(RateLimit.ANNOTATION_EXPORT_PER_USER, "$tenant:$userId")
        return try {
            transactions.inTenant(tenant) {
                val own = prints.downloadable(meetingId, copyId)
                val latest = store.latest(copyId, userId)
                live(latest)?.let { view(it, own) } ?: start(meetingId, own, latest)
            }
        } catch (_: DataIntegrityViolationException) {
            // A second request for the same copy started one first (one live row per copy and owner): answer that one.
            status(meetingId, copyId)
        } catch (_: IntegrityConstraintViolationException) {
            // The same race, as jOOQ reports it.
            status(meetingId, copyId)
        }
    }

    /** Where the caller's copy [copyId] of [meetingId] with notes is: NONE before any. 404 for a copy that is not theirs. */
    fun status(
        meetingId: UUID,
        copyId: UUID,
    ): AnnotatedCopyResponse =
        transactions.readInTenant(TenantContext.current()) {
            val own = copies.own(meetingId, access.member(meetingId), copyId)
            store.latest(copyId, own.copy.userId)?.let { view(it, own) } ?: AnnotatedCopyResponse(AnnotatedCopyStatus.NONE)
        }

    /** The caller's READY copy [copyId] of [meetingId] with notes, claimed for this download; 409 `NOT_READY` otherwise. */
    fun download(
        meetingId: UUID,
        copyId: UUID,
    ): AnnotatedDownload =
        transactions.inTenant(TenantContext.current()) {
            val own = prints.downloadable(meetingId, copyId)
            val now = clock.instant()
            val row = store.latest(copyId, own.copy.userId)?.takeIf { it.state == AnnotatedCopyState.READY && !expired(it, now) }
            if (row == null || !store.delete(row.id, AnnotatedCopyDeleted.DOWNLOADED, now)) {
                throw RefusedException(NOT_READY, "Your copy with notes is not ready, or it was deleted. Prepare it again.")
            }
            val details =
                mapOf(
                    "meetingId" to meetingId.toString(),
                    "bookId" to own.copy.bookId.toString(),
                    "ownerId" to own.copy.userId.toString(),
                    "code" to own.copy.code,
                    "revision" to own.copy.builtForRevision,
                    "exportId" to row.id.toString(),
                    "annotations" to row.annotations,
                    "bytes" to row.bytes,
                )
            AnnotatedDownload(
                row.id,
                checkNotNull(row.fileVersionId),
                AnnotatedCopyRuns.name(own.copy.builtForRevision),
                OpenAudit(EXPORTED, BookStreams.COPY_TYPE, copyId.toString(), details),
            )
        }

    /** After [download] streamed (or failed to): its stored file is purged, whatever happened. */
    fun finish(download: AnnotatedDownload) {
        purges.purge(download.fileVersionId)
        transactions.inTenant(TenantContext.current()) { store.purged(download.exportId, clock.instant()) }
    }

    /** A new preparation of [own], the stale or expired [latest] retired first (one live row per copy and owner). */
    private fun start(
        meetingId: UUID,
        own: OwnCopy,
        latest: AnnotatedCopyRow?,
    ): AnnotatedCopyResponse {
        val now = clock.instant()
        when (latest?.state) {
            AnnotatedCopyState.PREPARING -> store.fail(latest.id, STALE)
            AnnotatedCopyState.READY -> store.delete(latest.id, AnnotatedCopyDeleted.EXPIRED, now)
            else -> Unit
        }
        val id = ids.next()
        store.insert(id, meetingId, own.copy.id, own.copy.userId, now)
        scheduler.prepare(id)
        return view(checkNotNull(store.one(id)), own)
    }

    /** [row] when it is under way or ready now, else null. */
    private fun live(row: AnnotatedCopyRow?): AnnotatedCopyRow? {
        val now = clock.instant()
        return row?.takeIf {
            (it.state == AnnotatedCopyState.PREPARING && !stale(it, now)) || (it.state == AnnotatedCopyState.READY && !expired(it, now))
        }
    }

    private fun view(
        row: AnnotatedCopyRow,
        own: OwnCopy,
    ): AnnotatedCopyResponse {
        val now = clock.instant()
        return when {
            row.state == AnnotatedCopyState.PREPARING -> {
                AnnotatedCopyResponse(if (stale(row, now)) AnnotatedCopyStatus.FAILED else AnnotatedCopyStatus.PREPARING)
            }

            row.state == AnnotatedCopyState.READY && expired(row, now) -> {
                AnnotatedCopyResponse(AnnotatedCopyStatus.DELETED, AnnotatedCopyDeleted.EXPIRED)
            }

            row.state == AnnotatedCopyState.READY -> {
                AnnotatedCopyResponse(
                    AnnotatedCopyStatus.READY,
                    notes = row.annotations,
                    name = AnnotatedCopyRuns.name(own.copy.builtForRevision),
                    expiresAt = row.expiresAt,
                )
            }

            row.state == AnnotatedCopyState.FAILED -> {
                AnnotatedCopyResponse(AnnotatedCopyStatus.FAILED)
            }

            else -> {
                AnnotatedCopyResponse(AnnotatedCopyStatus.DELETED, row.deletedBecause)
            }
        }
    }

    private fun stale(
        row: AnnotatedCopyRow,
        now: Instant,
    ): Boolean = row.createdAt.plus(PREPARE_LIMIT) <= now

    private fun expired(
        row: AnnotatedCopyRow,
        now: Instant,
    ): Boolean = row.expiresAt?.let { it <= now } ?: true

    companion object {
        const val NOT_READY = "NOT_READY"
        const val EXPORTED = "book.annotations.exported"

        /** A preparation not READY by then is taken as failed (its job died beyond reviving); the member prepares it again. */
        val PREPARE_LIMIT: Duration = Duration.ofMinutes(15)

        /** The error of a preparation retired by a new one after [PREPARE_LIMIT]. */
        const val STALE = "STALE"
    }
}
