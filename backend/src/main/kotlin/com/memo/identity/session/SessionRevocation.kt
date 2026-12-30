package com.memo.identity.session

import com.memo.common.tenant.TenantId
import com.memo.identity.app.AppDeviceEndings
import com.memo.identity.app.AppEnding
import org.springframework.beans.factory.ObjectProvider
import org.springframework.session.FindByIndexNameSessionRepository
import org.springframework.session.Session
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.time.Instant
import java.util.Base64
import java.util.UUID

/** One of a user's sessions as the user sees it: a handle, never the session id (which is the cookie value). */
data class UserSession(
    val handle: String,
    val client: SessionClient?,
    val lastAccessedAt: Instant,
)

/**
 * Lists and revokes a user's sessions through Spring Session's principal index (ADR-0023). Sessions exist only in the
 * web application, so the repository is optional (migrate mode has none). A revoked session's live streams close on every
 * node ([SessionEndings], ADR-0079).
 */
@Component
class SessionRevocation(
    private val repository: ObjectProvider<FindByIndexNameSessionRepository<out Session>>,
    private val store: SessionStore,
    private val endings: SessionEndings,
    private val phones: AppDeviceEndings,
) {
    fun list(indexName: String): List<UserSession> =
        sessions(indexName).map { (id, session) ->
            UserSession(handle(id), store.client(session.getAttribute(SessionStore.CLIENT)), session.lastAccessedTime)
        }

    /**
     * Signs the user out everywhere: their connected phones ([AppDeviceEndings], ADR-0089) and every session except
     * [keepSessionId] (the current one, when the user acts on their own account).
     * Read and deleted by primary id ([SessionEndings]), so a session a step-up moves on meanwhile is revoked all the same.
     */
    fun revokeAll(
        indexName: String,
        keepSessionId: String? = null,
    ): Int {
        val kept =
            keepSessionId
                ?.let { endings.find(listOf(it)) }
                .orEmpty()
                .map { it.primaryId }
                .toSet()
        val revoked = endings.ofPrincipal(indexName).filter { it.primaryId !in kept }
        endings.end(revoked)
        val (tenant, user) = indexName.split(':').map(UUID::fromString)
        phones.endAll(TenantId(tenant), user, AppEnding.SIGNED_OUT_EVERYWHERE)
        return revoked.size
    }

    /**
     * Revokes the user's session with [handle]; false when the user has no such session. The handle may be of an id the
     * session has left since the list was read (a step-up): it is the same session.
     */
    fun revoke(
        indexName: String,
        handle: String,
    ): Boolean {
        val session = endings.ofPrincipal(indexName).firstOrNull { s -> s.ids.any { handle(it) == handle } }
        session?.let { endings.end(listOf(it)) }
        return session != null
    }

    private fun sessions(indexName: String): Map<String, Session> = repository.ifAvailable?.findByPrincipalName(indexName).orEmpty()

    companion object {
        private const val HANDLE_BYTES = 16

        /** A stable, non-reversible handle of a session id. */
        fun handle(sessionId: String): String =
            Base64
                .getUrlEncoder()
                .withoutPadding()
                .encodeToString(MessageDigest.getInstance("SHA-256").digest(sessionId.toByteArray(Charsets.UTF_8)).copyOf(HANDLE_BYTES))
    }
}
