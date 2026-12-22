package com.memo.signature.internal

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantId
import com.memo.files.FileInfo
import com.memo.files.FilePurpose
import com.memo.files.FileType
import com.memo.files.StorageClass
import com.memo.memo.FixityRecord
import com.memo.memo.RecordFixitySource
import org.springframework.stereotype.Component
import java.sql.Connection
import java.time.Clock
import java.time.Duration
import java.util.UUID
import java.util.concurrent.Semaphore
import javax.sql.DataSource

/**
 * The signed revisions of a request's document (ADR-0077, design E06 §1.1): one file per request, a version per revision,
 * in record storage (object-locked, encrypted per tenant), locked at least as long as the source (the request's
 * `lock_until`, in whole years from the upload; the tenant's default when the source has none). Stored by the
 * `signature-apply` job alone, and never served by the generic files endpoints: the request's document endpoint streams
 * the head to the document's readers, auditing the open.
 */
@Component
class SignedPdfPurpose(
    private val requests: SignatureRequestStore,
    private val clock: Clock,
) : FilePurpose {
    override val key = KEY
    override val allowedTypes = setOf(FileType.PDF)
    override val maxBytes = MAX_BYTES
    override val maxPdfPages = MAX_PAGES
    override val storage = StorageClass.RECORD
    override val auditReads = true

    /** Made by the signing job from a scanned record: stored without the scan (E10 C12); nobody reads it through `/files`. */
    override val generated = true

    override fun mayUpload(ownerId: String?): Boolean = (ActorContext.currentOrNull()?.actor as? Actor.System)?.name == JOB

    override fun mayRead(file: FileInfo): Boolean = false

    /** Whole years from now to the source's lock date, at least one; null (the tenant's default) when it has none. */
    override fun retentionYears(ownerId: String?): Int? {
        val request = ownerId?.let { runCatching { UUID.fromString(it) }.getOrNull() }?.let(requests::find)
        val until = request?.lockUntil ?: return null
        val days = Duration.between(clock.instant(), until).toDays()
        return ((days + DAYS_A_YEAR - 1) / DAYS_A_YEAR).toInt().coerceAtLeast(1)
    }

    companion object {
        const val KEY = "signature.signed-pdf"

        /** The system actor that stores signed revisions: the signing job. */
        const val JOB = SignatureJobTasks.APPLY
        const val MAX_BYTES = 1L shl 30
        const val MAX_PAGES = 5_000
        private const val DAYS_A_YEAR = 365L
    }
}

/**
 * The signed revisions in the memo module's weekly fixity run (ADR-0053, design E06 §2): each stored revision re-hashed
 * against the SHA-256 recorded when it was signed; a mismatch audited `signature.fixity.mismatch` on the request, each run
 * `signature.fixity.verified` with its counts.
 */
@Component
class SignatureFixity(
    private val signing: SigningStore,
) : RecordFixitySource {
    override val verifiedAction = "signature.fixity.verified"
    override val mismatchAction = "signature.fixity.mismatch"
    override val objectType = SignatureRequestService.OBJECT_TYPE

    override fun page(
        after: UUID?,
        limit: Int,
    ): List<FixityRecord> =
        signing.signedAfter(after, limit).map { s ->
            val version = checkNotNull(s.fileVersionId)
            FixityRecord(
                id = s.id,
                fileVersionId = version,
                sha256 = checkNotNull(s.sha256),
                objectType = SignatureRequestService.OBJECT_TYPE,
                objectId = s.requestId.toString(),
                details = mapOf("slotId" to s.id.toString(), "revision" to s.revision, "fileVersionId" to version.toString()),
            )
        }
}

/**
 * Serialises the signing job per request across nodes (design E06 §1.3: two signers at once both end up in the document,
 * one revision after the other), without waiting: a try takes the request's PostgreSQL advisory lock with
 * `pg_try_advisory_lock`, on a connection of its own, held while the job reads the head, signs it, stores the new revision
 * (through the files pipeline, which runs outside a transaction) and moves the head; released when the work ends, or by the
 * server when the connection dies. When another try of the request holds it, or [AT_ONCE] signings already run on this
 * node, the try is busy and does nothing, and the scheduler runs it again [BUSY_RETRY] later (PR #404 review: a try that
 * waited for the lock held a pooled connection, and a few of them used up the pool). So at most [AT_ONCE] pooled
 * connections per node are held for these locks, however many sign at once.
 */
@Component
class SigningLocks(
    private val dataSource: DataSource,
) {
    private val running = Semaphore(AT_ONCE)

    /** Runs [work] under the lock of [tenant]'s request [requestId]; false, having done nothing, when it is busy. */
    fun tryHolding(
        tenant: TenantId,
        requestId: UUID,
        work: () -> Unit,
    ): Boolean {
        if (!running.tryAcquire()) return false
        try {
            return dataSource.connection.use { holdingOn(it, "signature.apply:$tenant:$requestId", work) }
        } finally {
            running.release()
        }
    }

    private fun holdingOn(
        connection: Connection,
        key: String,
        work: () -> Unit,
    ): Boolean {
        if (!connection.answer("select pg_try_advisory_lock(hashtextextended(?, 0))", key)) return false
        try {
            work()
        } finally {
            connection.answer("select pg_advisory_unlock(hashtextextended(?, 0))", key)
        }
        return true
    }

    private fun Connection.answer(
        sql: String,
        key: String,
    ): Boolean =
        prepareStatement(sql).use { statement ->
            statement.setString(1, key)
            statement.executeQuery().use { it.next() && it.getBoolean(1) }
        }

    companion object {
        /** Signings at once on one node: each holds a pooled connection for its lock (the pool has 10). */
        const val AT_ONCE = 3

        /** How soon a busy try runs again. */
        val BUSY_RETRY: Duration = Duration.ofSeconds(5)
    }
}
