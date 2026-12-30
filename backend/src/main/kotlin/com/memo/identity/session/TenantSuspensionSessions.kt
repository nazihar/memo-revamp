package com.memo.identity.session

import com.memo.identity.app.AppDeviceEndings
import com.memo.jooq.tables.references.IDENTITY_HTTP_SESSION
import com.memo.tenancy.TenantSuspended
import org.jooq.DSLContext
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component

/**
 * A suspended tenant's sessions and connected phones end in the suspension's own transaction (ADR-0031). The session store
 * is a platform table keyed by the principal index `<tenantId>:<userId>`; the resolution filter refuses the host meanwhile anyway. Their
 * live streams close on every node once the suspension commits ([SessionEndings], ADR-0079).
 */
@Component
class TenantSuspensionSessions(
    private val dsl: DSLContext,
    private val endings: SessionEndings,
    private val phones: AppDeviceEndings,
) {
    @EventListener
    fun onSuspended(event: TenantSuspended) {
        val ended =
            dsl
                .deleteFrom(IDENTITY_HTTP_SESSION)
                .where(IDENTITY_HTTP_SESSION.PRINCIPAL_NAME.like("${event.tenantId}:%"))
                .returning(IDENTITY_HTTP_SESSION.PRIMARY_ID, IDENTITY_HTTP_SESSION.PRINCIPAL_NAME)
                .fetch { SessionEndings.ended(it.primaryId, it.principalName) }
        endings.publish(ended.filterNotNull())
        phones.endTenant()
    }
}
