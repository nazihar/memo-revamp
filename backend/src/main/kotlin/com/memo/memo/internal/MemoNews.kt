package com.memo.memo.internal

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEMO_LAST_SEEN
import com.memo.memo.MemoOrigin
import com.memo.workflow.ActionKind
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/**
 * One person's marker on one memo (ADR-0073): when they last looked, the visit before it, and the visit's id. The store
 * applies the same two transitions in SQL; the property test checks the rule on these.
 */
data class LastSeen(
    val seenAt: Instant,
    val previousSeenAt: Instant?,
    val visitId: UUID?,
) {
    /** A page visit: a new [id] moves [seenAt] into [previousSeenAt]; the same id again changes nothing. */
    fun visit(
        id: UUID,
        now: Instant,
    ): LastSeen = if (id == visitId) this else LastSeen(maxOf(seenAt, now), seenAt, id)

    /** The person's own change, which is never news to them. It is not a visit: [previousSeenAt] stays. */
    fun ownChange(now: Instant): LastSeen = copy(seenAt = maxOf(seenAt, now))

    companion object {
        fun firstVisit(
            id: UUID,
            now: Instant,
        ) = LastSeen(now, null, id)

        fun firstChange(now: Instant) = LastSeen(now, null, null)
    }
}

/**
 * What is news on a memo (ADR-0073, design E05 §9): exactly the changes "Since you last looked" lists. One rule keeps the
 * unread dot and the card agreeing.
 */
object MemoNewsRule {
    /** The workflow actions a reader hears of. Not news: claim, release, notify, route, reassign, carry, migrate, escalate. */
    val ACTIONS: Set<ActionKind> =
        setOf(
            ActionKind.SUBMIT,
            ActionKind.RESUBMIT,
            ActionKind.APPROVE,
            ActionKind.RECOMMEND,
            ActionKind.RETURN,
            ActionKind.REJECT,
            ActionKind.WITHDRAW,
            ActionKind.RECALL,
            ActionKind.CANCEL,
            ActionKind.SEND_BACK,
            ActionKind.FORWARD,
            ActionKind.DELEGATE,
            ActionKind.ASK,
            ActionKind.ANSWER,
            ActionKind.REFER,
            ActionKind.OPINION,
            ActionKind.RECUSE,
            ActionKind.ESCALATE_TO_FORUM,
            ActionKind.FORUM_DECIDED,
            ActionKind.FORUM_DECLINED,
        )

    fun isNews(kind: ActionKind): Boolean = kind in ACTIONS

    /** Unread: news since the person last looked. A null [newsAt] is "no news since the release", never unread. */
    fun unread(
        newsAt: Instant?,
        seenAt: Instant?,
    ): Boolean = newsAt != null && (seenAt == null || newsAt > seenAt)

    /** Whether a change by [by] at [at] is in [reader]'s visit window (after [after], up to [upTo]), by someone else. */
    fun inWindow(
        by: UUID?,
        at: Instant,
        reader: UUID,
        after: Instant,
        upTo: Instant,
    ): Boolean = by != reader && at > after && !at.isAfter(upTo)
}

/** `memo_last_seen`, inside a tenant transaction. Keyed by the person, so a visit id only ever matches the caller's row. */
@Repository
class MemoLastSeenStore(
    private val tenantDsl: TenantDsl,
) {
    /**
     * Records a visit ([LastSeen.visit]) and answers the row after it. A repeat of the row's visit id writes nothing: the
     * guarded upsert returns no row, and the row is read as it stands.
     */
    fun visit(
        memoId: UUID,
        userId: UUID,
        visitId: UUID,
        now: Instant,
    ): LastSeen {
        val s = MEMO_LAST_SEEN
        val dsl = tenantDsl.current()
        return dsl
            .insertInto(s)
            .set(s.TENANT_ID, tenantDsl.tenant().value)
            .set(s.USER_ID, userId)
            .set(s.MEMO_ID, memoId)
            .set(s.SEEN_AT, now.utc())
            .set(s.VISIT_ID, visitId)
            .onConflict(s.TENANT_ID, s.USER_ID, s.MEMO_ID)
            .doUpdate()
            .set(s.PREVIOUS_SEEN_AT, s.SEEN_AT)
            .set(s.SEEN_AT, DSL.greatest(s.SEEN_AT, DSL.excluded(s.SEEN_AT)))
            .set(s.VISIT_ID, DSL.excluded(s.VISIT_ID))
            .where(s.VISIT_ID.isDistinctFrom(DSL.excluded(s.VISIT_ID)))
            .returning(s.SEEN_AT, s.PREVIOUS_SEEN_AT, s.VISIT_ID)
            .fetchOne()
            ?.let { LastSeen(it.seenAt.toInstant(), it.previousSeenAt?.toInstant(), it.visitId) }
            ?: checkNotNull(of(memoId, userId)) { "the visit's row" }
    }

    /** The person's own change ([LastSeen.ownChange]): their marker moves to [now], never back. */
    fun ownChange(
        memoId: UUID,
        userId: UUID,
        now: Instant,
    ) {
        val s = MEMO_LAST_SEEN
        tenantDsl
            .current()
            .insertInto(s)
            .set(s.TENANT_ID, tenantDsl.tenant().value)
            .set(s.USER_ID, userId)
            .set(s.MEMO_ID, memoId)
            .set(s.SEEN_AT, now.utc())
            .onConflict(s.TENANT_ID, s.USER_ID, s.MEMO_ID)
            .doUpdate()
            .set(s.SEEN_AT, DSL.greatest(s.SEEN_AT, DSL.excluded(s.SEEN_AT)))
            .execute()
    }

    fun of(
        memoId: UUID,
        userId: UUID,
    ): LastSeen? {
        val s = MEMO_LAST_SEEN
        return tenantDsl
            .current()
            .selectFrom(s)
            .where(s.USER_ID.eq(userId), s.MEMO_ID.eq(memoId))
            .fetchOne()
            ?.let { LastSeen(it.seenAt.toInstant(), it.previousSeenAt?.toInstant(), it.visitId) }
    }
}

/**
 * News on a memo (ADR-0073): [touch] is called in the transaction of each change the card lists (a workflow action of
 * [MemoNewsRule.ACTIONS], a note, an attachment added, a document version, closing). It sets `memo.news_at` and moves the
 * actor's own marker, so their own change is never news to them. An imported memo has no news (its row never changes).
 */
@Component
class MemoNews(
    private val tenantDsl: TenantDsl,
    private val lastSeen: MemoLastSeenStore,
    private val clock: Clock,
) {
    /** [memoId] changed now, by [actor] (null: the system, so news to everyone). */
    fun touch(
        memoId: UUID,
        actor: UUID? = signedIn(),
    ) {
        val now = now()
        val touched =
            tenantDsl
                .current()
                .update(MEMO)
                .set(MEMO.NEWS_AT, now.utc())
                .where(MEMO.ID.eq(memoId), MEMO.ORIGIN.eq(MemoOrigin.NATIVE.name))
                .execute()
        if (touched == 1 && actor != null) lastSeen.ownChange(memoId, actor, now)
    }

    /** Now, as the database keeps it (microseconds), so a value read back compares equal. */
    fun now(): Instant = Instant.now(clock).truncatedTo(ChronoUnit.MICROS)

    private fun signedIn(): UUID? = (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId
}

internal fun Instant.utc(): OffsetDateTime = atOffset(ZoneOffset.UTC)
