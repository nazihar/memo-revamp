package com.memo.identity.session

import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.OwnerJdbc
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.session.FindByIndexNameSessionRepository
import org.springframework.session.Session
import org.springframework.session.SessionRepository
import org.springframework.session.jdbc.JdbcIndexedSessionRepository
import java.sql.Connection
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

/**
 * A step-up moves the session to a new id; a request that loaded the session before, and saves it after (a poll, a long
 * request), must not move it back (identity/V6's trigger; PR #409 CI: the board book's poll beside its step-up signed the
 * officer out, and a holder of the old cookie would have had the stepped-up session). Spring Session's own update
 * writes the id the request loaded. And a revoke that read the session before a step-up still ends it (E10 C27):
 * sessions are deleted by their primary id.
 */
class SessionRotationIT : IntegrationTest() {
    @Autowired lateinit var jdbcSessions: JdbcIndexedSessionRepository

    @Autowired lateinit var revocation: SessionRevocation

    @Autowired lateinit var endings: SessionEndings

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
    fun `two step-ups while older requests run, and the requests after them`() {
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
    fun `a save that waits on the step-up's lock does not take the old id back`() {
        val old = aSession()
        val primary = OwnerJdbc.connect { c -> c.string("select primary_id from identity_http_session where session_id = ?", old) }
        val new = RandomSessionIds().generate()
        OwnerJdbc.connect { stepUp ->
            stepUp.autoCommit = false
            stepUp.prepareStatement("update identity_http_session set session_id = ? where primary_id = ?").use {
                it.setString(1, new)
                it.setString(2, primary)
                assertThat(it.executeUpdate()).isOne()
            }
            // Spring Session's own update, by a request that loaded the session on its old id: it waits on the row lock.
            val stale =
                CompletableFuture.supplyAsync {
                    OwnerJdbc.connect { c ->
                        c.prepareStatement(SPRING_UPDATE).use {
                            it.setString(1, old)
                            it.setLong(2, Instant.now().toEpochMilli())
                            it.setInt(3, 1_800)
                            it.setLong(4, Instant.now().plusSeconds(1_800).toEpochMilli())
                            it.setString(5, null)
                            it.setString(6, primary)
                            it.executeUpdate()
                        }
                    }
                }
            waitUntilBlocked(stepUp)
            stepUp.commit()
            assertThat(stale.get(10, TimeUnit.SECONDS)).isOne()
        }
        assertThat(sessions.findById(new)).describedAs("the stepped-up id").isNotNull()
        assertThat(sessions.findById(old)).describedAs("the old id").isNull()
    }

    @Test
    fun `a revoke that read the session before a step-up still ends it, on its new id`() {
        val principal = "${UUID.randomUUID()}:${UUID.randomUUID()}"
        val id = aSession(principal)
        val read = endings.ofPrincipal(principal)
        val new = stepUp(id)
        endings.end(read)
        assertThat(sessions.findById(new)).describedAs("the stepped-up session").isNull()
        assertThat(endings.ofPrincipal(principal)).isEmpty()
    }

    @Test
    fun `a handle listed before a step-up revokes the session, and the current session is kept by its old id too`() {
        val principal = "${UUID.randomUUID()}:${UUID.randomUUID()}"
        val listed = aSession(principal)
        val current = aSession(principal)
        val other = aSession(principal)
        val listedNow = stepUp(listed)
        val currentNow = stepUp(current)
        assertThat(revocation.revoke(principal, SessionRevocation.handle(listed))).describedAs("the old handle").isTrue()
        assertThat(sessions.findById(listedNow)).isNull()
        // The request still holds the id it loaded; its session moved on meanwhile and is kept all the same.
        assertThat(revocation.revokeAll(principal, keepSessionId = current)).isOne()
        assertThat(sessions.findById(currentNow)).describedAs("the current session").isNotNull()
        assertThat(sessions.findById(other)).isNull()
        assertThat(revocation.revoke(principal, SessionRevocation.handle(other))).describedAs("gone already").isFalse()
    }

    private fun aSession(principal: String): String {
        val session = sessions.createSession()
        session.setAttribute(SessionStore.PRINCIPAL, "{}")
        session.setAttribute(FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, principal)
        sessions.save(session)
        return session.id
    }

    private fun aSession(): String {
        val session = sessions.createSession()
        session.setAttribute(SessionStore.PRINCIPAL, "{}")
        sessions.save(session)
        return session.id
    }

    /** What SessionStore.upgrade does to the session, on a request of its own. */
    private fun stepUp(id: String): String {
        val session = checkNotNull(sessions.findById(id))
        val new = session.changeSessionId()
        sessions.save(session)
        return new
    }

    /** Every request touches its session, so Spring Session saves it when the request ends. */
    private fun touchAndSave(session: Session) {
        session.lastAccessedTime = Instant.now()
        sessions.save(session)
    }

    /** Until another backend waits on a lock that [holder]'s transaction holds. */
    private fun waitUntilBlocked(holder: Connection) {
        val pid =
            holder.createStatement().use { s ->
                s.executeQuery("select pg_backend_pid()").use {
                    check(it.next())
                    it.getInt(1)
                }
            }
        val until = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
        while (System.nanoTime() < until) {
            val waiting =
                OwnerJdbc.connect { c ->
                    c.prepareStatement("select count(*) from pg_stat_activity where ? = any (pg_blocking_pids(pid))").use {
                        it.setInt(1, pid)
                        it.executeQuery().use { r -> r.next() && r.getInt(1) > 0 }
                    }
                }
            if (waiting) return
            Thread.sleep(20)
        }
        error("the stale save never waited on the step-up")
    }

    private fun Connection.string(
        sql: String,
        arg: String,
    ): String =
        prepareStatement(sql).use {
            it.setString(1, arg)
            it.executeQuery().use { r -> check(r.next()) { "no row" }.let { r.getString(1) } }
        }

    private companion object {
        /** JdbcIndexedSessionRepository's update, as it runs it (spring-session-jdbc 4.1.1). */
        const val SPRING_UPDATE =
            "UPDATE identity_http_session SET SESSION_ID = ?, LAST_ACCESS_TIME = ?, MAX_INACTIVE_INTERVAL = ?, EXPIRY_TIME = ?, " +
                "PRINCIPAL_NAME = ? WHERE PRIMARY_ID = ?"
    }
}
