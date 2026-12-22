package com.memo.forum.internal

import com.memo.common.tenant.TenantDsl
import com.memo.forum.DirectorModeChoice
import com.memo.forum.DirectorSeat
import com.memo.forum.ForumRole
import com.memo.jooq.tables.references.FORUM_DIRECTOR_MODE
import com.memo.jooq.tables.references.FORUM_MEMBER
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * The `forum_director_mode` table (design E08 §1.1, §4.3), the only code that touches it (DirectorModeArchTest), and the seats the
 * rule reads. Inside a tenant transaction; RLS keeps each tenant to its own rows.
 */
@Repository
class DirectorModeStore(
    private val tenantDsl: TenantDsl,
    private val clock: Clock,
) {
    /** [userId]'s choice, by primary key; null when they never chose (AUTO). */
    fun choiceOf(userId: UUID): DirectorModeChoice? =
        tenantDsl
            .current()
            .select(FORUM_DIRECTOR_MODE.CHOICE)
            .from(FORUM_DIRECTOR_MODE)
            .where(FORUM_DIRECTOR_MODE.USER_ID.eq(userId))
            .fetchOne(FORUM_DIRECTOR_MODE.CHOICE)
            ?.let(DirectorModeChoice::valueOf)

    /**
     * Writes [choice] for [userId] unless it is already theirs, in one statement: the choice it replaced (AUTO for no row),
     * or null when nothing changed (a concurrent request wrote the same choice first; the row lock orders the two).
     */
    fun change(
        userId: UUID,
        choice: DirectorModeChoice,
    ): DirectorModeChoice? {
        val now = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)
        // PostgreSQL 18's RETURNING old.*: null after an insert, the replaced row after an update.
        val previous = DSL.field(DSL.name("old", FORUM_DIRECTOR_MODE.CHOICE.name), String::class.java)
        return tenantDsl
            .current()
            .insertInto(FORUM_DIRECTOR_MODE)
            .set(FORUM_DIRECTOR_MODE.TENANT_ID, tenantDsl.tenant().value)
            .set(FORUM_DIRECTOR_MODE.USER_ID, userId)
            .set(FORUM_DIRECTOR_MODE.CHOICE, choice.name)
            .set(FORUM_DIRECTOR_MODE.CHANGED_AT, now)
            .onConflict(FORUM_DIRECTOR_MODE.TENANT_ID, FORUM_DIRECTOR_MODE.USER_ID)
            .doUpdate()
            .set(FORUM_DIRECTOR_MODE.CHOICE, choice.name)
            .set(FORUM_DIRECTOR_MODE.CHANGED_AT, now)
            .where(FORUM_DIRECTOR_MODE.CHOICE.ne(choice.name))
            .returningResult(previous)
            .fetchOptional()
            .map { record -> record.value1()?.let(DirectorModeChoice::valueOf) ?: DirectorModeChoice.AUTO }
            .orElse(null)
    }

    /**
     * Every committee seat naming [userId] as the person, as the alternate, or one of [positions] (held today) as the seat,
     * in any state; one query through the forum member indexes.
     */
    fun seatsOf(
        userId: UUID,
        positions: Set<UUID>,
    ): List<DirectorSeat> {
        val m = FORUM_MEMBER
        val position = if (positions.isEmpty()) DSL.falseCondition() else m.POSITION_ID.`in`(positions)
        return tenantDsl
            .current()
            .select(m.ROLE, m.USER_ID, m.POSITION_ID, m.ALTERNATE_USER_ID, m.STARTS_ON, m.ENDED_ON, m.TERM_ENDS_ON)
            .from(m)
            .where(
                m.USER_ID
                    .eq(userId)
                    .or(m.ALTERNATE_USER_ID.eq(userId))
                    .or(position),
            ).fetch { r ->
                val holder = r[m.USER_ID] == userId || r[m.POSITION_ID]?.let { it in positions } == true
                DirectorSeat(
                    role = ForumRole.valueOf(r[m.ROLE]!!),
                    alternate = !holder,
                    startsOn = r[m.STARTS_ON]!!,
                    lastDay = listOfNotNull(r[m.ENDED_ON], r[m.TERM_ENDS_ON]).minOrNull<LocalDate>(),
                )
            }
    }
}
