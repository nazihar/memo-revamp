package com.memo.identity.session

import com.memo.identity.SessionEnded
import com.memo.identity.SessionKeys
import com.memo.jooq.tables.references.IDENTITY_HTTP_SESSION
import jakarta.servlet.http.HttpServletRequest
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * A stored session: [primaryId] stays for its whole life; [sessionId] (the cookie) moves on each step-up, and
 * [retiredIds] are the ids it has left.
 */
data class StoredSession(
    val primaryId: String,
    val sessionId: String,
    val principalName: String?,
    val retiredIds: List<String> = emptyList(),
) {
    /** Every id the session has had, the current one first. */
    val ids: List<String> get() = listOf(sessionId) + retiredIds
}

/**
 * Ends sessions and tells the rest of the application which users' sessions ended ([SessionEnded], ADR-0079): the live
 * streams of a session close on every node. A session is found by its id, or by an id it has left (identity/V6's
 * `retired_ids`: a step-up moved it on meanwhile), and deleted by its **primary id**, which a step-up never changes
 * (E10 C27): deleting by the id read before a step-up would delete nothing, and the session would live on under its
 * new id. Its key names it by its primary id too, and is published once it is gone. Operator sessions are not told: no
 * live stream opens on the operator console's host.
 */
@Component
class SessionEndings(
    private val dsl: DSLContext,
    private val events: ApplicationEventPublisher,
) {
    /** The stored sessions now or once known by one of [sessionIds]: by the id first, then by the ids they have left. */
    fun find(sessionIds: Collection<String>): List<StoredSession> {
        val s = IDENTITY_HTTP_SESSION
        val byId = if (sessionIds.isEmpty()) emptyList() else select(s.SESSION_ID.`in`(sessionIds))
        val left = sessionIds - byId.map { it.sessionId }.toSet()
        // Only when a step-up moved a session on since its id was read: no index, and the table holds live sessions only.
        val moved =
            if (left.isEmpty()) {
                emptyList()
            } else {
                select(DSL.condition("{0} && {1}::text[]", s.RETIRED_IDS, DSL.array(*left.toTypedArray())))
            }
        return (byId + moved).distinctBy { it.primaryId }
    }

    /** Every stored session of [principalName] (`<tenantId>:<userId>`, Spring Session's principal index). */
    fun ofPrincipal(principalName: String): List<StoredSession> = select(IDENTITY_HTTP_SESSION.PRINCIPAL_NAME.eq(principalName))

    /** Deletes [sessions] by their primary ids, then tells which ended. */
    fun end(sessions: Collection<StoredSession>) {
        if (sessions.isEmpty()) return
        dsl.deleteFrom(IDENTITY_HTTP_SESSION).where(IDENTITY_HTTP_SESSION.PRIMARY_ID.`in`(sessions.map { it.primaryId })).execute()
        publish(events(sessions))
    }

    /**
     * Ends the request's session ([HttpServletRequest.getSession] invalidated, so this request does not save it back) and
     * tells; by its primary id too, should a step-up on another request have moved it on meanwhile.
     */
    fun invalidate(request: HttpServletRequest) {
        val session = request.getSession(false) ?: return
        val stored = find(listOf(session.id))
        session.invalidate()
        end(stored)
    }

    fun publish(ended: Collection<SessionEnded>) = ended.forEach(events::publishEvent)

    private fun select(condition: Condition): List<StoredSession> {
        val s = IDENTITY_HTTP_SESSION
        return dsl
            .select(s.PRIMARY_ID, s.SESSION_ID, s.PRINCIPAL_NAME, s.RETIRED_IDS)
            .from(s)
            .where(condition)
            .fetch { StoredSession(it.value1()!!, it.value2()!!, it.value3(), it.value4().orEmpty().filterNotNull()) }
    }

    private fun events(sessions: Collection<StoredSession>): List<SessionEnded> =
        sessions.mapNotNull { ended(it.primaryId, it.principalName) }

    companion object {
        /** The event for a session with [primaryId] of [principalName] `<tenantId>:<userId>`; null for anyone else's. */
        fun ended(
            primaryId: String,
            principalName: String?,
        ): SessionEnded? {
            val tenant = principalName?.substringBefore(':', "")?.let { runCatching { UUID.fromString(it) }.getOrNull() }
            return tenant?.let { SessionEnded(it, SessionKeys.of(primaryId)) }
        }
    }
}
