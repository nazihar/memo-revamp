package com.memo.memo.internal

import com.memo.common.authz.SignedIn
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.unreadableBody
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Clock
import java.util.UUID

/** The team view's status: every open task, or only the overdue ones. */
enum class TeamStatus { PENDING, OVERDUE }

/** The body of `POST /inbox/team/query`: the team view's filters, and words that stay out of URLs (AGENTS.md §3.4). */
data class TeamQuery(
    val unit: UUID? = null,
    @field:Schema(description = "PENDING by default")
    val status: TeamStatus? = null,
    val person: UUID? = null,
    @field:Schema(
        description = "Words in the subject, or the start of the reference, case-insensitive; 1 to 200 characters, blank is none",
        maxLength = InboxQueries.MAX_WORDS,
    )
    val q: String? = null,
    val cursor: String? = null,
    @field:Schema(description = "1 to 100, 25 by default", minimum = "1", maximum = "100")
    val limit: Int? = null,
)

/**
 * The Inbox's memo lists and the team view with words (2026-12-14): every tab searches and filters, the words in the body
 * only, one rate-limit token for each request that has words (threat model E04 D1), as My tasks does.
 */
@RestController
@RequestMapping("/api/v1/inbox")
@Tag(name = "memo")
class MyMemosController(
    private val memos: MyMemos,
    private val team: MemoTeam,
    private val queries: InboxQueries,
    private val transactions: TenantTransactions,
    private val limiter: RateLimiter,
    private val clock: Clock,
) {
    @PostMapping("/memos/query")
    @SignedIn
    @Operation(
        operationId = "queryMyMemos",
        summary =
            "The memos I have a part in, by list (drafts, discarded drafts, sent back to me, ongoing, ended), filtered by words, my " +
                "part, status, memo type, whether I get their updates and when they ended; the total on the first page",
    )
    fun memos(
        @RequestBody body: MemoListQuery,
    ): ResponseEntity<MyMemoPage> {
        val query = CheckedMemoListQuery.of(body)
        if (query.hasWords) spend()
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { memos.page(query, clock.instant()) })
    }

    @PostMapping("/team/query")
    @SignedIn
    @Operation(
        operationId = "queryTeamTasks",
        summary =
            "Open tasks of the people in the units I oversee, by due time, filtered by unit, status, person and words; " +
                "the totals on the first page (heads and holders of inbox.team.read)",
    )
    fun team(
        @RequestBody(required = false) body: TeamQuery?,
    ): ResponseEntity<TeamPage> {
        val asked = body ?: TeamQuery()
        val q = asked.q?.trim()?.takeIf { it.isNotEmpty() }
        val problems =
            listOfNotNull(
                FieldProblem("q", "TOO_LONG", "Use at most ${InboxQueries.MAX_WORDS} characters.")
                    .takeIf { (q?.length ?: 0) > InboxQueries.MAX_WORDS },
                FieldProblem("limit", "RANGE", "Ask for 1 to ${InboxQueries.MAX_LIMIT} tasks.")
                    .takeIf { asked.limit?.let { it !in 1..InboxQueries.MAX_LIMIT } == true },
            )
        if (problems.isNotEmpty()) throw MemoRejectedException(problems)
        if (q != null) spend()
        val page =
            transactions.readInTenant(TenantContext.current()) {
                val user = checkNotNull((ActorContext.current().actor as? Actor.User)?.userId) { "the team view needs a signed-in user" }
                val filter =
                    TeamFilter(asked.unit, asked.status == TeamStatus.OVERDUE, asked.person, queries.subjectFilter(q, emptyList(), user))
                team.tasks(filter, asked.cursor, asked.limit ?: TEAM_LIMIT)
            }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(page)
    }

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadable(ex: HttpMessageNotReadableException): ResponseEntity<ProblemDetail> = unreadableBody(ex)

    private fun spend() {
        limiter.consume(RateLimit.INBOX_FILTER_PER_USER, "${TenantContext.current()}:${ActorContext.current().actor.id.orEmpty()}")
    }

    private companion object {
        const val TEAM_LIMIT = 25
    }
}
