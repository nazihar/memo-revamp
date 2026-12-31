package com.memo.identity

import com.memo.notification.PushTargets
import com.memo.tenancy.TenantSettings
import org.springframework.stereotype.Component

/**
 * A tenant security setting a tenant admin may change (design E07 §2): its key, default and allowed range. Values out of
 * range are refused when saved and clamped when read, so a hand-edited row can never weaken the floor.
 */
@Suppress("MagicNumber")
enum class SecurityLimit(
    val key: String,
    val default: Int,
    val range: IntRange,
) {
    IDLE_MINUTES("security.session.idle.minutes", 30, 5..480),
    ABSOLUTE_HOURS("security.session.absolute.hours", 12, 1..24),
    STEP_UP_MINUTES("security.stepup.minutes", 5, 1..30),

    /** Step-up before approving a memo (ADR-0036, overview Q5): longer, so a run of approvals needs one confirmation. */
    APPROVAL_STEP_UP_MINUTES("security.stepup.approval.minutes", 30, 5..240),
    PASSWORD_MIN_LENGTH("security.password.min.length", 12, 12..128),
    THROTTLE_AFTER("security.lockout.throttle.after", 5, 3..10),
    LOCK_AFTER("security.lockout.lock.after", 20, 5..50),
    LOCK_MINUTES("security.lockout.lock.minutes", 30, 5..1440),

    /** How long a memo opened on a phone can be read there without a connection (phase 6 overview §3); 0: not at all. */
    SAVED_MEMO_DAYS("security.app.saved.memo.days", 7, 0..30),
}

/** Typed reads of the tenant's security settings. Inside a tenant transaction. */
@Component
class SecuritySettings(
    private val settings: TenantSettings,
) {
    fun int(limit: SecurityLimit): Int =
        settings
            .get(limit.key)
            ?.value
            ?.toIntOrNull()
            ?.coerceIn(limit.range) ?: limit.default

    /** `all` (default) or `admins` (ADR-0024; admins always need MFA). */
    fun mfaPolicy(): String = if (settings.get(MFA_REQUIRED)?.value == MFA_ADMINS_ONLY) MFA_ADMINS_ONLY else MFA_ALL

    /** Whether a face or fingerprint on a connected phone confirms like a code (ADR-0090); on by default. */
    fun biometricStepUp(): Boolean = settings.get(BIOMETRIC_STEP_UP)?.value != OFF

    /** Whether connected phones may be told that something is new (ADR-0093); on by default. */
    fun phoneNotifications(): Boolean = settings.get(PushTargets.SETTING)?.value != PushTargets.OFF

    /** Whether an Android phone may take screenshots of memos (phase 6 E05); an iPhone cannot forbid them. On by default. */
    fun phoneScreenshots(): Boolean = settings.get(SCREENSHOTS)?.value != OFF

    /**
     * A version of the whole set, for `If-Match`: the sum of the stored rows' versions plus their count, which grows with
     * every change (a change bumps a row's version or adds a row).
     */
    fun version(): Long =
        settings
            .list()
            .filter { row -> row.key in SWITCHES || SecurityLimit.entries.any { it.key == row.key } }
            .sumOf { it.version + 1 }

    companion object {
        const val MFA_REQUIRED = "security.mfa.required"
        const val MFA_ALL = "all"
        const val MFA_ADMINS_ONLY = "admins"
        const val BIOMETRIC_STEP_UP = "security.stepup.biometric"
        const val SCREENSHOTS = "security.app.screenshots"
        const val ON = "on"
        const val OFF = "off"
        private val SWITCHES = setOf(MFA_REQUIRED, BIOMETRIC_STEP_UP, PushTargets.SETTING, SCREENSHOTS)
    }
}
