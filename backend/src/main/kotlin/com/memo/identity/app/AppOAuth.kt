package com.memo.identity.app

import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimitedException
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.AppTokenFilter
import com.memo.common.web.ProblemTypes
import com.memo.common.web.SecurityConfig
import com.nimbusds.jose.jwk.JWK
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.annotation.Order
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ProblemDetail
import org.springframework.security.authentication.AuthenticationProvider
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.ClientAuthenticationMethod
import org.springframework.security.oauth2.core.OAuth2AuthenticationException
import org.springframework.security.oauth2.core.OAuth2ErrorCodes
import org.springframework.security.oauth2.core.OAuth2RefreshToken
import org.springframework.security.oauth2.core.OAuth2Token
import org.springframework.security.oauth2.core.endpoint.OAuth2ParameterNames
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2ClientAuthenticationToken
import org.springframework.security.oauth2.server.authorization.client.InMemoryRegisteredClientRepository
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings
import org.springframework.security.oauth2.server.authorization.token.OAuth2AccessTokenGenerator
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenContext
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenGenerator
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.authentication.AuthenticationConverter
import org.springframework.security.web.authentication.preauth.AbstractPreAuthenticatedProcessingFilter
import org.springframework.web.filter.OncePerRequestFilter
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.Duration

/**
 * The apps' token address (ADR-0089): Spring's authorization server, reduced to exchanging a code and renewing. The
 * chain matches that one path, so none of the library's other addresses exist; no cookie counts there, and the library
 * itself leaves its token address out of the CSRF check. Asking the person is our own page and
 * endpoint ([AppConnectController]).
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class AppOAuthConfig {
    @Bean
    @Order(SecurityConfig.APP_TOKEN_CHAIN_ORDER)
    @Suppress("LongParameterList") // one bean's collaborators, used here only
    fun appTokenSecurity(
        http: HttpSecurity,
        properties: AppProperties,
        connections: AppConnections,
        transactions: TenantTransactions,
        limiter: RateLimiter,
        jsonMapper: JsonMapper,
        clock: Clock,
    ): SecurityFilterChain {
        val client = appClient(properties)
        http
            .securityMatcher(AppProperties.TOKEN_PATH)
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .addFilterBefore(AppTokenAddressFilter(limiter, jsonMapper), AbstractPreAuthenticatedProcessingFilter::class.java)
            .oauth2AuthorizationServer { server ->
                server
                    .registeredClientRepository(InMemoryRegisteredClientRepository(client))
                    .authorizationService(AppAuthorizations(client, properties, connections, transactions))
                    .authorizationServerSettings(AuthorizationServerSettings.builder().tokenEndpoint(AppProperties.TOKEN_PATH).build())
                    .tokenGenerator(AppTokenGenerator(clock))
                    .clientAuthentication {
                        it.authenticationConverter(RenewalClientConverter)
                        it.authenticationProvider(RenewalClientProvider(client))
                    }
                // The exchange runs behind this check: only for the client the filters before it recognised.
            }.authorizeHttpRequests { it.anyRequest().authenticated() }
        return http.build()
    }
}

/** Only a form post with exactly one proof goes on to the library, within the limit per address. */
private class AppTokenAddressFilter(
    private val limiter: RateLimiter,
    private val jsonMapper: JsonMapper,
) : OncePerRequestFilter() {
    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val wait = waitFor(request)
        when {
            request.method != HttpMethod.POST.name() -> {
                response.status = HttpStatus.METHOD_NOT_ALLOWED.value()
            }

            wait != null -> {
                response.setHeader(HttpHeaders.RETRY_AFTER, wait.toSeconds().coerceAtLeast(1).toString())
                answer(response, HttpStatus.TOO_MANY_REQUESTS, MediaType.APPLICATION_PROBLEM_JSON_VALUE, tooMany())
            }

            request.getHeaders(AppTokenFilter.PROOF_HEADER).toList().size != 1 -> {
                val error = mapOf(OAuth2ParameterNames.ERROR to OAuth2ErrorCodes.INVALID_DPOP_PROOF)
                answer(response, HttpStatus.BAD_REQUEST, MediaType.APPLICATION_JSON_VALUE, error)
            }

            else -> {
                chain.doFilter(request, response)
            }
        }
    }

    /** How long this address has to wait; null when it may go on. */
    private fun waitFor(request: HttpServletRequest): Duration? =
        try {
            limiter.consume(RateLimit.APP_TOKEN_PER_IP, request.remoteAddr)
            null
        } catch (e: RateLimitedException) {
            e.retryAfter
        }

    private fun tooMany(): ProblemDetail =
        ProblemTypes.of(HttpStatus.TOO_MANY_REQUESTS, ProblemTypes.RATE_LIMITED, "Too many requests. Try again later.")

    private fun answer(
        response: HttpServletResponse,
        status: HttpStatus,
        type: String,
        body: Any,
    ) {
        response.status = status.value()
        response.contentType = type
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store")
        jsonMapper.writeValue(response.outputStream, body)
    }
}

