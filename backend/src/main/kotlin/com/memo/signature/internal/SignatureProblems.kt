package com.memo.signature.internal

import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/** Problems of the signature endpoints: an unknown (or another tenant's) anchor is 404. */
@RestControllerAdvice(basePackageClasses = [SignatureProblems::class])
@Order(Ordered.HIGHEST_PRECEDENCE)
internal class SignatureProblems {
    @ExceptionHandler(AnchorNotFoundException::class)
    fun notFound(): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "Certificate not found"))
}
