package com.memo.identity.session

import com.memo.testsupport.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.session.Session
import org.springframework.session.SessionRepository
import org.springframework.session.jdbc.JdbcIndexedSessionRepository
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * A step-up moves the session to a new id; a request that loaded the session before, and saves it after (a poll, a live
 * stream), must not move it back (SessionRotation; PR #409 CI: the board book's poll beside its step-up signed the
 * officer out). Spring Session's own update wrote the old id back, so the new cookie found no session.
 */
class SessionRotationIT : IntegrationTest() {
    @Autowired lateinit var jdbcSessions: JdbcIndexedSessionRepository

    // Its session class is package-private: the repository through the interface it implements.
    @Suppress("UNCHECKED_CAST")
    private val sessions get() = jdbcSessions as SessionRepository<Session>

    @Test
    fun `a request still on the old id leaves a stepped-up session on its new id`() {
        val id = aSession()
        val stale = checkNotNull(sessions.findById(id))
        val new = stepUp(id)
        touchAndSave(stale)
        assertThat(sessions.findById(new)).describedAs("the new id still finds the session").isNotNull()
        assertThat(sessions.findById(id)).describedAs("the old id stays retired").isNull()
    }

    @Test
    fun `two step-ups while an older request runs, and the requests after them`() {
        val first = aSession()
        val stale = checkNotNull(sessions.findById(first))
        val second = stepUp(first)
        val staleOnSecond = checkNotNull(sessions.findById(second))
        val third = stepUp(second)
        touchAndSave(staleOnSecond)
        touchAndSave(stale)
        assertThat(sessions.findById(third)).isNotNull()
        assertThat(listOf(first, second).map { sessions.findById(it) }).containsOnlyNulls()
        // Requests on the current id go on as before: their access moves the expiry on.
        val current = checkNotNull(sessions.findById(third))
        val later = Instant.now().plus(1, ChronoUnit.MINUTES)
        current.lastAccessedTime = later
        sessions.save(current)
        assertThat(checkNotNull(sessions.findById(third)).lastAccessedTime).isEqualTo(later.truncatedTo(ChronoUnit.MILLIS))
    }

    @Test
    fun `an older request never moves the last access back`() {
        val id = aSession()
        val older = checkNotNull(sessions.findById(id))
        older.lastAccessedTime = Instant.now().minus(1, ChronoUnit.MINUTES)
        val newer = checkNotNull(sessions.findById(id))
        val now = Instant.now().plus(1, ChronoUnit.SECONDS)
        newer.lastAccessedTime = now
        sessions.save(newer)
        sessions.save(older)
        assertThat(checkNotNull(sessions.findById(id)).lastAccessedTime).isEqualTo(now.truncatedTo(ChronoUnit.MILLIS))
    }

    private fun aSession(): String {
        val session = sessions.createSession()
        session.setAttribute(SessionStore.PRINCIPAL, "{}")
        sessions.save(session)
        return session.id
    }

    /** What SessionStore.upgrade does to the session, on a request of its own: a new id, the old one retired. */
    private fun stepUp(id: String): String {
        val session = checkNotNull(sessions.findById(id))
        val new = session.changeSessionId()
        session.setAttribute(SessionRotation.RETIRED, SessionRotation.retiredAfter(session.getAttribute(SessionRotation.RETIRED), id))
        sessions.save(session)
        return new
    }

    /** Every request touches its session, so Spring Session saves it when the request ends. */
    private fun touchAndSave(session: Session) {
        session.lastAccessedTime = Instant.now()
        sessions.save(session)
    }
}
