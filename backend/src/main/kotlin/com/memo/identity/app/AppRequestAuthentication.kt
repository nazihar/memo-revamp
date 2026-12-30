package com.memo.identity.app

import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.AppTokenAuthenticator
import com.memo.identity.session.MemoAuthentication
import com.memo.identity.session.SessionPrincipal
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.core.ClaimAccessor
import org.springframework.security.oauth2.core.OAuth2Token
import org.springframework.security.oauth2.jwt.DPoPProofContext
import org.springframework.security.oauth2.jwt.DPoPProofJwtDecoderFactory
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Signs a phone's request in (ADR-0089): the access token names a connected device of the host's tenant, and the proof
 * is fresh, for this method, address and token, and signed with the device's key. The request then carries the same
 * principal as a session, so every permission, step-up and audit rule applies as on the web.
 */
@Component
class AppRequestAuthentication(
    private val transactions: TenantTransactions,
    private val devices: AppDevices,
    private val tokens: AppTokens,
    private val clock: Clock,
) : AppTokenAuthenticator {
    private val log = LoggerFactory.getLogger(javaClass)
    private val proofs = DPoPProofJwtDecoderFactory()

    override fun authenticate(
        token: String,
        proof: String,
        request: HttpServletRequest,
    ): Authentication? {
        val tenant = TenantContext.currentOrNull()
        val known =
            tenant?.let { transactions.readInTenant(it) { find(token) } }?.takeIf { (device, _) ->
                proven(device, token, proof, request)
            }
        if (tenant == null || known == null) return null
        val (device, expiresAt) = known
        if (Duration.between(device.lastUsedAt, clock.instant()) > USED_EVERY) transactions.inTenant(tenant) { devices.used(device.id) }
        return MemoAuthentication(
            SessionPrincipal(
                tenantId = tenant.value,
                userId = device.userId,
                mfaRequired = device.mfaRequired,
                factors = device.factors,
                authenticatedAt = device.connectedAt,
                expiresAt = expiresAt,
                deviceId = device.id,
            ),
        )
    }

    /** The connected device [token] belongs to, and when the token ends. */
    private fun find(token: String): Pair<AppDevice, Instant>? {
        val found = tokens.find(token, AppTokenKind.ACCESS)
        return found?.let { devices.find(it.deviceId) }?.let { it to found.expiresAt }
    }

    private fun proven(
        device: AppDevice,
        token: String,
        proof: String,
        request: HttpServletRequest,
    ): Boolean =
        try {
            val context =
                DPoPProofContext
                    .withDPoPProof(proof)
                    .accessToken(BoundToken(token, device.keyThumbprint))
                    .method(request.method)
                    .targetUri(request.requestURL.toString())
                    .build()
            val verified: Jwt = proofs.createDecoder(context).decode(proof)
            thumbprintOf(verified) == device.keyThumbprint
        } catch (e: JwtException) {
            log.debug("app proof refused: {}", e.message)
            false
        } catch (e: IllegalArgumentException) {
            log.debug("app proof unreadable: {}", e.message)
            false
        }

    /** The access token as the library's proof check reads it: its value and the key it belongs to. */
    private class BoundToken(
        private val value: String,
        keyThumbprint: String,
    ) : OAuth2Token,
        ClaimAccessor {
        private val bound = mapOf<String, Any>("cnf" to mapOf("jkt" to keyThumbprint))

        override fun getTokenValue(): String = value

        override fun getClaims(): Map<String, Any> = bound
    }

    private companion object {
        /** "Last used" is kept to the minute, so reading a memo does not write a row per request. */
        val USED_EVERY: Duration = Duration.ofMinutes(1)
    }
}
