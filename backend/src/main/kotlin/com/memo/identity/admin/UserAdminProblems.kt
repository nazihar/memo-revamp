package com.memo.identity.admin

import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import com.memo.identity.DuplicateEmailException
import com.memo.identity.LifecycleRefusedException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/** What user administration refuses, as 409 problems with a stable reason or field code. */
@RestControllerAdvice(basePackageClasses = [UserAdminProblems::class])
@Order(Ordered.HIGHEST_PRECEDENCE)
class UserAdminProblems {
    @ExceptionHandler(LifecycleRefusedException::class)
    fun refused(ex: LifecycleRefusedException): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.CONFLICT).body(
            ProblemTypes
                .of(
                    HttpStatus.CONFLICT,
                    ProblemTypes.CONFLICT,
                    ex.message ?: "Not possible.",
                ).apply { setProperty("reason", ex.reason) },
        )

    @ExceptionHandler(DuplicateEmailException::class)
    fun duplicate(): ResponseEntity<ProblemDetail> =
        ResponseEntity
            .status(HttpStatus.CONFLICT)
            .body(
                ProblemTypes.validation(listOf(FieldProblem("email", "TAKEN", "An account with this email already exists."))).apply {
                    status =
                        HttpStatus.CONFLICT.value()
                },
            )
}
