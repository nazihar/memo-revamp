package com.memo.signature.internal

import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/** Well-formed input the signature endpoints refuse (422 `validation`, one entry per field). */
class SignatureRejectedException(
    val problems: List<FieldProblem>,
) : RuntimeException("signature request rejected: ${problems.joinToString { "${it.field}:${it.code}" }}")

/**
 * Problems of the signature endpoints: an unknown (or another tenant's) anchor or request, or one the actor may not read, is
 * 404; refused input 422; an unreadable cursor 400.
 */
@RestControllerAdvice(basePackageClasses = [SignatureProblems::class])
@Order(Ordered.HIGHEST_PRECEDENCE)
internal class SignatureProblems {
    @ExceptionHandler(CertificateNotFoundException::class)
    fun notFound(): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "Certificate not found"))

    @ExceptionHandler(SignatureNotFoundException::class)
    fun requestNotFound(): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "Signatures not found"))

    @ExceptionHandler(SignatureRejectedException::class)
    fun rejected(ex: SignatureRejectedException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT).body(
            ProblemTypes.validation(ex.problems).apply { status = HttpStatus.UNPROCESSABLE_CONTENT.value() },
        )

    @ExceptionHandler(IllegalArgumentException::class)
    fun badRequest(ex: IllegalArgumentException): ResponseEntity<ProblemDetail> =
        ResponseEntity
            .status(HttpStatus.BAD_REQUEST)
            .body(ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.message ?: "Bad request"))
}
