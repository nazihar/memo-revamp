package com.memo.voting.internal

import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import com.memo.meeting.ItemElectorate
import com.memo.meeting.ItemVoters
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import java.util.UUID

/**
 * Not there, or not visible to the actor (another tenant, a meeting they do not see, an item they may not read or are
 * recused from): the same 404 either way, so a vote's existence is never revealed (design §4, threat I7).
 */
class VoteNotFoundException(
    what: String = "vote",
) : RuntimeException("$what not found")

/** Well-formed input the vote rules refuse (422 `validation`, one entry per field). */
class VoteRejectedException(
    val problems: List<FieldProblem>,
) : RuntimeException("vote request rejected: ${problems.joinToString { "${it.field}:${it.code}" }}")

/** The person may not vote on the item now (403 `NOT_ELIGIBLE`), and why (design §1.4). */
class NotEligibleException(
    val why: Ineligible,
) : RuntimeException("not eligible: $why")

/**
 * Problems of the voting endpoints, and of voting work done inside another module's request (a circulation refused at
 * circulate): the exceptions handled are the voting module's own. A meeting not found is the meeting advice's.
 */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
class VotingProblems {
    @ExceptionHandler(VoteNotFoundException::class)
    fun notFound(ex: VoteNotFoundException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.message ?: "Not found"))

    @ExceptionHandler(VoteRejectedException::class)
    fun rejected(ex: VoteRejectedException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT).body(
            ProblemTypes.validation(ex.problems).apply { status = HttpStatus.UNPROCESSABLE_CONTENT.value() },
        )

    @ExceptionHandler(NotEligibleException::class)
    fun notEligible(ex: NotEligibleException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.FORBIDDEN).body(
            ProblemTypes.of(HttpStatus.FORBIDDEN, ProblemTypes.FORBIDDEN, "You are not voting on this item.").apply {
                setProperty("reason", "NOT_ELIGIBLE")
                setProperty("eligibility", ex.why.name)
            },
        )
}

/** The signed-in user acting, or null for the system. */
internal fun actorOrNull(): UUID? = (ActorContext.current().actor as? Actor.User)?.userId

/** The signed-in user acting; votes and ballots are a person's. */
internal fun actor(): UUID = checkNotNull(actorOrNull()) { "a vote is changed by a signed-in user" }

/** Throws [VoteRejectedException] when [problems] is not empty. */
internal fun requireNoProblems(problems: List<FieldProblem>) {
    if (problems.isNotEmpty()) throw VoteRejectedException(problems)
}

/** The request as `Idempotency` compares it: with the actor, so another user's replay of a key is refused. */
internal fun fingerprint(request: String): String = "${actorOrNull()}\n$request"

/** 412 when [vote] is not at the [version] the client read. */
internal fun requireVersion(
    vote: VoteRow,
    version: Long,
) {
    if (vote.version != version) throw ConcurrentModificationException("vote ${vote.id}", version)
}

/** 412 when a guarded update of [voteId] at [version] changed no row (a concurrent change). */
internal fun requireUpdated(
    updated: Boolean,
    voteId: UUID,
    version: Long,
) {
    if (!updated) throw ConcurrentModificationException("vote $voteId", version)
}

/** The electorate of [vote]'s item now; 404 when its meeting is gone. */
internal fun ItemVoters.of(vote: VoteRow): ItemElectorate = now(vote.meetingId, vote.itemId) ?: throw VoteNotFoundException("meeting")
