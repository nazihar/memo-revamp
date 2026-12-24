package com.memo.search.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.SignedIn
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.memo.MemoPick
import com.memo.memo.MemoPicks
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

/** What to look for when linking a memo: words typed so far, and what not to offer. */
data class FindMemosRequest(
    @field:Schema(description = "Part of the number or the subject, or the author's name; blank for the memos opened last")
    val q: String? = null,
    @field:Schema(description = "The memo the link starts from: it and the memos it links to already are left out")
    val linkFrom: UUID? = null,
    @field:Schema(description = "Other memos not to offer, for example those an action has already; at most 100")
    val exclude: List<UUID>? = null,
)

/** A memo to choose, with enough to tell it from the others. */
data class FoundMemoView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val memoId: UUID,
    val number: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val typeName: String,
    val authorName: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: String,
    /** When it was raised. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val createdAt: Instant,
)

/**
 * Finding a memo to link to (owner's update 28): the memos the reader takes part in by any part of the number or subject and
 * by the author, then the search index's matches on the number and details, which also reach the units they read. The read
 * rule is in every query and applied once more to what is shown. Looking with words is audited as a search. Inside a tenant
 * transaction.
 */
@Service
class MemoFinder(
    private val picks: MemoPicks,
    private val finder: SearchFinder,
    private val scopes: ReaderScopes,
    private val audit: AuditLog,
) {
    fun find(request: FindMemosRequest): List<MemoPick> {
        val q = request.q?.trim().orEmpty()
        val excluded = request.exclude.orEmpty().toSet() + request.linkFrom?.let(picks::linkedFrom).orEmpty()
        val room = SHOWN + excluded.size
        val found = if (q.isEmpty()) picks.recent(room) else picks.matching(SearchQueries.terms(q), room) + indexed(q)
        val shown = picks.views((found.distinct() - excluded).take(VIEWED)).take(SHOWN)
        if (q.isNotEmpty()) record(q, shown)
        return shown
    }

    /** The index's matches on the number, the subject and the details: the last word as a prefix from three characters. */
    private fun indexed(q: String): List<UUID> {
        val terms = SearchQueries.terms(q)
        val typing = terms.last().length >= SearchService.PREFIX_MIN
        val criteria =
            SearchCriteria(
                text = (if (typing) terms.dropLast(1) else terms).joinToString(" "),
                prefix = terms.last().takeIf { typing },
                statuses = LINKABLE,
                inNotes = false,
                inDocuments = false,
            )
        val byWords = finder.find(criteria, scopes.of(reader()), SearchService.SUGGEST_CAP)
        // A whole number is looked up as typed; as a prefix it would only be a word.
        val byNumber =
            SearchReferences.keys(q)?.let { finder.find(criteria.copy(text = q, prefix = null), scopes.of(reader()), SHOWN) }.orEmpty()
        return (byNumber.filter { it.byNumber } + byWords).map { it.memoId }
    }

    private fun record(
        q: String,
        shown: List<MemoPick>,
    ) = audit.record(
        "search.performed",
        SearchService.OBJECT_TYPE,
        reader().toString(),
        after = mapOf("mode" to "link", "q" to q, "count" to shown.size, "memos" to shown.map { it.memoId.toString() }),
    )

    private fun reader(): UUID = checkNotNull((ActorContext.current().actor as? Actor.User)?.userId) { "search needs a signed-in user" }

    companion object {
        const val SHOWN = 8
        const val MAX_EXCLUDED = 100

        /** How many are read to show [SHOWN]: some may have changed since the index was written. */
        private const val VIEWED = 40
        private val LINKABLE = setOf("IN_REVIEW", "RETURNED", "APPROVED", "REJECTED", "WITHDRAWN", "CANCELLED", "CLOSED")
    }
}

/** The one search box behind every "link a memo" (owner's update 28); the words travel in the body only. */
@RestController
@RequestMapping("/api/v1/search")
@Tag(name = "search")
class MemoFinderController(
    private val finder: MemoFinder,
    private val transactions: TenantTransactions,
    private val limiter: RateLimiter,
) {
    @PostMapping("/memos")
    @SignedIn
    @Operation(
        operationId = "findMemos",
        summary = "Up to 8 memos to link to, by part of the number, the subject or the author; without words, those I opened last",
    )
    fun find(
        @RequestBody body: FindMemosRequest,
    ): ResponseEntity<List<FoundMemoView>> {
        val words = !body.q.isNullOrBlank()
        val problems =
            listOfNotNull(
                FieldProblem("exclude", "TOO_MANY", "At most ${MemoFinder.MAX_EXCLUDED} memos.")
                    .takeIf { (body.exclude?.size ?: 0) > MemoFinder.MAX_EXCLUDED },
            ) + if (words) SearchQueries.problems(SearchQuery(q = body.q.orEmpty())) else emptyList()
        if (problems.isNotEmpty()) throw SearchRejectedException(problems)
        if (words) {
            limiter.consume(
                RateLimit.SEARCH_PER_USER,
                ActorContext
                    .current()
                    .actor.id
                    .orEmpty(),
            )
        }
        val found = transactions.inTenant(TenantContext.current()) { finder.find(body) }
        val view = found.map { FoundMemoView(it.memoId, it.reference, it.subject, it.typeName, it.authorName, it.status, it.createdAt) }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(view)
    }
}
