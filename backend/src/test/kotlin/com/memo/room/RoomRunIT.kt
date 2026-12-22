package com.memo.room

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.web.RefusedException
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.RoomLifecycle
import com.memo.room.internal.RoomReminders
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Running a room under load and failure (review S4, N5, N8, N9): two "Remind now" at once remind once; the sweep closes
 * each overdue room to a savepoint, so one that fails leaves the others closed; a refused invitation points at the
 * person's place in the request with its code in capitals; a person invited while the room is open is asked to declare
 * their interests, and nobody else is asked again.
 */
class RoomRunIT : RoomFixture() {
    @Autowired lateinit var reminders: RoomReminders

    @Autowired lateinit var rooms: RoomLifecycle

    @Test
    fun `two Remind now at once remind once, the other is told it was just done`() {
        val (room) = openRoom(CREDIT)
        val outcomes = parallel({ call(secretary) { reminders.remind(room.id) } }, { call(secretary) { reminders.remind(room.id) } })
        assertThat(outcomes.count { it == null }).isEqualTo(1)
        assertThat((outcomes.filterNotNull().single() as RefusedException).reason).isEqualTo("REMINDED_RECENTLY")
        assertThat(listOf(d1, d2).map { notified(it, "MEETING_ROOM_REMINDER") }).containsOnly(1L)
    }

    @Test
    fun `the sweep closes each overdue room alone, one that fails stays open for the next`() {
        val (failing) = openRoom(CREDIT)
        val (closing) = openRoom(CREDIT)
        commit(
            "update meeting set starts_at = date_trunc('minute', now()) - interval '2 hours', " +
                "ends_at = date_trunc('minute', now()) - interval '10 minutes' where id = ?",
            failing.id,
        )
        commit(
            "update meeting set starts_at = date_trunc('minute', now()) - interval '2 hours', " +
                "ends_at = date_trunc('minute', now()) - interval '5 minutes' where id = ?",
            closing.id,
        )
        val name = "test_room_close_fails_${failing.id.toString().replace("-", "")}"
        OwnerJdbc.connect { c ->
            c.createStatement().use {
                it.execute(
                    "create function $name() returns trigger language plpgsql as \$\$ begin " +
                        "if new.id = '${failing.id}' and new.status = 'CLOSED' then raise exception 'the close fails (test)'; end if; " +
                        "return new; end \$\$",
                )
                it.execute("create trigger $name before update on meeting for each row execute function $name()")
            }
        }
        try {
            assertThat(system { rooms.closeOverdue() }).isEqualTo(1)
        } finally {
            OwnerJdbc.connect { c ->
                c.createStatement().use {
                    it.execute("drop trigger $name on meeting")
                    it.execute("drop function $name()")
                }
            }
        }
        assertThat(row(failing.id).status).isEqualTo(MeetingStatus.SCHEDULED)
        assertThat(row(closing.id).status).isEqualTo(MeetingStatus.CLOSED)
        // The next sweep closes the one that failed.
        assertThat(system { rooms.closeOverdue() }).isEqualTo(1)
        assertThat(row(failing.id).status).isEqualTo(MeetingStatus.CLOSED)
    }

    @Test
    fun `a refused invitation points at the person's place in the request`() {
        val (room) = openRoom(CREDIT)
        val unknown = UUID.randomUUID()
        val refused = post("/api/v1/meetings/${room.id}/invitees", secretary.session, """{"userIds":["${d1.id}","$unknown"]}""")
        assertThat(refused.errors()).containsExactly("userIds/1:UNKNOWN")
    }

    @Test
    fun `a person invited while it is open is asked to declare, the others are not asked again`() {
        val (room) = openRoom(CREDIT)
        assertThat(listOf(d1, d2).map { notified(it, "MEETING_DECLARATIONS_DUE") }).containsOnly(1L)
        assertThat(invite(room, observer)).hasStatusOk()
        assertThat(notified(observer, "MEETING_DECLARATIONS_DUE")).isEqualTo(1L)
        assertThat(listOf(d1, d2).map { notified(it, "MEETING_DECLARATIONS_DUE") }).containsOnly(1L)
    }

    private fun <T> system(block: () -> T): T =
        TenantContext.call(tenant.id) { ActorContext.asSystem("meeting-sweep") { transactions.inTenant(tenant.id, block) } }

    /** Runs [block] as [person] in its own tenant transaction. */
    private fun <T> call(
        person: Person,
        block: () -> T,
    ): T =
        ActorContext.call(ActorScope(Actor.User(person.id), null)) {
            TenantContext.call(tenant.id) { transactions.inTenant(tenant.id, block) }
        }

    /** Runs the blocks at once; each outcome is null on success or the exception it threw. */
    private fun parallel(vararg blocks: () -> Any?): List<Throwable?> {
        val pool = Executors.newFixedThreadPool(blocks.size)
        val go = CountDownLatch(1)
        try {
            val futures =
                blocks.map { block ->
                    pool.submit<Throwable?> {
                        go.await()
                        runCatching { block() }.exceptionOrNull()
                    }
                }
            go.countDown()
            return futures.map { it.get(WAIT_SECONDS, TimeUnit.SECONDS) }
        } finally {
            pool.shutdownNow()
        }
    }

    private companion object {
        const val WAIT_SECONDS = 60L
    }
}
