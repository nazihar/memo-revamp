package com.memo.identity.app

import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.ClientAuthenticationMethod
import org.springframework.security.oauth2.core.OAuth2AccessToken
import org.springframework.security.oauth2.core.OAuth2AuthenticationException
import org.springframework.security.oauth2.core.OAuth2ErrorCodes
import org.springframework.security.oauth2.core.OAuth2RefreshToken
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import org.springframework.security.oauth2.core.endpoint.OAuth2ParameterNames
import org.springframework.security.oauth2.core.endpoint.PkceParameterNames
import org.springframework.security.oauth2.server.authorization.OAuth2Authorization
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationCode
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient
import org.springframework.security.oauth2.server.authorization.settings.ClientSettings
import org.springframework.security.oauth2.server.authorization.settings.OAuth2TokenFormat
import org.springframework.security.oauth2.server.authorization.settings.TokenSettings
import java.security.Principal
import java.time.Instant
import java.util.UUID

/** The one client there is: the memo apps, public (no secret), known by the device key instead. */
internal fun appClient(properties: AppProperties): RegisteredClient =
    RegisteredClient
        .withId(AppProperties.CLIENT_ID)
        .clientId(AppProperties.CLIENT_ID)
        .clientAuthenticationMethod(ClientAuthenticationMethod.NONE)
        .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
        .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
        .redirectUri(properties.redirectUri)
        .scope(AppProperties.SCOPE)
        .clientSettings(ClientSettings.builder().requireProofKey(true).build())
        .tokenSettings(
            TokenSettings
                .builder()
                .accessTokenFormat(OAuth2TokenFormat.REFERENCE)
                .accessTokenTimeToLive(AppProperties.ACCESS_LIFETIME)
                .refreshTokenTimeToLive(AppProperties.REFRESH_LIFETIME)
                .reuseRefreshTokens(false)
                .build(),
        ).build()

/**
 * Gives Spring's token address what it needs from our tables, and stores what it issues (ADR-0089). It only ever sees
 * live codes and refresh tokens; everything else is "not found", which it answers with `invalid_grant`.
 */
class AppAuthorizations(
    private val client: RegisteredClient,
    private val properties: AppProperties,
    private val connections: AppConnections,
    private val transactions: TenantTransactions,
) : OAuth2AuthorizationService {
    override fun findByToken(
        token: String,
        tokenType: OAuth2TokenType?,
    ): OAuth2Authorization? =
        transactions.inTenant(TenantContext.current()) {
            when (tokenType?.value) {
                OAuth2ParameterNames.CODE -> pending(token)
                OAuth2ParameterNames.REFRESH_TOKEN -> renewable(token)
                else -> null
            }
        }

    override fun save(authorization: OAuth2Authorization) {
        val access = authorization.accessToken?.token
        val refresh = authorization.refreshToken?.token
        check(access != null && refresh != null) { "only issued tokens are saved" }
        val issued = IssuedTokens(access.tokenValue, access.expiresAt!!, refresh.tokenValue, refresh.expiresAt!!)
        val id = UUID.fromString(authorization.id)
        val saved =
            transactions.inTenant(TenantContext.current()) {
                if (authorization.getAttribute<Boolean>(CONNECTED) ==
                    true
                ) {
                    connections.renew(id, issued)
                } else {
                    connections.connect(id, issued)
                }
            }
        if (!saved) throw OAuth2AuthenticationException(OAuth2ErrorCodes.INVALID_GRANT)
    }

    /** Ending a sign-in is the app's own call (`DELETE /app/device`), not the library's. */
    override fun remove(authorization: OAuth2Authorization): Unit = throw UnsupportedOperationException("not used")

    override fun findById(id: String): OAuth2Authorization? = throw UnsupportedOperationException("not used")

    private fun pending(code: String): OAuth2Authorization? =
        connections.pending(code)?.let { row ->
            val request =
                OAuth2AuthorizationRequest
                    .authorizationCode()
                    .authorizationUri(AppProperties.AUTHORIZATION_PATH)
                    .clientId(AppProperties.CLIENT_ID)
                    .redirectUri(properties.redirectUri)
                    .scope(AppProperties.SCOPE)
                    .additionalParameters(
                        mapOf(PkceParameterNames.CODE_CHALLENGE to row.codeChallenge, PkceParameterNames.CODE_CHALLENGE_METHOD to "S256"),
                    ).build()
            authorization(row.id, row.userId, row.keyThumbprint, connected = false)
                .attribute(OAuth2AuthorizationRequest::class.java.name, request)
                .token(OAuth2AuthorizationCode(code, row.createdAt.toInstant(), row.expiresAt.toInstant()))
                .build()
        }

    private fun renewable(refresh: String): OAuth2Authorization? =
        connections.renewable(refresh)?.let { device ->
            // The library compares the proof's key with the access token's: the device's key stands in for it.
            val key = mapOf<String, Any>("cnf" to mapOf("jkt" to device.keyThumbprint))
            val access = OAuth2AccessToken(OAuth2AccessToken.TokenType.DPOP, "unused", Instant.EPOCH, Instant.EPOCH.plusSeconds(1))
            authorization(device.id, device.userId, device.keyThumbprint, connected = true)
                .token(access) { it[OAuth2Authorization.Token.CLAIMS_METADATA_NAME] = key }
                .refreshToken(OAuth2RefreshToken(refresh, null))
                .build()
        }

    private fun authorization(
        id: UUID,
        user: UUID,
        keyThumbprint: String,
        connected: Boolean,
    ) = OAuth2Authorization
        .withRegisteredClient(client)
        .id(id.toString())
        .principalName(user.toString())
        .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
        .authorizedScopes(setOf(AppProperties.SCOPE))
        .attribute(Principal::class.java.name, UsernamePasswordAuthenticationToken.authenticated(user.toString(), null, emptyList()))
        .attribute(KEY_THUMBPRINT, keyThumbprint)
        .attribute(CONNECTED, connected)

    companion object {
        /** The key this authorization belongs to; [AppTokenGenerator] refuses any other. */
        const val KEY_THUMBPRINT = "memo.app.key"
        private const val CONNECTED = "memo.app.connected"
    }
}
