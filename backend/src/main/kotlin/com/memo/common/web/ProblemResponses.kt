package com.memo.common.web

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ProblemDetail
import org.springframework.security.access.AccessDeniedException
import org.springframework.security.core.AuthenticationException
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.AuthenticationEntryPoint
import org.springframework.security.web.access.AccessDeniedHandler
import org.springframework.security.web.csrf.CsrfException
import tools.jackson.databind.json.JsonMapper
import java.net.URI

/** Writes RFC 9457 Problem Details from the security filter chain (outside Spring MVC's exception handling). */
internal fun HttpServletResponse.writeProblem(
    jsonMapper: JsonMapper,
    status: HttpStatus,
    detail: String,
    instance: String,
    type: URI? = null,
    title: String? = null,
    properties: Map<String, Any> = emptyMap(),
) {
    val problem =
        ProblemDetail.forStatusAndDetail(status, detail).apply {
            this.instance = URI.create(instance)
            if (type != null) this.type = type
            if (title != null) this.title = title
            properties.forEach { (name, value) -> setProperty(name, value) }
        }
    this.status = status.value()
    contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
    jsonMapper.writeValue(outputStream, problem)
}

/**
 * The names of the session cookies (ADR-0023, ADR-0031): [tenant] on an organisation's host, [operator] on the operator
 * console's. The identity module, which owns the cookies, provides the bean, so this module does not depend on it.
 */
data class SessionCookieNames(
    val tenant: String,
    val operator: String,
)

/**
 * The 401 of the security chains. A request that carried the chain's [sessionCookie] but has no session behind it
 * (timed out, signed out elsewhere, ended from My security or by an administrator, a suspended organisation's) gets
 * `session-ended` with `reason SESSION_ENDED`, so the web can say "You were signed out" (NOTES 9). The cookie's value is
 * never looked at: an expired, revoked or made-up id gets the same answer, so the answer tells nothing about which
 * sessions exist. Without the cookie it is the plain 401.
 */
class ProblemAuthenticationEntryPoint(
    private val jsonMapper: JsonMapper,
    private val sessionCookie: String? = null,
) : AuthenticationEntryPoint {
    override fun commence(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authException: AuthenticationException,
    ) = if (sessionCookie != null && request.cookies.orEmpty().any { it.name == sessionCookie && it.value.isNotBlank() }) {
        response.writeProblem(
            jsonMapper,
            HttpStatus.UNAUTHORIZED,
            SESSION_ENDED_TITLE,
            request.requestURI,
            ProblemTypes.SESSION_ENDED,
            title = SESSION_ENDED_TITLE,
            properties = mapOf("reason" to ProblemTypes.SESSION_ENDED_REASON),
        )
    } else {
        response.writeProblem(jsonMapper, HttpStatus.UNAUTHORIZED, "Authentication is required.", request.requestURI)
    }

    private companion object {
        const val SESSION_ENDED_TITLE = "Your session ended."
    }
}

class ProblemAccessDeniedHandler(
    private val jsonMapper: JsonMapper,
) : AccessDeniedHandler {
    override fun handle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        accessDeniedException: AccessDeniedException,
    ) {
        val principal = SecurityContextHolder.getContext().authentication?.principal
        val partial =
            (principal as? AuthenticatedUser)?.sessionComplete == false || (principal as? AuthenticatedOperator)?.sessionComplete == false
        if (partial && accessDeniedException !is CsrfException) {
            // Password accepted, TOTP (or enrolment) outstanding: the client continues the sign-in, it is not forbidden.
            response.writeProblem(
                jsonMapper,
                HttpStatus.UNAUTHORIZED,
                "A second sign-in step is required.",
                request.requestURI,
                ProblemTypes.MFA_REQUIRED,
            )
        } else {
            response.writeProblem(jsonMapper, HttpStatus.FORBIDDEN, "Access is denied.", request.requestURI)
        }
    }
}
