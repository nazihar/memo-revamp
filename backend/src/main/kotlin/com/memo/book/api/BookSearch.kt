package com.memo.book.api

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.files.FileContents
import com.memo.files.Files
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.Timer
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.util.UUID
import java.util.concurrent.TimeUnit

@Schema(description = "A search of one's own copy (E03 design §3): the words travel in the body, never in an address")
data class BookSearchRequest(
    @field:Schema(description = "The words, 2 to 100 characters; case, accents and spacing do not matter", minLength = 2, maxLength = 100)
    val q: String,
)

@Schema(description = "A search hit: the page, and the words found with some text either side, as the page has them")
data class BookSearchHitResponse(
    val page: Int,
    val before: String,
    val match: String,
    val after: String,
)

@Schema(description = "A search's hits in page order (E03 design §3)")
data class BookSearchResponse(
    @field:Schema(description = "At most 100 hits, in page order")
    val hits: List<BookSearchHitResponse>,
    @field:Schema(description = "The hits listed")
    val total: Int,
    @field:Schema(description = "There may be more hits than listed: more than 100, or the search ran out of time")
    val truncated: Boolean,
)

/**
 * Search in one's own copy (E03 design §3, §4.3; threat model I2, I3, D1): the copy's owner only, current or an earlier copy
 * still served ([MyBookReads.own]); one streaming decrypt and scan of its book's text (`book.text`, which holds only that
 * book's view) through [FileContents], outside any transaction, stopping after [SearchScan.LIMIT] hits or [TIME_LIMIT].
 * Not audited (the open is); the words are never logged, audited, echoed in a problem or put in a metric, which counts
 * searches and their time only (`memo.book.search`). 60 searches a minute per person, at most 2 of them at once, and 8 on
 * the node ([SearchSlots], E10 C9).
 */
@Component
class BookSearch(
    private val access: BookAccess,
    private val reads: MyBookReads,
    private val files: Files,
    private val contents: FileContents,
    private val limiter: RateLimiter,
    private val slots: SearchSlots,
    private val transactions: TenantTransactions,
    meters: MeterRegistry,
) {
    private val timer: Timer =
        Timer
            .builder(METRIC)
            .description("Searches of board book copies (E03): count and time, nothing of the words")
            .register(meters)

    /** Copy [copyId] of [meetingId] searched for [q]; 422 `QUERY_LENGTH`, 429, or 404 for a copy not the caller's to search. */
    fun search(
        meetingId: UUID,
        copyId: UUID,
        q: String,
    ): BookSearchResponse {
        val words = words(q)
        val tenant = TenantContext.current()
        val text =
            transactions.readInTenant(tenant) {
                val own = reads.own(meetingId, access.member(meetingId), copyId)
                own.book.textFileVersionId
                    ?.let(files::version)
                    ?.takeIf { it.purgedAt == null }
                    ?: throw BookNotFoundException("copy")
            }
        // Counted once the copy is the caller's to search: a copy that is not answers 404 without decrypting anything. At most
        // 2 of a person's searches and 8 of the node's run at once (E10 C9, L9): the next is BUSY, before the rate counts it.
        val person = "$tenant:${(ActorContext.current().actor as? Actor.User)?.userId}"
        val scan =
            slots.take(person).use {
                limiter.consume(RateLimit.BOOK_SEARCH_PER_USER, person)
                val started = System.nanoTime()
                val scan = SearchScan(words, started + TIME_LIMIT.toNanos())
                val sink = SearchSink(scan, JSON)
                contents.write(text, sink)
                sink.finish()
                timer.record(System.nanoTime() - started, TimeUnit.NANOSECONDS)
                scan
            }
        val hits = scan.hits.map { BookSearchHitResponse(it.page, it.before, it.match, it.after) }
        return BookSearchResponse(hits, hits.size, scan.truncated)
    }

    /** The words as search compares them; 422 `QUERY_LENGTH` outside 2 to 100 characters, or with nothing to compare. */
    private fun words(q: String): String {
        val trimmed = q.trim()
        val words = trimmed.takeIf { it.codePointCount(0, it.length) in MIN_LENGTH..MAX_LENGTH }?.let(FoldedText::query)
        if (words.isNullOrEmpty()) {
            throw BookRejectedException(listOf(FieldProblem("q", QUERY_LENGTH, "Search for 2 to 100 characters.")))
        }
        return words
    }

    companion object {
        const val QUERY_LENGTH = "QUERY_LENGTH"
        const val METRIC = "memo.book.search"
        const val MIN_LENGTH = 2
        const val MAX_LENGTH = 100

        /** A search stops after this long with what it has found (threat model D1). */
        val TIME_LIMIT: Duration = Duration.ofSeconds(2)

        private val JSON: JsonMapper = JsonMapper.builder().build()
    }
}
