package com.memo.notification

import com.memo.jooq.tables.references.NOTIFICATION_MAIL_OUTBOX
import org.jooq.Condition
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * [MailStatuses]' FAILED as a condition on a producer's own column, so a producer can count its undelivered mails inside
 * the query that reads them (redesign E11 T2: a committee's undelivered invitations), not one query more.
 */
@Component
class MailFailures {
    /** Whether the queued mail whose outbox id is [outboxId] (a column of the caller's query) failed for good. */
    fun failed(outboxId: Field<UUID?>): Condition {
        val o = NOTIFICATION_MAIL_OUTBOX
        return DSL.exists(DSL.selectOne().from(o).where(o.ID.eq(outboxId), o.STATUS.eq(MailState.FAILED.name)))
    }
}
