package com.memo.identity

import com.memo.common.events.TenantScopedEvent
import com.memo.identity.session.SessionPrincipal
import com.memo.jooq.tables.references.IDENTITY_HTTP_SESSION
import jakarta.servlet.http.HttpServletRequest
import org.jooq.DSLContext
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.stereotype.Component
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID

/**
 * A user's session ended (ADR-0079, design E07 §2): signed out; ended from My security or by an administrator; ended by a
 * password change or reset, a deactivation, an MFA reset or a privilege that needs MFA; a new sign-in in the same browser;
 * or the organisation suspended. Published where the session is deleted (inside a transaction, heard when it commits).
 * Ids only: [sessionKey] names the session without being it ([SessionKeys.of]).
 */
data class SessionEnded(
    override val tenantId: UUID,
    val sessionKey: UUID,
) : TenantScopedEvent

/** The current request's session as another module may hold it: its [key] ([SessionKeys.of]) and its absolute end. */
data class SessionRef(
    val key: UUID,
    val expiresAt: Instant,
)

/**
 * Names sessions for modules that must notice when one ends (the live streams, ADR-0079) without ever holding a session id,
 * which is the cookie's value. The key comes from Spring Session's primary id, which stays when the session id changes (a
 * second factor, a step-up), so a stream opened before a step-up still closes when that session ends.
 */
@Component
class SessionKeys(
    private val dsl: DSLContext,
) {
    /** The signed-in session behind [request]; null when there is none, or it ended meanwhile. One indexed read. */
    fun current(request: HttpServletRequest): SessionRef? {
        val principal = SecurityContextHolder.getContext().authentication?.principal as? SessionPrincipal
        // A connected phone's stream ends with the device, or with the access token it was opened with (ADR-0089).
        val device = principal?.deviceId
        return if (device != null) SessionRef(device, principal.expiresAt) else ofSession(request, principal)
    }

    private fun ofSession(
        request: HttpServletRequest,
        principal: SessionPrincipal?,
    ): SessionRef? {
        val id = request.getSession(false)?.id
        if (principal == null || id == null) return null
        return dsl
            .select(IDENTITY_HTTP_SESSION.PRIMARY_ID)
            .from(IDENTITY_HTTP_SESSION)
            .where(IDENTITY_HTTP_SESSION.SESSION_ID.eq(id))
            .fetchOne(IDENTITY_HTTP_SESSION.PRIMARY_ID)
            ?.let { SessionRef(of(it), principal.expiresAt) }
    }

    companion object {
        private const val SHA_256 = "SHA-256"

        /**
         * A session's key: the first 128 bits of the SHA-256 of its primary id, written as a UUID so it travels in a
         * `NOTIFY` payload like any other id. It cannot be turned back into the primary id, and that id is not the cookie.
         */
        fun of(primaryId: String): UUID {
            val digest = ByteBuffer.wrap(MessageDigest.getInstance(SHA_256).digest(primaryId.toByteArray(Charsets.UTF_8)))
            return UUID(digest.long, digest.long)
        }
    }
}
