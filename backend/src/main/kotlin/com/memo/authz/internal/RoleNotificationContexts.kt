package com.memo.authz.internal

import com.memo.notification.NotificationContext
import com.memo.notification.NotificationContextSource
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRef
import com.memo.org.OrgNames
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The second line of a granted role (ADR-0074): the unit the role was granted for, by its name now (a renamed unit reads
 * as renamed). Unit names are directory data every signed-in person reads; a role for the whole organisation has none.
 */
@Component
class RoleNotificationContexts(
    private val names: OrgNames,
) : NotificationContextSource {
    override val kinds: Set<NotificationKind> = setOf(NotificationKind.ROLE_GRANTED)

    override fun contexts(
        reader: UUID,
        items: List<NotificationRef>,
    ): Map<UUID, NotificationContext> {
        val unitOf = items.mapNotNull { item -> item.paramId(UNIT_ID)?.let { item.id to it } }.toMap()
        if (unitOf.isEmpty()) return emptyMap()
        val units = names.units(unitOf.values.toSet())
        return unitOf.mapNotNull { (id, unit) -> units[unit]?.let { id to NotificationContext(unit = it) } }.toMap()
    }

    companion object {
        /** The parameter of a granted role that names its unit (ADR-0074). */
        const val UNIT_ID = "unitId"
    }
}
