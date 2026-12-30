package com.memo.common.ratelimit

import com.github.kagkarlsson.scheduler.task.helper.RecurringTask
import com.github.kagkarlsson.scheduler.task.schedule.Schedules
import com.memo.common.jobs.Jobs
import io.github.bucket4j.Bandwidth
import io.github.bucket4j.BucketConfiguration
import io.github.bucket4j.distributed.ExpirationAfterWriteStrategy
import io.github.bucket4j.distributed.proxy.ProxyManager
import io.github.bucket4j.postgresql.Bucket4jPostgreSQL
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import javax.sql.DataSource

/** A named limit: [capacity] requests per [period], refilled smoothly (ADR-0025). The table below is the configuration. */
@Suppress("MagicNumber")
enum class RateLimit(
    val capacity: Long,
    val period: Duration,
) {
    LOGIN_PER_IP(20, Duration.ofMinutes(1)),
    LOGIN_PER_ACCOUNT(10, Duration.ofMinutes(15)),
    OTP_PER_USER(5, Duration.ofMinutes(1)),
    PASSWORD_RESET_PER_IP(5, Duration.ofHours(1)),
    PASSWORD_RESET_PER_ACCOUNT(3, Duration.ofHours(1)),
    INVITATION_PER_IP(10, Duration.ofHours(1)),

    // Emails an administrator has sent to one person's address (feature update 23): the invitation again, or the link that
    // confirms a new address. Per person, by all administrators together, so nobody's mailbox is flooded.
    ACCOUNT_MAIL_PER_USER(5, Duration.ofHours(1)),

    // The apps' token address (ADR-0089), per address: a phone renews every 10 minutes at most, and a whole head office may
    // share one address.
    APP_TOKEN_PER_IP(600, Duration.ofMinutes(1)),

    // Challenges and confirmations with a face or fingerprint (ADR-0090), per phone.
    APP_CONFIRM_PER_DEVICE(30, Duration.ofMinutes(1)),

    // The public read of the password's minimum (E06-h), per address: the sign-in screens ask for it once per visit, so its
    // own bucket keeps the invitation and reset budgets (10 and 5 an hour) for the forms themselves.
    PASSWORD_RULES_PER_IP(60, Duration.ofMinutes(1)),
    DIRECTORY_SEARCH_PER_USER(60, Duration.ofMinutes(1)),
    UPLOAD_PER_USER(30, Duration.ofMinutes(1)),

    // Uploads of a legacy import's originals (design E06 §5.1), for purposes that ask for it: at 30 a minute a folder of
    // 25,000 files would take 14 hours.
    IMPORT_INTAKE_PER_USER(600, Duration.ofMinutes(1)),
    MAIL_TEST_PER_TENANT(5, Duration.ofHours(1)),
    AUDIT_QUERY_PER_USER(60, Duration.ofMinutes(1)),
    AUDIT_EXPORT_PER_TENANT(5, Duration.ofHours(1)),
    WORKFLOW_SIMULATION_PER_USER(30, Duration.ofMinutes(1)),

    // Searches of one person (design E05 §3): the 31st in a minute is refused.
    SEARCH_PER_USER(30, Duration.ofMinutes(1)),

    // Changes to a meeting's draft agenda by one person (design E03, threat model D1): a flood of moves cannot slow the
    // builder for others; a secretary dragging items around stays far below it.
    AGENDA_WRITE_PER_USER(120, Duration.ofMinutes(1)),

    // Resending a meeting's invitations (design E05 §1.3, threat model D1): besides once per person per 10 minutes, a
    // meeting's invitations are resent at most 6 times an hour, by all its secretaries together.
    MEETING_RESEND_PER_MEETING(6, Duration.ofHours(1)),

    // Exports of the register of declarations by one person (design E04 §3, threat model): each holds up to 20,000 rows.
    DECLARATION_EXPORT_PER_USER(5, Duration.ofHours(1)),

    // Exports of a committee's action tracker by one person (design E07 §3, threat model): each holds up to 5,000 rows.
    ACTION_EXPORT_PER_USER(10, Duration.ofHours(1)),

    // Searches of the decision register by one person (design E08 §3): the 31st in a minute is refused. Its own bucket, so
    // an auditor working through the register does not use up their memo searches.
    DECISION_SEARCH_PER_USER(30, Duration.ofMinutes(1)),

    // Attendance exports of a committee for the annual report by one person (design E08 §2.4, threat model).
    ANALYTICS_EXPORT_PER_USER(5, Duration.ofHours(1)),

    // Exports of the decision register by one person (design E08 §1.5, threat model D2): each holds up to 20,000 rows.
    REGISTER_EXPORT_PER_USER(5, Duration.ofHours(1)),

    // My tasks filtered by words (redesign E04 design §9.2, threat model D1): a search over the person's own tasks while
    // they type, at the search suggestions' rate. Requests without words are not limited.
    INBOX_FILTER_PER_USER(30, Duration.ofMinutes(1)),

    // "Compile again" of a meeting's board book by one person (Phase 5 design E01 §4, threat model D2): each plans the
    // meeting and may start a compile run of every failed book.
    BOOK_COMPILE_PER_USER(10, Duration.ofHours(1)),

    // A member's searches of their board book copy (Phase 5 design E03 §3, threat model D1): each decrypts and scans the
    // book's text, up to 1,500 pages and more.
    BOOK_SEARCH_PER_USER(60, Duration.ofMinutes(1)),

    // Recorded prints of one's own board book copy (Phase 5 design E03 §3, threat model D1): each up to 300 pages.
    BOOK_PRINT_PER_USER(20, Duration.ofHours(1)),

    // Downloads of one's own board book copy (Phase 5 design E03 §3, threat model D1): each the whole copy.
    BOOK_DOWNLOAD_PER_USER(10, Duration.ofHours(1)),

    // Fetches of a whole board book copy that are not the viewer's reads (PR #409 security review L1, Phase 5 E10 C9): the
    // browser opening the address, a download manager, a script. Each is audited as book.copy.fetched.
    BOOK_FETCH_PER_USER(20, Duration.ofHours(1)),

    // Batches of operations on one's own board book annotations (Phase 5 design E04 §3, threat model D1): each up to 100.
    ANNOTATION_OPS_PER_USER(120, Duration.ofMinutes(1)),

    // Batches of changes to one's own marks on memos (feature updates, item 2): as the board book's.
    MEMO_MARK_OPS_PER_USER(120, Duration.ofMinutes(1)),

    // Preparations of one's own board book copy with one's notes (Phase 5 design E04 §3, threat model D2): each a job that
    // decrypts and writes the whole copy.
    ANNOTATION_EXPORT_PER_USER(10, Duration.ofHours(1)),

    // Live streams opened by one person (ADR-0079, threat model D1): a tab reconnects about every 5 minutes, and at once
    // after a deploy or a network change; a script opening streams in a loop is refused from the 31st in a minute.
    LIVE_OPEN_PER_USER(30, Duration.ofMinutes(1)),

    // Checks of a signed document's signatures by one person (Phase 5 E06 design §3, threat model D1): each runs DSS over the
    // whole document on the job pool.
    SIGNATURE_CHECK_PER_USER(10, Duration.ofMinutes(1)),

    // Changes of one's own Simple view (Phase 5 E08 design §3, threat model): each real change is an audit row, so a
    // script toggling ON and OFF in a loop is refused from the 31st in a minute. A person never comes near it.
    DIRECTOR_MODE_WRITE_PER_USER(30, Duration.ofMinutes(1)),

    // Sign-offs in review rooms by one person (Phase 5 E09 design §3, threat model D1): an invitee working through a room's
    // matters stays far below it.
    ROOM_SIGNOFF_PER_USER(30, Duration.ofMinutes(1)),
    ;

    internal val configuration: BucketConfiguration by lazy {
        BucketConfiguration
            .builder()
            .addLimit(
                Bandwidth
                    .builder()
                    .capacity(capacity)
                    .refillGreedy(capacity, period)
                    .build(),
            ).build()
    }
}

