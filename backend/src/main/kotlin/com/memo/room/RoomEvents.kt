package com.memo.room

import com.memo.common.events.TenantScopedEvent
import java.util.UUID

/** An invitee's position on one matter of a review room (Phase 5 E09, design §1.1). */
enum class SignOffChoice { APPROVE, COMMENT, DECLINE }

/**
 * An invitee signed off on a matter of a review room (Phase 5 E09, design §2), published in the sign-off transaction. Ids
 * only (ADR-0017): never the choice's comment. The room module's notices tell the secretaries after the commit.
 */
data class RoomSignedOff(
    override val tenantId: UUID,
    val meetingId: UUID,
    val itemId: UUID,
    val userId: UUID,
    val signOffId: UUID,
) : TenantScopedEvent
