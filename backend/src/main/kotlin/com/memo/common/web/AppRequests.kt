package com.memo.common.web

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.security.core.Authentication
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import org.springframework.security.web.util.matcher.OrRequestMatcher
import org.springframework.security.web.util.matcher.RequestMatcher
import org.springframework.web.filter.OncePerRequestFilter
import tools.jackson.databind.json.JsonMapper

/** Checks an app's token and its proof (ADR-0089). The identity module, which owns the tokens, provides the bean. */
fun interface AppTokenAuthenticator {
    /** Who the request comes from; null when the token or the proof is refused, whatever the reason. */
    fun authenticate(
        token: String,
        proof: String,
        request: HttpServletRequest,
    ): Authentication?
}

/**
 * What an app token opens (ADR-0089): memos and what they need. By list, so an endpoint added later is closed to apps
 * until somebody opens it here. Account security, connecting another phone and administration stay on the web.
 */
object AppReach {
    private val EVERYTHING =
        listOf(
            "/api/v1/app/server",
            "/api/v1/app/device/**",
            "/api/v1/app/challenges",
            "/api/v1/app/step-up",
            "/api/v1/auth/step-up",
            "/api/v1/me/notifications/**",
            "/api/v1/me/notification-preferences",
            "/api/v1/memos/**",
            "/api/v1/tasks/**",
            "/api/v1/inbox/**",
            "/api/v1/saved-searches/**",
        )
    private val READING =
        listOf(
            "/api/v1/me",
            "/api/v1/me/access",
            "/api/v1/me/signature/**",
            "/api/v1/memo-types/**",
            "/api/v1/files/**",
            "/api/v1/search/**",
            "/api/v1/directory/**",
            "/api/v1/branding/**",
            "/api/v1/terms",
            "/api/v1/live",
        )

    private val matcher: RequestMatcher =
        PathPatternRequestMatcher.withDefaults().let { paths ->
            OrRequestMatcher(
                EVERYTHING.map { paths.matcher(it) } +
                    READING.flatMap { path -> listOf(HttpMethod.GET, HttpMethod.HEAD).map { paths.matcher(it, path) } },
            )
        }

    fun allows(request: HttpServletRequest): Boolean = matcher.matches(request)
}

/**
 * Signs an app's request in from `Authorization: DPoP <token>` and its `DPoP` proof (ADR-0089). A request with that
 * header is an app's and nothing else: it never falls back to the session, and one that also carries the session
 * cookie is refused. That is what lets the chain skip the CSRF check for it ([isAppRequest]): a page on another site
 * cannot send the header without a CORS permission we never give.
 *
 * The proof works once, so a response that continues on an async dispatch keeps the first answer.
 */
class AppTokenFilter(
    private val authenticator: AppTokenAuthenticator,
    private val jsonMapper: JsonMapper,
    private val sessionCookie: String,
) : OncePerRequestFilter() {
    override fun shouldNotFilterAsyncDispatch(): Boolean = false

    override fun shouldNotFilter(request: HttpServletRequest): Boolean = !isAppRequest(request)

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val authentication = request.getAttribute(AUTHENTICATED) as? Authentication ?: authenticate(request)
        when {
            authentication == null -> {
                response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "DPoP error=\"invalid_token\", algs=\"ES256\"")
                refuse(request, response, HttpStatus.UNAUTHORIZED, ProblemTypes.APP_TOKEN_INVALID, "This sign-in is no longer valid.")
            }

            !AppReach.allows(request) -> {
                refuse(request, response, HttpStatus.FORBIDDEN, ProblemTypes.NOT_IN_APP, "Do this on the web.")
            }

            else -> {
                request.setAttribute(AUTHENTICATED, authentication)
                SecurityContextHolder.setContext(SecurityContextImpl(authentication))
                chain.doFilter(request, response)
            }
        }
    }

    private fun authenticate(request: HttpServletRequest): Authentication? {
        val token =
            request
                .getHeaders(HttpHeaders.AUTHORIZATION)
                .toList()
                .singleOrNull()
                ?.substring(SCHEME.length)
                ?.trim()
        val proof = request.getHeaders(PROOF_HEADER).toList().singleOrNull()
        val alsoSession = request.cookies.orEmpty().any { it.name == sessionCookie }
        val usable = !alsoSession && token != null && token.length in 1..MAX_TOKEN && proof != null && proof.length <= MAX_PROOF
        return if (usable) authenticator.authenticate(token, proof, request) else null
    }

    private fun refuse(
        request: HttpServletRequest,
        response: HttpServletResponse,
        status: HttpStatus,
        type: java.net.URI,
        detail: String,
    ) = response.writeProblem(jsonMapper, status, detail, request.requestURI, type)

    companion object {
        const val PROOF_HEADER = "DPoP"
        private const val SCHEME = "DPoP "
        private const val MAX_TOKEN = 200
        private const val MAX_PROOF = 4096
        private val AUTHENTICATED = "${AppTokenFilter::class.java.name}.authenticated"

        /** Whether [request] says it comes from an app. Any of several `Authorization` headers counts. */
        fun isAppRequest(request: HttpServletRequest): Boolean =
            request.getHeaders(HttpHeaders.AUTHORIZATION).toList().any { it.startsWith(SCHEME, ignoreCase = true) }
    }
}
