package com.memo.notification

import com.memo.common.events.TenantScopedEvent
import java.util.UUID

/**
 * A user's in-app notifications changed (ADR-0079, design E07 §1.2): one or more items written for them, or read. Published
 * in the changing transaction, once per recipient per call; ids only, never what the notification says. The live channel
 * tells the user's open tabs to refetch the bell and the Inbox summary.
 */
data class NotificationsChanged(
    override val tenantId: UUID,
    val userId: UUID,
) : TenantScopedEvent
