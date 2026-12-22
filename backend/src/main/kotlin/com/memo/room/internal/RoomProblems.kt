package com.memo.room.internal

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import java.util.UUID

/**
 * Not there, or not visible to the actor (another tenant, a room they are not invited to, a matter they do not see): the
 * same 404 either way, so a room's existence is never revealed (design §3.1).
 */
class RoomNotFoundException(
    what: String = "review room",
) : RuntimeException("$what not found")

/** Well-formed input the sign-off rules refuse (422 `validation`, one entry per field). */
class SignOffRejectedException(
    val problems: List<FieldProblem>,
) : RuntimeException("sign-off rejected: ${problems.joinToString { "${it.field}:${it.code}" }}")

/** The invitee may not sign off on the matter (403 `NOT_ELIGIBLE`): recused from it, restricted away, or not invited. */
class SignOffNotEligibleException : RuntimeException("not eligible to sign off")

/** Problems of the room endpoints: the room module's own exceptions. A meeting not found is the meeting advice's. */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
class RoomProblems {
    @ExceptionHandler(RoomNotFoundException::class)
    fun notFound(ex: RoomNotFoundException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.message ?: "Not found"))

    @ExceptionHandler(SignOffRejectedException::class)
    fun rejected(ex: SignOffRejectedException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT).body(
            ProblemTypes.validation(ex.problems).apply { status = HttpStatus.UNPROCESSABLE_CONTENT.value() },
        )

    @ExceptionHandler(SignOffNotEligibleException::class)
    fun notEligible(): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.FORBIDDEN).body(
            ProblemTypes.of(HttpStatus.FORBIDDEN, ProblemTypes.FORBIDDEN, "You may not sign off on this matter.").apply {
                setProperty("reason", "NOT_ELIGIBLE")
            },
        )
}

/** The signed-in user acting, or null for the system. */
internal fun actorOrNull(): UUID? = (ActorContext.current().actor as? Actor.User)?.userId

/** The signed-in user acting: a sign-off is a person's own. */
internal fun actor(): UUID = checkNotNull(actorOrNull()) { "a sign-off is given by a signed-in user" }

/** Throws [SignOffRejectedException] when [problems] is not empty. */
internal fun requireNoProblems(problems: List<FieldProblem>) {
    if (problems.isNotEmpty()) throw SignOffRejectedException(problems)
}

/** The request as `Idempotency` compares it: with the actor, so another user's replay of a key is refused. */
internal fun fingerprint(request: String): String = "${actorOrNull()}\n$request"
