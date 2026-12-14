package com.memo.common.web

import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import tools.jackson.core.JacksonException

/**
 * A list query's body Jackson cannot read (an unknown sort or due value, a type that is not an id): 422 naming the field,
 * as the other invalid fields are. The value is never echoed: it may be someone's words.
 */
fun unreadableBody(ex: HttpMessageNotReadableException): ResponseEntity<ProblemDetail> {
    val path =
        (ex.cause as? JacksonException)
            ?.path
            .orEmpty()
            .joinToString("") { if (it.propertyName != null) ".${it.propertyName}" else "[${it.index}]" }
            .removePrefix(".")
            .ifEmpty { "body" }
    return ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT).body(
        ProblemTypes.validation(listOf(FieldProblem(path, "INVALID", "This value is not allowed here."))).apply {
            status = HttpStatus.UNPROCESSABLE_CONTENT.value()
        },
    )
}
