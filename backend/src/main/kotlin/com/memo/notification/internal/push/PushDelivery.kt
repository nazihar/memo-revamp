package com.memo.notification.internal.push

import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.jooq.tables.records.NotificationPushTargetRecord
import com.memo.jooq.tables.references.NOTIFICATION_ITEM
import com.memo.notification.PushPlatform
import com.memo.notification.RecipientLookup
import com.memo.notification.internal.MailText
import com.memo.notification.internal.MailTexts
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.MessageSource
import org.springframework.stereotype.Component

/** Apple or Google did not take the message now: the job retries. */
internal class TransientPushFailure(
    reason: String,
) : RuntimeException("push not delivered, will retry: $reason")

/** Sends one push message (ADR-0093, design E04 §3 to §5). No transaction is open while it talks to Apple or Google. */
@Component
class PushDelivery internal constructor(
    private val transactions: TenantTransactions,
    private val tenantDsl: TenantDsl,
    private val store: PushStore,
    private val turns: PushTurns,
    private val clients: PushClients,
    private val recipients: RecipientLookup,
    private val texts: MailTexts,
    @param:Qualifier("mailMessageSource") private val messages: MessageSource,
    private val meters: MeterRegistry,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** [last]: no further attempt follows. */
    fun send(
        ask: PushSend,
        last: Boolean,
    ) {
        val (target, message) = transactions.inTenant(TenantContext.current()) { prepare(ask) } ?: return
        // The key may have been taken away since the message was asked for.
        val client = clients.of(PushPlatform.valueOf(target.platform))
        val answer = client?.send(target.address, message) ?: PushAnswer.Refused("NO_KEY")
        transactions.inTenant(TenantContext.current()) { record(target, message, answer, last) }
        meters
            .counter(METRIC, "platform", target.platform, "message", message.name, "outcome", answer.javaClass.simpleName.lowercase())
            .increment()
        when (answer) {
            is PushAnswer.Later -> if (!last) throw TransientPushFailure(answer.reason)
            is PushAnswer.Refused -> log.error("Push {} to device {} refused: {}", message.name, target.deviceId, answer.reason)
            is PushAnswer.Gone -> log.info("Push address of device {} is gone: {}", target.deviceId, answer.reason)
            PushAnswer.Accepted -> Unit
        }
    }

    private fun prepare(ask: PushSend): Pair<NotificationPushTargetRecord, PushMessage>? {
        val target = turns.find(ask.deviceId) ?: return null
        val message = if (target.endedAt != null) PushMessage.Check else news(ask, target)
        return message?.let { target to it }
    }

    private fun news(
        ask: PushSend,
        target: NotificationPushTargetRecord,
    ): PushMessage? {
        val i = NOTIFICATION_ITEM
        val count = tenantDsl.current().fetchCount(i, i.USER_ID.eq(target.userId).and(i.READ_AT.isNull))
        if (count == 0 || !store.allowed() || !turns.claim(target.deviceId, ask.askedAt, count)) return null
        val locale = texts.localeOf(recipients.recipient(target.userId)?.locale)
        val text = messages.getMessage(if (count == 1) "push.news.one" else "push.news.other", null, locale)
        return PushMessage.News(MailText.render(text, mapOf("n" to count.toString())), count)
    }

    private fun record(
        target: NotificationPushTargetRecord,
        message: PushMessage,
        answer: PushAnswer,
        last: Boolean,
    ) {
        val retry = answer is PushAnswer.Later && !last
        when {
            // An ended phone's address has no further use once its one message went, or never will.
            answer is PushAnswer.Gone || (message is PushMessage.Check && !retry) -> turns.delete(target)

            retry && message is PushMessage.News -> turns.unclaim(target.deviceId)
        }
    }

    companion object {
        const val METRIC = "memo.push.sent"
    }
}
