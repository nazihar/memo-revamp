package com.memo.book.api

import com.memo.common.authz.ForbiddenException
import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpHeaders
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

    /** Too many searches at once (E10 C9, L9): the person's, 429; the node's, 503 with `Retry-After`. Both `BUSY`. */
    @ExceptionHandler(BookSearchBusyException::class)
    fun busy(ex: BookSearchBusyException): ResponseEntity<ProblemDetail> {
        val status = if (ex.node) HttpStatus.SERVICE_UNAVAILABLE else HttpStatus.TOO_MANY_REQUESTS
        val detail = if (ex.node) "Search is busy on this server. Try again shortly." else "Wait for your other searches to finish."
        return ResponseEntity
            .status(status)
            .header(HttpHeaders.RETRY_AFTER, (if (ex.node) SearchSlots.RETRY_AFTER_SECONDS else 1L).toString())
            .body(ProblemDetail.forStatusAndDetail(status, detail).apply { setProperty("reason", SearchSlots.BUSY) })
    }

    @ExceptionHandler(BookRejectedException::class)
    fun rejected(ex: BookRejectedException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT).body(
            ProblemTypes.validation(ex.problems).apply { status = HttpStatus.UNPROCESSABLE_CONTENT.value() },
        )
}

/**
 * A download that records something (one's own copy, one's copy with notes) refuses a request from another site, or typed
 * into the address bar (PR #409 security review L4, as the live stream does): `Sec-Fetch-Site` absent (an older browser,
 * a script) or `same-origin` passes; anything else is 403 `CROSS_SITE`, before anything is recorded or claimed.
 */
object SameOrigin {
    const val HEADER = "Sec-Fetch-Site"
    const val CROSS_SITE = "CROSS_SITE"

    fun require(site: String?) {
        if (site != null && !site.equals("same-origin", ignoreCase = true)) {
            throw ForbiddenException(null, CROSS_SITE, "Download it from this site's own page.")
        }
    }
}