/**
 * A renewal names its client but has no secret and no PKCE, so the library's own converter for public clients passes it
 * by. The credential is the refresh token with a proof from the device's key, checked where the token is exchanged.
 */
private object RenewalClientConverter : AuthenticationConverter {
    override fun convert(request: HttpServletRequest): Authentication? {
        val renewal =
            request.getParameterValues(OAuth2ParameterNames.GRANT_TYPE)?.singleOrNull() == AuthorizationGrantType.REFRESH_TOKEN.value
        if (!renewal) return null
        val client =
            request.getParameterValues(OAuth2ParameterNames.CLIENT_ID)?.singleOrNull()
                ?: throw OAuth2AuthenticationException(OAuth2ErrorCodes.INVALID_REQUEST)
        return OAuth2ClientAuthenticationToken(
            client,
            ClientAuthenticationMethod.NONE,
            null,
            mapOf(OAuth2ParameterNames.GRANT_TYPE to AuthorizationGrantType.REFRESH_TOKEN.value),
        )
    }
}

private class RenewalClientProvider(
    private val client: org.springframework.security.oauth2.server.authorization.client.RegisteredClient,
) : AuthenticationProvider {
    override fun authenticate(authentication: Authentication): Authentication? {
        val asked = authentication as OAuth2ClientAuthenticationToken
        val renewal = asked.additionalParameters[OAuth2ParameterNames.GRANT_TYPE] == AuthorizationGrantType.REFRESH_TOKEN.value
        if (asked.clientAuthenticationMethod != ClientAuthenticationMethod.NONE || !renewal) return null
        if (asked.principal != client.clientId) throw OAuth2AuthenticationException(OAuth2ErrorCodes.INVALID_CLIENT)
        return OAuth2ClientAuthenticationToken(client, ClientAuthenticationMethod.NONE, null)
    }

    override fun supports(authentication: Class<*>): Boolean = OAuth2ClientAuthenticationToken::class.java.isAssignableFrom(authentication)
}

/**
 * Opaque tokens, only for a proof signed with the key the code or the device belongs to. The library's own generator
 * never gives a public client a refresh token; ours may, because the token is worthless without that key.
 */
internal class AppTokenGenerator(
    private val clock: Clock,
) : OAuth2TokenGenerator<OAuth2Token> {
    private val access =
        OAuth2AccessTokenGenerator().apply {
            setClock(clock)
            setAccessTokenCustomizer { context ->
                context.claims.claim("cnf", mapOf("jkt" to context.authorization?.getAttribute<String>(AppAuthorizations.KEY_THUMBPRINT)))
            }
        }

    override fun generate(context: OAuth2TokenContext): OAuth2Token? {
        requireDeviceKey(context)
        return when (context.tokenType) {
            OAuth2TokenType.ACCESS_TOKEN -> {
                access.generate(context)
            }

            OAuth2TokenType.REFRESH_TOKEN -> {
                val now = clock.instant()
                OAuth2RefreshToken(AppSecrets.next(), now, now.plus(AppProperties.REFRESH_LIFETIME))
            }

            else -> {
                null
            }
        }
    }

    private fun requireDeviceKey(context: OAuth2TokenContext) {
        val proof = context.get<Jwt>(OAuth2TokenContext.DPOP_PROOF_KEY)
        val key = context.authorization?.getAttribute<String>(AppAuthorizations.KEY_THUMBPRINT)
        if (proof == null || key == null || thumbprintOf(proof) != key) {
            throw OAuth2AuthenticationException(OAuth2ErrorCodes.INVALID_DPOP_PROOF)
        }
    }
}

/** The RFC 7638 thumbprint of the P-256 key that signed [proof]; null for any other kind of key. */
internal fun thumbprintOf(proof: Jwt): String? {
    @Suppress("UNCHECKED_CAST")
    val jwk = proof.headers["jwk"] as? Map<String, Any>
    return if (proof.headers["alg"] != "ES256" || jwk == null) null else JWK.parse(jwk).computeThumbprint().toString()
}
