package com.memo.org.internal

import com.memo.common.web.RefusedException
import com.memo.identity.InvitationSetup
import com.memo.identity.InvitationSetupStep
import org.springframework.stereotype.Component
import java.util.UUID

/** The position an invitation gives from today on (feature update 23), with the checks of any other assignment. */
@Component
class InvitationPosition(
    private val assignments: Assignments,
    private val calendar: OrgCalendar,
) : InvitationSetupStep {
    override fun apply(
        user: UUID,
        setup: InvitationSetup,
    ) {
        val position = setup.positionId ?: return
        try {
            assignments.assign(position, user, Period(calendar.today(), null))
        } catch (_: OrgNotFoundException) {
            throw RefusedException("POSITION_GONE", "This position no longer exists.")
        }
    }
}