/** The limit is exhausted; retry after [retryAfter]. Rendered as 429 with `Retry-After`. */
class RateLimitedException(
    val retryAfter: Duration,
) : RuntimeException("Rate limit exceeded")

/**
 * Cluster-wide rate limits in PostgreSQL (Bucket4j, ADR-0025). Keys are the first 8 bytes of SHA-256 of
 * `<limit>:<subject>`, so no IP address or email reaches the table. Each check is one short transaction on its own
 * connection: call it before opening a business transaction.
 */
@Component
class RateLimiter(
    dataSource: DataSource,
) {
    private val buckets: ProxyManager<Long> =
        Bucket4jPostgreSQL
            .selectForUpdateBasedBuilder(dataSource)
            .table(TABLE)
            .idColumn("id")
            .stateColumn("state")
            .expiresAtColumn("expires_at")
            .expirationAfterWrite(ExpirationAfterWriteStrategy.basedOnTimeForRefillingBucketUpToMax(Duration.ofMinutes(1)))
            .build()

    /** Takes one token for [subject] under [limit], or throws [RateLimitedException]. */
    fun consume(
        limit: RateLimit,
        subject: String,
    ) {
        val probe = buckets.getProxy(key(limit, subject)) { limit.configuration }.tryConsumeAndReturnRemaining(1)
        if (!probe.isConsumed) throw RateLimitedException(Duration.ofNanos(probe.nanosToWaitForRefill))
    }

    companion object {
        const val TABLE = "identity_rate_limit_bucket"

        internal fun key(
            limit: RateLimit,
            subject: String,
        ): Long = ByteBuffer.wrap(MessageDigest.getInstance("SHA-256").digest("${limit.name}:$subject".toByteArray(Charsets.UTF_8))).long
    }
}

@Configuration(proxyBeanMethods = false)
class RateLimitTasks {
    /** Removes buckets that have refilled completely (their `expires_at`, epoch milliseconds, has passed). */
    @Bean
    fun rateLimitCleanupTask(
        jobs: Jobs,
        dataSource: DataSource,
        clock: Clock,
    ): RecurringTask<Void> =
        jobs.platformTask("rate-limit-cleanup", Schedules.fixedDelay(Duration.ofDays(1))) {
            JdbcTemplate(dataSource).update("delete from identity_rate_limit_bucket where expires_at < ?", clock.millis())
        }
}
