package com.memo.common.context

import java.util.UUID

/**
 * Display names of users, for views that show who did something (the audit viewer). Implemented by the identity module,
 * so modules below it (audit) can show names without depending on it. Inside a tenant transaction.
 */
fun interface ActorNames {
    fun names(users: Collection<UUID>): Map<UUID, String>

    /**
     * Sign-in names (the local part of each user's sign-in email), for marks that must print in a font that cannot draw
     * every display name (a board book copy's watermark, E10 C11). None by default.
     */
    fun signInNames(users: Collection<UUID>): Map<UUID, String> = emptyMap()
}
