package com.memo.book.api

import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/** Not there, or not for the actor: the same 404 either way (design E01 §4). */
class BookNotFoundException(
    what: String,
) : RuntimeException("$what not found")

/** Well-formed input the book's rules refuse (422 `validation`, one entry per field). */
class BookRejectedException(
    val problems: List<FieldProblem>,
) : RuntimeException("book request rejected: ${problems.joinToString { "${it.field}:${it.code}" }}")

/**
 * Problems of the book endpoints, the annotations' (E04, `book.annotate`) among them. The meeting module's own (a meeting not
 * found) are its advice's.
 */
@RestControllerAdvice(basePackages = ["com.memo.book.api", "com.memo.book.annotate"])
@Order(Ordered.HIGHEST_PRECEDENCE)
class BookProblems {
    @ExceptionHandler(BookNotFoundException::class)
    fun notFound(ex: BookNotFoundException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.message ?: "Not found"))

    @ExceptionHandler(BookRejectedException::class)
    fun rejected(ex: BookRejectedException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT).body(
            ProblemTypes.validation(ex.problems).apply { status = HttpStatus.UNPROCESSABLE_CONTENT.value() },
        )
}
