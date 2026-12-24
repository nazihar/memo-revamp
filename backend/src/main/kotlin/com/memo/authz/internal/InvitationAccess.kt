package com.memo.authz.internal

import com.memo.common.web.RefusedException
import com.memo.identity.InvitationSetup
import com.memo.identity.InvitationSetupStep
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The role and clearance an invitation gives (feature update 23), as an administrator with the permissions for them would
 * give them; without the permissions the invitation is refused as a whole.
 */
@Component
class InvitationAccess(
    private val grants: GrantAdmin,
    private val clearances: ClassificationAdmin,
) : InvitationSetupStep {
    override fun apply(
        user: UUID,
        setup: InvitationSetup,
    ) {
        try {
            setup.roleId?.let { grants.grant(user, it, setup.roleUnitId) }
        } catch (_: AuthzNotFoundException) {
            throw RefusedException("ROLE_GONE", "This role no longer exists.")
        }
        try {
            setup.clearanceLevelId?.let { clearances.setClearance(user, it) }
        } catch (_: AuthzNotFoundException) {
            throw RefusedException("CLEARANCE_GONE", "This clearance no longer exists.")
        }
    }
}
