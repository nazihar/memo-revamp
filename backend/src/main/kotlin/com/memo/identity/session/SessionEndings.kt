package com.memo.identity.session

import com.memo.identity.SessionEnded
import com.memo.identity.SessionKeys
import com.memo.jooq.tables.references.IDENTITY_HTTP_SESSION
import jakarta.servlet.http.HttpServletRequest
import org.jooq.DSLContext
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Tells the rest of the application which users' sessions ended ([SessionEnded], ADR-0079): the live streams of a session
 * close on every node. A session's key is read before the session is deleted (it names the session by its primary id) and
 * published once it is gone. Operator sessions are not told: no live stream opens on the operator console's host.
 */
@Component
class SessionEndings(
    private val dsl: DSLContext,
    private val events: ApplicationEventPublisher,
) {
    /** The tenant users' sessions among [sessionIds], as the events their deletion publishes. */
    fun of(sessionIds: Collection<String>): List<SessionEnded> {
        if (sessionIds.isEmpty()) return emptyList()
        val s = IDENTITY_HTTP_SESSION
        return dsl
            .select(s.PRIMARY_ID, s.PRINCIPAL_NAME)
            .from(s)
            .where(if (sessionIds.size == 1) s.SESSION_ID.eq(sessionIds.single()) else s.SESSION_ID.`in`(sessionIds))
            .fetch { ended(it.value1()!!, it.value2()) }
            .filterNotNull()
    }

    /** Ends the request's session ([HttpServletRequest.getSession] invalidated) and tells. */
    fun invalidate(request: HttpServletRequest) {
        val session = request.getSession(false) ?: return
        val ended = of(listOf(session.id))
        session.invalidate()
        publish(ended)
    }

    fun publish(ended: Collection<SessionEnded>) = ended.forEach(events::publishEvent)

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
